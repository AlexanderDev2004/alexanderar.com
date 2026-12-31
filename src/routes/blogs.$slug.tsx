import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useLoaderData } from '@tanstack/react-router'
import { blogs, formatDate, getAdjacent, getBlog, type BlogHeading } from '../lib/content'
import { seo } from '../lib/seo'
import { Icon } from "../components/Icon"
import { PrevNext } from '../components/PrevNext'
import { MarkdownBody } from '../components/MarkdownBody'

export const Route = createFileRoute('/blogs/$slug')({
  head: (ctx) => {
    const post = getBlog(ctx.params.slug)
    if (!post) return {}
    return seo({
      title: `${post.title} - Alexander Agung Raya`,
      description: post.description,
      path: `/blogs/${post.slug}`,
      ogImage: `/og/blogs/${post.slug}.png`,
    })
  },
  component: BlogPostPage,
  loader: async ({ params }) => {
    const post = getBlog(params.slug)
    if (!post) {
      throw new Error(`Blog not found: ${params.slug}`)
    }
    return { post }
  },
})

const NO_HEADINGS: BlogHeading[] = []

/** Tracks which body heading has scrolled past the sticky nav. */
function useActiveHeading(headings: BlogHeading[]): string | null {
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(() => {
    if (headings.length === 0) return
    const elements = headings
      .map((heading) => document.getElementById(heading.id))
      .filter((el): el is HTMLElement => el !== null)
    if (elements.length === 0) return

    let ticking = false
    const update = () => {
      ticking = false
      const offset = 96
      let current: string | null = null
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= offset) current = el.id
        else break
      }
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      if (atBottom) current = elements[elements.length - 1].id
      setActiveId(current)
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      window.requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [headings])

  return activeId
}

function TocLinks({
  headings,
  activeId,
}: {
  headings: BlogHeading[]
  activeId: string | null
}) {
  return (
    <nav className="blog-toc" aria-label="On this page">
      {headings.map((heading) => {
        const isSub = heading.depth === 3
        const active = activeId === heading.id
        return (
          <a
            key={heading.id}
            href={`#${heading.id}`}
            className={`blog-toc-link${isSub ? ' is-sub' : ''}${active ? ' is-active' : ''}`}
            aria-current={active ? 'location' : undefined}
            onClick={(event) => {
              // Picking a destination closes the mobile list before the jump.
              const details = event.currentTarget.closest('details')
              if (details) details.open = false
            }}
          >
            {heading.text}
          </a>
        )
      })}
    </nav>
  )
}

function TocHead({ sections }: { sections: number }) {
  return (
    <span className="blog-toc-head-text">
      <span className="blog-toc-kicker">On this page</span>
      <span className="blog-toc-count">
        {sections} section{sections === 1 ? '' : 's'}
      </span>
    </span>
  )
}

function BlogPostPage() {
  const { post } = useLoaderData({ from: '/blogs/$slug' })
  const { prev, next } = getAdjacent(blogs, post.slug)
  const headings = post.headings ?? NO_HEADINGS
  const sections = headings.filter((heading) => heading.depth === 2).length
  const activeId = useActiveHeading(headings)
  const asideRef = useRef<HTMLElement>(null)

  // Keep the active link visible inside the desktop panel as the post scrolls.
  useEffect(() => {
    if (!activeId) return
    const aside = asideRef.current
    if (!aside) return
    const scroller = aside.querySelector<HTMLElement>('.blog-toc-scroll')
    const link = Array.from(aside.querySelectorAll<HTMLElement>('.blog-toc-link')).find(
      (el) => el.getAttribute('href') === `#${activeId}`,
    )
    if (!scroller || !link) return
    const linkRect = link.getBoundingClientRect()
    const boxRect = scroller.getBoundingClientRect()
    if (linkRect.top < boxRect.top + 6) {
      scroller.scrollTop += linkRect.top - boxRect.top - 6
    } else if (linkRect.bottom > boxRect.bottom - 6) {
      scroller.scrollTop += linkRect.bottom - boxRect.bottom + 6
    }
  }, [activeId])

  return (
    <article className="article blog-doc">
      <Link className="back" to="/blogs">
        <Icon name="mdi:arrow-left" /> back to all posts
      </Link>
      <h1>{post.title}</h1>
      <div className="meta">
        <span>
          <Icon name="mdi:calendar" /> {formatDate(post.date)}
        </span>
        {post.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </div>

      <div className={`blog-doc-grid${headings.length > 0 ? ' has-toc' : ''}`}>
        <div className="blog-body">
          {headings.length > 0 && (
            <details className="blog-toc-mobile">
              <summary>
                <TocHead sections={sections} />
                <span className="blog-toc-chevron">
                  <Icon name="mdi:chevron-down" />
                </span>
              </summary>
              <div className="blog-toc-mobile-list">
                <TocLinks headings={headings} activeId={activeId} />
              </div>
            </details>
          )}
          <MarkdownBody html={post.html} />
          <PrevNext
            basePath="/blogs"
            prev={prev && { slug: prev.slug, title: prev.title }}
            next={next && { slug: next.slug, title: next.title }}
          />
        </div>

        {headings.length > 0 && (
          <aside className="blog-aside" ref={asideRef}>
            <div className="blog-toc-card">
              <div className="blog-toc-head">
                <TocHead sections={sections} />
              </div>
              <div className="blog-toc-scroll">
                <TocLinks headings={headings} activeId={activeId} />
              </div>
            </div>
          </aside>
        )}
      </div>
    </article>
  )
}
