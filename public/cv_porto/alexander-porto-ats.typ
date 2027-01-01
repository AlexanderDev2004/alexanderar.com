#set page(margin: (top: 1.1cm, bottom: 1.1cm, left: 1.8cm, right: 1.8cm))
#set text(size: 10pt)
#set par(justify: false, leading: 0.45em)

#let section-color = rgb("#7b1e3a")
#let name-color = rgb("#1f3b82")

#let section(title) = [
  #v(0.7em)
  #text(size: 12.5pt, weight: "bold", fill: section-color)[#title]
  #v(0.12em)
  #line(length: 100%, stroke: 0.8pt + rgb("#222222"))
  #v(0.35em)
]

#let two-col(left, right) = grid(
  columns: (1fr, auto),
  gutter: 0.7em,
  [#left],
  [#right],
)

// Pill next to a role name; solid = current role, outline = secondary role.
#let badge(label, solid: true) = box(
  fill: if solid { section-color } else { none },
  stroke: if solid { none } else { 0.5pt + section-color },
  inset: (x: 0.5em, y: 0.1em),
  radius: 1em,
  text(
    size: 7pt,
    weight: "bold",
    fill: if solid { white } else { section-color },
    upper(label),
  ),
)

// One role inside a company entry that covered several roles.
#let subrole(name, label, solid, when) = grid(
  columns: (1fr, auto),
  gutter: 0.7em,
  [#text(weight: "bold")[#name] #h(0.3em) #badge(label, solid: solid)],
  [#text(size: 9.3pt, fill: rgb("#555555"))[#when]],
)

// One role at an organization: italic title left, dates right.
#let orgrole(name, when) = grid(
  columns: (1fr, auto),
  gutter: 0.7em,
  [#emph[#name]],
  [#text(size: 9.3pt, fill: rgb("#555555"))[#when]],
)

#align(center)[
  #text(size: 25pt, weight: "bold", fill: name-color)[Alexander Agung Raya]
]

#v(0.28em)

#align(center)[
  Indonesia |
  #link("mailto:alexanderagungraya08@gmail.com")[alexanderagungraya08\@gmail.com] |
  #link("https://github.com/AlexanderDev2004")[github.com/AlexanderDev2004] |
  #link("https://linkedin.com/in/alexanderagungraya")[linkedin.com/in/alexanderagungraya] |
  #link("https://alexanderar.com")[alexanderar.com]
]

#section("WORK EXPERIENCE")

#two-col([
  #text(weight: "bold")[Fullstack Web Developer]
], [Jan 2026 - June 2026])
#two-col([
  PT. Surabaya Autocomp Indonesia - Internship
], [#emph[Mojokerto, Indonesia]])

- Built scalable backend services with Django for internal web applications.
- Managed PostgreSQL queries and schema updates to improve data reliability.
- Implemented REST API endpoints and authentication flows for core features.

#text(weight: "bold")[Stack:] Django, PostgreSQL, REST API, JavaScript

#v(0.55em)

#two-col([
  #text(weight: "bold")[Game Developer & Game Programmer Intern — Ariverse Studio]
], [Sep 2025 --- Present])
#two-col([
  Contract (Remote) & Campus Internship (On-site)
], [#emph[Indonesia]])

#v(0.25em)
#subrole([Game Developer], "Part-time · Remote", true, [Sep 2025 --- Present])
#v(0.12em)
#subrole([Game Programmer Intern], "Program internship Campus (Polinema)", false, [Jul 2026 --- Dec 2026])
#v(0.4em)

- Developed gameplay systems and interactive mechanics using Unity and C\#.
- Collaborated with designers and artists to deliver immersive game experiences.
- Optimized performance for desktop and mobile targets.

#text(weight: "bold")[Stack:] Unity, C\#, Game Development

#section("PROJECTS")

#two-col([
  #text(weight: "bold")[G2W — Game to Website]
  (#text(fill: section-color)[#link("https://g2w.alexanderar.com")[g2w.alexanderar.com]])
], [2026])

- Built and shipped an open-source, TypeScript-first framework for browser games as a pnpm monorepo of 8 published npm packages: renderer-agnostic core, Effect-based runtime, PixiJS renderer, DOM/gamepad input, web audio, devtools, and a `create-g2w` CLI scaffold.
- Enforced architecture by tests — the core has zero runtime dependencies and the same conformance suite runs against WebGL, Canvas, and WebGPU backends in real headless browsers; 453/453 tests green in CI on every commit.
- Shipped a live Astro documentation site with Ctrl+K search, playground, and a headless-Chrome benchmark harness (60 fps up to 5,000 sprites) comparing against raw PixiJS, Phaser 4, and Three.js, deployed to Cloudflare Pages via CI.

#text(weight: "bold")[Stack:] TypeScript, pnpm Workspaces, PixiJS, Effect, Vitest, Astro, Cloudflare Pages, npm Trusted Publishing

#v(0.25em)

#two-col([
  #text(weight: "bold")[LearnMap]
  (#text(fill: section-color)[#link("https://github.com/AlexanderDev2004/Learmap-kitbuild")[github.com/AlexanderDev2004/Learmap-kitbuild]])
], [2026])

- Reimplemented the KitBuild Concept Map platform (Hiroshima University) as my bachelor thesis: goal-map editor, automatic kit generation, and automatic diagnosis of student concept maps for formative assessment.
- Implemented the thesis experiment as a first-class feature — segmenting goal maps into ordered kit segments with Paragraph and Depth-Topic models — plus quiz builder, assignments, and a research analytics dashboard with CSV export.
- Deployed end-to-end on Cloudflare Workers with a typed Effect service layer, Drizzle ORM on LibSQL/Turso, and a drag-and-drop concept map canvas.

