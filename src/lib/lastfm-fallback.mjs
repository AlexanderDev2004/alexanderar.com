// Keyless fallback for the public Last.fm profile.
//
// Last.fm now requires Last.fm Pro for API keys (error 33), and its profile
// pages return 406 to server-side clients. lfm.xiffy.nl republishes the public
// profile as RSS, so it can still power the page while the official API is
// unavailable. This is a best-effort third-party source: callers must keep
// their previous snapshot when a feed fails.
//
// This module is shared by scripts/fetch-lastfm.mjs and worker.js.

const FEED_BASE = 'https://lfm.xiffy.nl';
const USER_AGENT = 'alexanderar.com/1.0 (+https://alexanderar.com)';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXml(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(amp|lt|gt|quot|apos);/gi, (_, name) => NAMED_ENTITIES[name.toLowerCase()]);
}

function getTag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? decodeXml(match[1].trim()) : '';
}

function getAttr(block, tag, attr) {
  const match = block.match(new RegExp(`<${tag}\\b[^>]*\\b${attr}="([^"]*)"`, 'i'));
  return match ? decodeXml(match[1]) : '';
}

function getItems(xml) {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((match) => match[1]);
}

function splitTitle(title) {
  const index = title.indexOf(' - ');
  if (index === -1) return { artist: '', name: title };
  return {
    artist: title.slice(0, index),
    name: title.slice(index + 3),
  };
}

async function fetchFeed(path) {
  const res = await fetch(`${FEED_BASE}/${path}`, {
    headers: {
      accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      'user-agent': USER_AGENT,
    },
  });
  if (!res.ok) throw new Error(`public RSS ${path} -> HTTP ${res.status}`);
  return res.text();
}

export async function fetchFallbackRecent(username) {
  const xml = await fetchFeed(encodeURIComponent(username));
  return getItems(xml)
    .map((block) => {
      const title = getTag(block, 'title');
      const fallback = splitTitle(title);
      const artist = getTag(block, 'lfm:artist') || fallback.artist;
      const name = getTag(block, 'lfm:track') || fallback.name;
      const pubDate = getTag(block, 'pubDate');
      const parsed = pubDate ? Date.parse(pubDate) : Number.NaN;
      const image = getAttr(block, 'enclosure', 'url');

      return {
        name,
        artist,
        url: getTag(block, 'lfm:track_url') || getTag(block, 'link') || undefined,
        image: image || undefined,
        date: Number.isFinite(parsed) ? parsed : null,
        // The now-playing row is the one without a scrobble date.
        nowPlaying: !pubDate,
      };
    })
    .filter((track) => track.name)
    .slice(0, 25);
}

export async function fetchFallbackTopArtists(username) {
  const xml = await fetchFeed(`${encodeURIComponent(username)}/topartists`);
  return getItems(xml)
    .map((block) => {
      const title = getTag(block, 'title');
      const image = getAttr(block, 'enclosure', 'url');
      return {
        name: getTag(block, 'lfm:artist') || title,
        playcount: Number(getTag(block, 'lfm:playcount')) || 0,
        url: getTag(block, 'lfm:artist_url') || getTag(block, 'link') || undefined,
        image: image || undefined,
      };
    })
    .filter((artist) => artist.name)
    .slice(0, 10);
}

export async function fetchFallbackTopTracks(username) {
  const xml = await fetchFeed(`${encodeURIComponent(username)}/toptracks`);
  return getItems(xml)
    .map((block) => {
      const title = getTag(block, 'title');
      const fallback = splitTitle(title);
      const image = getAttr(block, 'enclosure', 'url');
      return {
        name: getTag(block, 'lfm:track') || fallback.name,
        artist: getTag(block, 'lfm:artist') || fallback.artist,
        url: getTag(block, 'lfm:track_url') || getTag(block, 'link') || undefined,
        image: image || undefined,
        playcount: Number(getTag(block, 'lfm:playcount')) || 0,
      };
    })
    .filter((track) => track.name)
    .slice(0, 10);
}

export async function fetchFallbackSnapshot(username) {
  const [recent, topArtists, topTracks] = await Promise.all([
    fetchFallbackRecent(username),
    fetchFallbackTopArtists(username),
    fetchFallbackTopTracks(username),
  ]);
  return { username, recent, topArtists, topTracks, source: 'rss' };
}
