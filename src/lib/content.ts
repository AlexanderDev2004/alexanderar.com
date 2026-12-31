// Content access layer — the markdown parsing itself runs at BUILD time in
// scripts/generate-content.mjs, which writes src/data/content.json. This
// module only types and serves that pre-rendered data, so none of the
// gray-matter / unified / remark toolchain ships to the browser.
//
// To add or edit content, change the .md files under src/content and let
// `bun run build` (or `bun run generate:content`) regenerate the JSON.
import raw from '../data/content.json';
import { normalizeSlug } from './slug';

export interface BlogHeading {
  id: string;
  text: string;
  /** Rendered heading level: 2 for a section, 3 for a subsection. */
  depth: number;
}

export interface BlogPost {
  slug: string;
  title: string;
  date: string; // ISO date
  description: string;
  tags: string[];
  /** Body headings, for the post page's "on this page" list. */
  headings: BlogHeading[];
  html: string;
}

export interface ProjectTech {
  name: string;
  icon: string;
  docLink?: string;
}

export interface Project {
  slug: string;
  title: string;
  year: string;
  description: string;
  fullDescriptionHtml: string;
  image?: string;
  /** Cover intrinsic size, parsed at build time — reserves the exact box. */
  imageWidth?: number;
  imageHeight?: number;
  /** 960px-wide sibling for phones, generated at build time (see scripts). */
  imageSmall?: { src: string; width: number; height: number };
  projectLink?: string;
  repoLink?: string;
  technologies: ProjectTech[];
}

export interface ReportHeading {
  id: string;
  text: string;
}

export interface ReportAction {
  title: string;
  detail: string;
}

export interface Report {
  slug: string;
  title: string;
  date: string;
  author: string;
  severity: string;
  cwe: string;
  owasp: string;
  tags: string[];
  pdf?: string;
  /** One-line description for the findings list. */
  summary: string;
  /** Body headings, for the report page's "on this page" list. */
  headings: ReportHeading[];
  recommendedActions: ReportAction[];
  /** Server-side fix shown under the recommended actions, pre-highlighted. */
  fix?: { lang: string; html: string };
  /** Prompt for an agent that can inspect the reader's infrastructure. */
  prompt?: string;
  html: string;
}

const content = raw as {
  blogs: BlogPost[];
  projects: Project[];
  reports: Report[];
};

export const blogs: BlogPost[] = content.blogs;
export const projects: Project[] = content.projects;
export const reports: Report[] = content.reports;

export function getBlog(slug: string): BlogPost | undefined {
  return blogs.find((b) => b.slug === normalizeSlug(slug));
}

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === normalizeSlug(slug));
}

export function getReport(slug: string): Report | undefined {
  return reports.find((r) => r.slug === normalizeSlug(slug));
}

/**
 * Neighbours of an entry in its list (array order = display order).
 * "prev" follows the site's reading direction (the item shown before it on
 * the index page), "next" the one after. Either side can be missing at the
 * ends of the list.
 */
export function getAdjacent<T extends { slug: string }>(
  list: T[],
  slug: string,
): { prev: T | undefined; next: T | undefined } {
  const i = list.findIndex((item) => item.slug === normalizeSlug(slug));
  if (i === -1) return { prev: undefined, next: undefined };
  return { prev: list[i - 1], next: list[i + 1] };
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
