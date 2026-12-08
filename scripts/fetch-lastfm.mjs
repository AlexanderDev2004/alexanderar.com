// Build-time Last.fm snapshot — same contract as fetch-github.mjs.
// Runs on every build and nightly via .github/workflows/refresh-lastfm.yml.
//
// Preferred source: the official Last.fm API, when LASTFM_API_KEY is a valid
// key with Last.fm Pro. Last.fm now rejects non-Pro keys (error 33), so a
// keyless public RSS mirror of the profile is used as the fallback. If both
// sources fail, the previous src/data/music.json is kept untouched.
//
// The refresh workflow sets LASTFM_STRICT=1 so a total failure fails the job
// instead of silently committing an unchanged snapshot with a new timestamp.
//
//   LASTFM_API_KEY  — optional; a Last.fm Pro key enables the official API
//   LASTFM_USERNAME — defaults to Alexander_110
//   LASTFM_STRICT   — set to 1 to exit non-zero when nothing could be fetched

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchFallbackRecent,
  fetchFallbackTopArtists,
  fetchFallbackTopTracks,
} from '../src/lib/lastfm-fallback.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = join(root, 'src', 'data', 'music.json');

const USERNAME = process.env.LASTFM_USERNAME ?? 'Alexander_110';
const API_KEY = process.env.LASTFM_API_KEY ?? '';
const STRICT = process.env.LASTFM_STRICT === '1';
const API = 'https://ws.audioscrobbler.com/2.0/';
const USER_AGENT = 'alexanderar.com/1.0 (+https://alexanderar.com)';

let previous = null;
if (existsSync(outPath)) {
  try {
    previous = JSON.parse(readFileSync(outPath, 'utf8'));
  } catch {
    previous = null;
  }
}

if (!API_KEY) {
  console.warn('[lastfm] LASTFM_API_KEY not set — trying the public RSS fallback.');
}

async function callApi(method, params) {
  const qs = new URLSearchParams({ method, user: USERNAME, api_key: API_KEY, format: 'json', ...params });
  const res = await fetch(`${API}?${qs}`, {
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
    // Last.fm can answer with a non-JSON error page when a request is blocked.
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

async function getSection(label, primary, secondary, previousValue) {
  if (primary) {
    try {
      return { ok: true, value: await primary(), source: 'api' };
    } catch (err) {
      console.warn(`[lastfm] ${label} API failed: ${String(err)}`);
    }
  }
  if (secondary) {
    try {
      const value = await secondary();
      console.warn(`[lastfm] ${label} recovered from public RSS fallback.`);
      return { ok: true, value, source: 'rss' };
    } catch (err) {
      console.warn(`[lastfm] ${label} RSS fallback failed: ${String(err)}`);
    }
  }
  return { ok: false, value: previousValue, source: 'previous' };
}

const fallback = {
  recent: previous?.recent ?? [],
  topArtists: previous?.topArtists ?? [],
  topTracks: previous?.topTracks ?? [],
};

const official = {
  recent: API_KEY
    ? () =>
        callApi('user.getRecentTracks', { limit: '25' }).then((j) =>
          (j.recenttracks?.track ?? []).map(mapTrack),
        )
    : null,
  topArtists: API_KEY
    ? () =>
        callApi('user.getTopArtists', { period: '1month', limit: '10' }).then((j) =>
          (j.topartists?.artist ?? []).map(mapArtist),
        )
    : null,
  topTracks: API_KEY
    ? () =>
        callApi('user.getTopTracks', { period: '1month', limit: '10' }).then((j) =>
          (j.toptracks?.track ?? []).map(mapTopTrack),
        )
    : null,
};

const [recent, artists, tracks] = await Promise.all([
  getSection(
    'user.getRecentTracks',
    official.recent,
    () => fetchFallbackRecent(USERNAME),
    fallback.recent,
  ),
  getSection(
    'user.getTopArtists',
    official.topArtists,
    () => fetchFallbackTopArtists(USERNAME),
    fallback.topArtists,
  ),
  getSection(
    'user.getTopTracks',
    official.topTracks,
    () => fetchFallbackTopTracks(USERNAME),
    fallback.topTracks,
  ),
]);

const anyFetched = recent.ok || artists.ok || tracks.ok;

if (!anyFetched) {
  const message = '[lastfm] official API and public RSS both failed — keeping the previous music.json unchanged.';
  if (STRICT) {
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
  process.exit(0);
}

const source = [recent, artists, tracks].some((section) => section.source === 'rss') ? 'rss' : 'api';
const partial = !recent.ok || !artists.ok || !tracks.ok;

const snapshot = {
  username: USERNAME,
  recent: recent.value,
  topArtists: artists.value,
  topTracks: tracks.value,
  fetchedAt: new Date().toISOString(),
  source,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n');

console.log(
  `[lastfm] snapshot written: ${snapshot.recent.length} recent, ${snapshot.topArtists.length} top artists, ${snapshot.topTracks.length} top tracks` +
    (source === 'rss' ? ' (via public RSS fallback)' : '') +
    (partial ? ' (partial — kept previous for failed sections)' : ''),
);
