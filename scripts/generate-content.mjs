// Build-time content pipeline: parse all markdown under src/content ONCE and
// write the rendered result to src/data/content.json.
//
// Why: src/lib/content.ts used to run gray-matter + the unified/remark/rehype
// toolchain inside the client bundle (raw markdown sources included). Content
// is fully static — it only changes at build time — so shipping a markdown
// engine to every visitor was ~300 KB of avoidable JavaScript that dominated
// hydration (Lighthouse main-thread work 2.3 s).
//
// The JSON it writes is committed (same pattern as src/data/github.json), so
// `vite dev` works without running this script first; `bun run build`
// regenerates it. The "Issue to Blog Post" GitHub workflow keeps working
// unchanged: it writes .md files, and the next build picks them up.
//
// NOTE: keep the frontmatter mapping, sorting, and slug logic in sync with
// src/lib/content.ts (they used to live in one place).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import matter from 'gray-matter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import { createHighlighter, escapeHtml } from '@tanstack/highlight';
import { diff } from '@tanstack/highlight/languages/diff';
import { php } from '@tanstack/highlight/languages/php';
import { shell } from '@tanstack/highlight/languages/shell';
import { csharp } from '@tanstack/highlight/languages/csharp';

const root = process.cwd();
const outPath = join(root, 'src', 'data', 'content.json');

// Same as normalizeSlug in src/lib/slug.ts — keep in sync.
const normalizeSlug = (value) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Markdown bodies are rendered under the page's own <h1> (the post title), so
 * an author's `#` or `###` heading would break the document outline (Lighthouse
 * heading-order). Re-level every heading in a body so its shallowest level is
 * h2, keeping the relative nesting the author wrote.
 */
function normalizeHeadingLevels() {
  return (tree) => {
    const headings = []
    const collect = (node) => {
      if (node.type === 'heading') headings.push(node)
      if (node.children) node.children.forEach(collect)
    }
    collect(tree)
    if (headings.length === 0) return
    const shift = 2 - Math.min(...headings.map((h) => h.depth))
    if (shift === 0) return
    for (const heading of headings) {
      heading.depth = Math.min(6, Math.max(2, heading.depth + shift))
    }
  }
}

/**
 * Gives every heading in the body an id so links can target it, and records
 * the headings for the "on this page" lists (reports keep the top-level h2
 * sections, blogs keep h2 and h3). Runs after normalizeHeadingLevels, so the
 * top level is always h2.
 */
