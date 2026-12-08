// Build-time Last.fm snapshot — same contract as fetch-github.mjs.
// Runs on every build and nightly via .github/workflows/refresh-lastfm.yml.
// Never fails the build: with no LASTFM_API_KEY (or when every API call fails)
// it keeps the previous src/data/music.json untouched.
//
// The refresh workflow sets LASTFM_STRICT=1 so a broken API key fails the job
// instead of silently committing an unchanged snapshot with a new timestamp.
//
//   LASTFM_API_KEY  — required to fetch (create a free one at
//                     https://www.last.fm/api/account/create)
//   LASTFM_USERNAME — defaults to Alexander_110
//   LASTFM_STRICT   — set to 1 to exit non-zero when nothing could be fetched

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const message = '[lastfm] LASTFM_API_KEY not set — keeping the previous music.json.';
  if (STRICT) {
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
  process.exit(0);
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

async function getSection(label, fetcher, fallback) {
  try {
    return { ok: true, value: await fetcher() };
  } catch (err) {
    console.warn(`[lastfm] ${label} failed: ${String(err)}`);
    return { ok: false, value: fallback };
  }
}

const fallback = {
  recent: previous?.recent ?? [],
  topArtists: previous?.topArtists ?? [],
  topTracks: previous?.topTracks ?? [],
};

const [recent, artists, tracks] = await Promise.all([
  getSection(
    'user.getRecentTracks',
    () =>
      callApi('user.getRecentTracks', { limit: '25' }).then((j) =>
        (j.recenttracks?.track ?? []).map(mapTrack),
      ),
    fallback.recent,
  ),
  getSection(
    'user.getTopArtists',
    () =>
      callApi('user.getTopArtists', { period: '1month', limit: '10' }).then((j) =>
        (j.topartists?.artist ?? []).map(mapArtist),
      ),
    fallback.topArtists,
  ),
  getSection(
    'user.getTopTracks',
    () =>
      callApi('user.getTopTracks', { period: '1month', limit: '10' }).then((j) =>
        (j.toptracks?.track ?? []).map(mapTopTrack),
      ),
    fallback.topTracks,
  ),
]);

const anyFetched = recent.ok || artists.ok || tracks.ok;

if (!anyFetched) {
  const message = '[lastfm] all endpoints failed — keeping the previous music.json unchanged.';
  if (STRICT) {
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
  process.exit(0);
}

const snapshot = {
  username: USERNAME,
  recent: recent.value,
  topArtists: artists.value,
  topTracks: tracks.value,
  fetchedAt: new Date().toISOString(),
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n');

console.log(
  `[lastfm] snapshot written: ${snapshot.recent.length} recent, ${snapshot.topArtists.length} top artists, ${snapshot.topTracks.length} top tracks` +
    (recent.ok && artists.ok && tracks.ok ? '' : ' (partial — kept previous for failed sections)'),
);
