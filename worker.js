// Cloudflare Worker entry for alexanderar-site.
//
// Static assets are still served first by the Workers static-assets layer;
// this script only receives requests that do NOT match a file in dist/client.
// Today that is:
//
//   GET /security-findings, /reports/<slug>  — 301 redirects to /security/...
//   GET /api/lastfm — live Last.fm snapshot (same shape as src/data/music.json)
//
// The Last.fm API has no CORS, so the browser cannot call it directly.
// This proxy keeps the API key server-side and caches the JSON at the edge
// for 45s, so every visitor polling every minute still costs Last.fm ~1
// request per minute in total — not one per visitor.

import { fetchFallbackSnapshot } from './src/lib/lastfm-fallback.mjs';

const LASTFM_API = 'https://ws.audioscrobbler.com/2.0/';
const USERNAME = 'Alexander_110';
const CACHE_TTL = 25; // seconds at the edge
const USER_AGENT = 'alexanderar.com/1.0 (+https://alexanderar.com)';

function imageOf(images) {
  const last = Array.isArray(images) ? images[images.length - 1] : null;
  return typeof last?.['#text'] === 'string' && last['#text'] ? last['#text'] : undefined;
}

function mapTrack(t) {
  return {
    name: t.name,
    artist: t.artist?.['#text'] ?? '',
    url: t.url || undefined,
    image: imageOf(t.image),
    // uts is absent on the now-playing row.
    date: t.date?.uts ? Number(t.date.uts) * 1000 : null,
    nowPlaying: t['@attr']?.nowplaying === 'true',
  };
}

function mapArtist(a) {
  return { name: a.name, playcount: Number(a.playcount) || 0, url: a.url || undefined, image: imageOf(a.image) };
}

function mapTopTrack(t) {
  return {
    name: t.name,
    artist: t.artist?.name ?? '',
    url: t.url || undefined,
    image: imageOf(t.image),
    playcount: Number(t.playcount) || 0,
  };
}

async function lastfmCall(env, method, params) {
  const qs = new URLSearchParams({
    method,
    user: USERNAME,
    api_key: env.LASTFM_API_KEY ?? '',
    format: 'json',
    ...params,
  });
  const res = await fetch(`${LASTFM_API}?${qs}`, {
    headers: {
      accept: 'application/json',
      'user-agent': USER_AGENT,
    },
  });
  const text = await res.text();

  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Keep the raw body for the error below when Last.fm returns non-JSON.
  }

  if (!res.ok) {
    const detail = json?.error
      ? ` (Last.fm ${json.error}: ${json.message ?? 'unknown error'})`
      : text
        ? `: ${text.slice(0, 180)}`
        : '';
    throw new Error(`${method} -> HTTP ${res.status}${detail}`);
  }
  if (!json) throw new Error(`${method} -> invalid JSON response`);
  if (json.error) throw new Error(`${method} -> Last.fm error ${json.error}: ${json.message}`);
  return json;
}

async function buildSnapshot(env) {
  const [recent, artists, tracks] = await Promise.all([
    lastfmCall(env, 'user.getRecentTracks', { limit: '25' }).then((j) => (j.recenttracks?.track ?? []).map(mapTrack)),
    lastfmCall(env, 'user.getTopArtists', { period: '1month', limit: '10' }).then((j) =>
      (j.topartists?.artist ?? []).map(mapArtist),
    ),
    lastfmCall(env, 'user.getTopTracks', { period: '1month', limit: '10' }).then((j) =>
      (j.toptracks?.track ?? []).map(mapTopTrack),
    ),
  ]);
  return { username: USERNAME, recent, topArtists: artists, topTracks: tracks, fetchedAt: new Date().toISOString(), source: 'api' };
}

function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Legacy security-report URLs -> /security/ (slug format: method-target-year).
    const legacySlugs = {
      'polinema-simmagang-idor-2026-06-17-v1-0': 'idor-polinema-simmagang-2026',
    };
    let redirectTo;
    if (url.pathname === '/security-findings' || url.pathname === '/security-findings/') {
      redirectTo = '/security/';
    } else if (url.pathname.startsWith('/reports/')) {
      const slug = url.pathname.slice('/reports/'.length).replace(/\/+$/, '');
      if (slug) redirectTo = `/security/${legacySlugs[slug] ?? slug}/`;
    }
    if (redirectTo) {
      return Response.redirect(new URL(redirectTo, url).toString(), 301);
    }

    if (url.pathname === '/api/lastfm') {
      // Edge cache: one shared JSON per CACHE_TTL seconds regardless of visitor count.
      const cache = caches.default;
      const cached = await cache.match(request);
      if (cached) return cached;

      let snapshot = null;
      let primaryError = null;

      if (env.LASTFM_API_KEY) {
        try {
          snapshot = await buildSnapshot(env);
        } catch (err) {
          primaryError = err;
        }
      } else {
        primaryError = new Error('LASTFM_API_KEY is not configured on this worker');
      }

      if (!snapshot) {
        try {
          console.warn('[lastfm] official API failed, trying public RSS fallback:', String(primaryError));
          snapshot = {
            username: USERNAME,
            ...(await fetchFallbackSnapshot(USERNAME)),
            fetchedAt: new Date().toISOString(),
          };
        } catch (fallbackError) {
          return jsonResponse(
            { error: String(primaryError), fallbackError: String(fallbackError) },
            502,
          );
        }
      }

      const res = jsonResponse(snapshot, 200, { 'cache-control': `public, max-age=${CACHE_TTL}` });
      ctx.waitUntil(cache.put(request, res.clone()));
      return res;
    }

    // Everything else falls through to the static assets (incl. the 404 page).
    return env.ASSETS.fetch(request);
  },
};