function collectHeadings(tree, sink) {
  const seen = new Map()
  const textOf = (node) => {
    if (typeof node.value === 'string') return node.value
    return (node.children ?? []).map(textOf).join('')
  }
  const visit = (node) => {
    if (node.type === 'element' && /^h[2-4]$/.test(node.tagName)) {
      const text = textOf(node).trim()
      const base = normalizeSlug(text) || 'section'
      const count = seen.get(base) ?? 0
      seen.set(base, count + 1)
      const id = count === 0 ? base : `${base}-${count + 1}`
      node.properties = { ...node.properties, id }
      if (text) sink.push({ id, text, depth: Number(node.tagName[1]) })
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
}

/** The shared remark/rehype chain, plus any report-only plugins. */
function markdownProcessor(...extra) {
  let pipeline = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(normalizeHeadingLevels)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
  for (const plugin of extra) pipeline = pipeline.use(plugin)
  return pipeline.use(rehypeStringify)
}

const processor = markdownProcessor();

/** Blog media lives in src/content/blogs/media — served from /blogs/media. */
function rewriteMedia(source) {
  return source.replaceAll('](./media/', '](/blogs/media/').replaceAll('](media/', '](/blogs/media/');
}

/**
 * Fenced code blocks are highlighted HERE, at build time, and stored in
 * content.json as finished markup. Highlighting in the browser meant running a
 * tokenizer over every block again during hydration — measured at ~170ms of
 * main-thread blocking on the report page, which is exactly what Lighthouse's
 * TBT counts. The token spans carry stable semantic classes (.th-comment,
 * .th-keyword, …) that global.css themes with CSS variables.
 */
const highlighter = createHighlighter({
  fallbackLanguage: 'plaintext',
  languages: [shell, php, diff, csharp],
});

const CODE_BLOCK_RE = /<pre><code(?: class="language-([\w-]+)")?>([\s\S]*?)<\/code><\/pre>/g;

function decodeEntities(text) {
  return text
    .replaceAll('&#x3C;', '<')
    .replaceAll('&#x3E;', '>')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function highlightCode(code, lang) {
  try {
    return highlighter.highlightToHtml(code, { lang });
  } catch {
    return `<pre class="th-code"><code>${escapeHtml(code)}</code></pre>`;
  }
}

function highlightCodeBlocks(html) {
  return html.replace(CODE_BLOCK_RE, (_match, lang, encoded) =>
    highlightCode(decodeEntities(encoded), lang),
  );
}

async function renderMarkdown(source, proc = processor) {
  const file = await proc.process(rewriteMedia(source));
  return highlightCodeBlocks(String(file));
}

function asString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function asStringArray(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [];
}

function isoDate(value) {
  const parsed = value instanceof Date ? value : new Date(String(value ?? ''));
  return Number.isNaN(parsed.getTime()) ? new Date(0).toISOString() : parsed.toISOString();
}

/**
 * Plain-text stand-in for a report card's summary when the frontmatter has no
 * `summary`. Reports are written with an executive summary first, so its
 * opening sentence is the right thing to show.
 */
function firstParagraph(html) {
  const match = /<p>([\s\S]*?)<\/p>/.exec(html);
  if (!match) return '';
  const text = decodeEntities(match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  if (text.length <= 180) return text;
  return `${text.slice(0, 180).replace(/\s+\S*$/, '')}…`;
}

function readDir(dir) {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
}

/**
 * WebP dimensions without a dependency. Covers all three bitstreams:
 * VP8X (extended), VP8 (lossy), VP8L (lossless) — format per the RIFF
 * container spec. Returns null for anything unparseable.
 */
function webpSize(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  let off = 12;
  while (off + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (fourcc === 'VP8X') {
      // 24-bit canvas width-1 / height-1 after 4 flag bytes.
      return { width: buf.readUIntLE(body + 4, 3) + 1, height: buf.readUIntLE(body + 7, 3) + 1 };
    }
    if (fourcc === 'VP8 ' && size >= 10) {
      // Keyframe: sync code 0x9D 0x01 0x2A, then 14-bit width/height.
      if (buf[body + 3] === 0x9d && buf[body + 4] === 0x01 && buf[body + 5] === 0x2a) {
        return { width: buf.readUInt16LE(body + 6) & 0x3fff, height: buf.readUInt16LE(body + 8) & 0x3fff };
      }
    }
    if (fourcc === 'VP8L' && size >= 5 && buf[body] === 0x2f) {
      // 14-bit width-1 / height-1 packed in the first 32 bits after the signature.
      const bits = buf.readUInt32LE(body + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    off = body + size + (size % 2);
  }
  return null;
}

/** Dimensions of a public/ image (currently WebP-only covers), or null. */
function imageSize(publicPath) {
  try {
    return webpSize(readFileSync(join(root, 'public', publicPath)));
  } catch {
    return null;
  }
}

/**
 * Mobile-sized cover, written by scripts/generate-image-variants.py. Returns
 * null when there is no smaller sibling (the image is already small).
 */
function imageVariant(publicPath) {
  const small = publicPath.replace(/\.webp$/, '-960.webp')
  if (small === publicPath) return null
  try {
    const size = webpSize(readFileSync(join(root, 'public', small)))
    return size ? { src: small.startsWith('/') ? small : `/${small}`, ...size } : null
  } catch {
    return null
  }
}

const slugOf = (path) => normalizeSlug(basename(path, '.md'));

const blogs = [];
for (const file of readDir(join(root, 'src', 'content', 'blogs'))) {
  const raw = readFileSync(join(root, 'src', 'content', 'blogs', file), 'utf8');
  const { data, content } = matter(raw);
  // Heading ids are written into the HTML so the post page's "on this page"
  // list can link to them, and collected here for the same list.
  const headings = [];
  const html = await renderMarkdown(
    content,
    markdownProcessor(() => (tree) => collectHeadings(tree, headings)),
  );
  blogs.push({
    slug: slugOf(file),
    title: asString(data.title, 'Untitled'),
    date: isoDate(data.date),
    description: asString(data.description),
    tags: asStringArray(data.tags),
    headings: headings.filter((h) => h.depth <= 3),
    html,
  });
}
blogs.sort((a, b) => b.date.localeCompare(a.date));

const projects = [];
for (const file of readDir(join(root, 'src', 'content', 'projects'))) {
  const raw = readFileSync(join(root, 'src', 'content', 'projects', file), 'utf8');
  const { data, content } = matter(raw);
  const technologies = Array.isArray(data.technologies)
    ? data.technologies.map((t) => ({
        name: asString(t?.name),
        icon: asString(t?.icon),
        docLink: asString(t?.docLink) || undefined,
      }))
    : [];
  // Cover dimensions (parsed from the WebP header) reserve the image's exact
  // box in the markup, so the loading skeleton matches and nothing shifts.
  const image = asString(data.image) || undefined;
  const dims = image ? imageSize(image) : null;
  projects.push({
    slug: slugOf(file),
    title: asString(data.title, 'Untitled').trim(),
    year: asString(data.year),
    description: asString(data.description),
    fullDescriptionHtml: await renderMarkdown(content),
    image,
    imageWidth: dims?.width,
    imageHeight: dims?.height,
    imageSmall: image ? imageVariant(image) ?? undefined : undefined,
    projectLink: asString(data.projectLink) || undefined,
    repoLink: asString(data.repoLink) || undefined,
    technologies,
  });
}
projects.sort((a, b) => {
  const yearDiff = Number.parseInt(b.year, 10) - Number.parseInt(a.year, 10);
  if (Number.isFinite(yearDiff) && yearDiff !== 0) return yearDiff;
  return a.title.localeCompare(b.title);
});

const reports = [];
for (const file of readDir(join(root, 'src', 'content', 'reports'))) {
  const raw = readFileSync(join(root, 'src', 'content', 'reports', file), 'utf8');
  const { data, content } = matter(raw);
  // Heading ids are written into the HTML so the report page's "on this page"
  // list can link to them, and collected here for the same list.
  const headings = [];
  const html = await renderMarkdown(
    content,
    markdownProcessor(() => (tree) => collectHeadings(tree, headings)),
  );
  const recommendedActions = Array.isArray(data.recommendedActions)
    ? data.recommendedActions
        .map((action) => ({
          title: asString(action?.title),
          detail: asString(action?.detail),
        }))
        .filter((action) => action.title)
    : [];
  const fixCode = asString(data.fix?.code);
  reports.push({
    slug: slugOf(file),
    title: asString(data.title, 'Untitled'),
    date: isoDate(data.date),
    author: asString(data.author),
    severity: asString(data.severity),
    cwe: asString(data.cwe),
    owasp: asString(data.owasp),
    tags: asStringArray(data.tags),
    pdf: asString(data.pdf) || undefined,
    summary: asString(data.summary) || firstParagraph(html),
    headings: headings.filter((h) => h.depth === 2).map(({ id, text }) => ({ id, text })),
    recommendedActions,
    fix: fixCode.trim()
      ? { lang: asString(data.fix?.lang, 'text'), html: highlightCode(fixCode, asString(data.fix?.lang)) }
      : undefined,
    prompt: asString(data.prompt).trim() || undefined,
    html,
  });
}
reports.sort((a, b) => b.date.localeCompare(a.date));

writeFileSync(outPath, JSON.stringify({ blogs, projects, reports }, null, 2) + '\n');
console.log(`[content] src/data/content.json (${blogs.length} blogs, ${projects.length} projects, ${reports.length} reports)`);