#text(weight: "bold")[Stack:] TanStack Start, React, TypeScript, Effect, Drizzle ORM, LibSQL/Turso, Cloudflare Workers

#v(0.25em)

#two-col([
  #text(weight: "bold")[LogBook Internship]
  (#text(fill: section-color)[#link("https://logbook.alexanderar.com")[logbook.alexanderar.com]])
], [2026])

- Built a deployed internship log book platform that replaces the manual Word/Typst workflow: weekly activities, AI text refinement with bring-your-own API keys, and PDF export in the exact official campus template.
- Designed a three-party signing flow (student, field supervisor, academic advisor) through private single-use links with drawn signatures and lock-on-sign rules.
- Compiled the final PDF in-browser with the Typst WASM compiler and metric-compatible fonts, deployed via Alchemy to Cloudflare Workers with Drizzle on Cloudflare D1.

#text(weight: "bold")[Stack:] TanStack Start, React, TypeScript, Effect, Drizzle ORM, Cloudflare D1, Typst WASM, Alchemy

#v(0.25em)

#two-col([
  #text(weight: "bold")[Portofolio Alex]
  (#text(fill: section-color)[#link("https://alexanderar.com")[alexanderar.com]])
], [2026 --- Present])

- Rebuilt my personal portfolio from scratch using TanStack Start, React 19, Tailwind CSS 4, and Bun, deployed to Cloudflare Workers via GitHub Actions CI/CD.
- Built a typed Markdown content pipeline for projects, blogs, and security reports, with live GitHub data (contributions and merged PRs) snapshotted at build time and refreshed on the client via TanStack Query.
- Automated build-time OG image generation (Python/Pillow) for every page, with per-route SEO metadata and a fully type-safe file-based router.

#text(weight: "bold")[Stack:] TanStack Start, React, Tailwind CSS, TypeScript, Bun, Cloudflare Workers

#v(0.25em)


#two-col([
  #text(weight: "bold")[Decimatex]
  (#text(fill: section-color)[#link("https://github.com/AlexanderDev2004/decimatex")[github.com/AlexanderDev2004/decimatex]])
], [2026])

- Built a Decision Support System (DSS) platform that automates decision analysis using MCDM (Multi-Criteria Decision Making) methods.
- Developed a user-friendly interface for calculating and making decisions with dashboard monitoring.
- Created cross-platform desktop application using Electron with Bun, Hono, and PostgreSQL.

#text(weight: "bold")[Stack:] Bun, Tanstack, Effect, Hono, Drizzle, PostgreSQL, Tailwind CSS, Electron

#v(0.25em)

#two-col([
  #text(weight: "bold")[GitTrace]
  (#text(fill: section-color)[#link("https://github.com/ekyaaa/git_trace")[github.com/ekyaaa/git_trace]])
], [2026])

- Developed a Flutter Desktop application that generates monthly internship reports from local Git activity.
- Built interactive calendar visualization with commit statistics and working hours tracking.
- Implemented multi-format export (Excel, Word, PDF) with custom template support and CI/CD automation.

#text(weight: "bold")[Stack:] Flutter, Dart, Git

#v(0.25em)

#two-col([
  #text(weight: "bold")[Lapor Sana]
  (#text(fill: section-color)[#link("https://github.com/AlexanderDev2004/LaporSana")[github.com/AlexanderDev2004/LaporSana]])
], [2025])

- Built a campus facility issue reporting and management platform.
- Developed recommendation workflow support with Python-based decision logic.
- Implemented backend and UI modules for report handling and status tracking.

#text(weight: "bold")[Stack:] Laravel, MySQL, Tailwind CSS, Python

#v(0.25em)

#two-col([
  #text(weight: "bold")[Ijen Driver]
  (#text(fill: section-color)[#link("https://github.com/AlexanderDev2004/ijen-driver")[github.com/AlexanderDev2004/ijen-driver]])
], [2025])

- Developed a booking platform for tour driver services.
- Built full-stack features for booking data, driver data, and responsive pages.
- Improved usability with a simple flow and mobile-friendly interface.

#text(weight: "bold")[Stack:] Laravel, MySQL, Tailwind CSS


#section("EDUCATION")

#two-col([
  #text(weight: "bold")[State Polytechnic of Malang]
], [Malang])
#two-col([
  #emph[Diploma 4 Informatics Engineering]
], [#emph[2023 --- Present]])

- Relevant focus: software engineering, web development, and databases.

#section("ORGANIZATION EXPERIENCE")

#two-col([
  #text(weight: "bold")[Workshop Riset Informatika (WRI)]
  #text(fill: rgb("#555555"))[ --- Malang, Indonesia]
], [#emph[Oct 2023 --- Feb 2026]])

#v(0.25em)
#orgrole([Vice Head of Game Development Division], [Feb 2025 --- Feb 2026])
- Co-led the Game Development miniclass: planned activities, coordinated mentors, and gathered feedback.

#v(0.12em)
#orgrole([Game Development Mentor], [Oct 2024 --- Feb 2026])
- Mentored participants on Unity and C\#, reviewing code and game design and advising on technical growth.

#v(0.12em)
#orgrole([Head of Web Developer Division], [Feb 2024 --- Jan 2025])
- Led the Web Developer Division: strategic planning, resource allocation, and a mentor team.

#v(0.12em)
#orgrole([Web Developer Mentor], [Oct 2023 --- Jan 2025])
- Guided 100+ mentees in web development and supported their educational and professional growth.
