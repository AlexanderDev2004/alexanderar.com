import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Icon } from './Icon'
import { friends, friendsHost } from '../data/friends'

type Point = { x: number; y: number }
type Box = {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  cx: number
  cy: number
}
type NodeStyle = CSSProperties & {
  '--x': string
  '--y': string
  '--delay': string
}

const HOST_ID = 'host'
const pad = (n: number) => String(n).padStart(2, '0')
// Effects still run on the client; useLayoutEffect is just measured before paint
// once hydrated. On the server the page only renders the static markup.
const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect

function localRect(el: Element, mapRect: DOMRect): Box {
  const r = el.getBoundingClientRect()
  const left = r.left - mapRect.left
  const top = r.top - mapRect.top
  return {
    left,
    top,
    right: left + r.width,
    bottom: top + r.height,
    width: r.width,
    height: r.height,
    cx: left + r.width / 2,
    cy: top + r.height / 2,
  }
}

const pointOn = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

// A friend node is a capsule: a rectangle with fully rounded ends.
const inCapsule = (rect: Box, x: number, y: number) => {
  const radius = rect.height / 2
  const centerY = rect.top + radius
  const nearestX = Math.max(rect.left + radius, Math.min(x, rect.right - radius))
  const dx = x - nearestX
  const dy = y - centerY
  return dx * dx + dy * dy <= radius * radius
}

// Where the segment a→b leaves (exiting) or enters (entering) a capsule.
const crossing = (rect: Box, a: Point, b: Point, entering: boolean) => {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    const p = pointOn(a, b, mid)
    const inside = inCapsule(rect, p.x, p.y)
    if (entering) {
      if (inside) hi = mid
      else lo = mid
    } else if (inside) {
      lo = mid
    } else {
      hi = mid
    }
  }
  return entering ? hi : lo
}

function positionTip(map: HTMLDivElement, node: HTMLElement, tip: HTMLDivElement) {
  const mapRect = map.getBoundingClientRect()
  const nodeRect = node.getBoundingClientRect()
  const tipW = tip.offsetWidth
  const tipH = tip.offsetHeight
  const gap = 18
  const inset = 10
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))

  const shape = {
    left: nodeRect.left - mapRect.left,
    top: nodeRect.top - mapRect.top,
    right: nodeRect.right - mapRect.left,
    bottom: nodeRect.bottom - mapRect.top,
    cx: nodeRect.left - mapRect.left + nodeRect.width / 2,
    cy: nodeRect.top - mapRect.top + nodeRect.height / 2,
  }

  // Other tags are obstacles: choose a side with free space so the card
  // never covers a neighbouring name.
  const obstacles = [...map.querySelectorAll('.friend-node')]
    .filter((n) => n !== node)
    .map((n) => {
      const r = n.getBoundingClientRect()
      return {
        left: r.left - mapRect.left - 6,
        top: r.top - mapRect.top - 6,
        right: r.right - mapRect.left + 6,
        bottom: r.bottom - mapRect.top + 6,
      }
    })

  const candidates = [
    { placement: 'top', left: shape.cx - tipW / 2, top: shape.top - tipH - gap },
    { placement: 'bottom', left: shape.cx - tipW / 2, top: shape.bottom + gap },
    { placement: 'right', left: shape.right + gap, top: shape.cy - tipH / 2 },
    { placement: 'left', left: shape.left - tipW - gap, top: shape.cy - tipH / 2 },
  ]

  let best: {
    placement: string
    left: number
    top: number
    score: number
    inBounds: boolean
  } | null = null

  for (const candidate of candidates) {
    const isSide = candidate.placement === 'left' || candidate.placement === 'right'
    const left = isSide
      ? candidate.left
      : clamp(candidate.left, inset, mapRect.width - tipW - inset)
    const top = isSide
      ? clamp(candidate.top, inset, mapRect.height - tipH - inset)
      : candidate.top
    const rect = { left, top, right: left + tipW, bottom: top + tipH }

    const inBounds =
      rect.left >= inset - 0.5 &&
      rect.top >= inset - 0.5 &&
      rect.right <= mapRect.width - inset + 0.5 &&
      rect.bottom <= mapRect.height - inset + 0.5

    let overlap = 0
    for (const obstacle of obstacles) {
      const w = Math.min(rect.right, obstacle.right) - Math.max(rect.left, obstacle.left)
      const h = Math.min(rect.bottom, obstacle.bottom) - Math.max(rect.top, obstacle.top)
      if (w > 0 && h > 0) overlap += w * h
    }

    const score = (inBounds ? 0 : 1e9) + overlap
    if (!best || score < best.score) {
      best = { ...candidate, left, top, score, inBounds }
    }
  }

  if (!best) return

  if (!best.inBounds) {
    best.left = clamp(best.left, inset, Math.max(inset, mapRect.width - tipW - inset))
    best.top = clamp(best.top, inset, Math.max(inset, mapRect.height - tipH - inset))
  }

  tip.dataset.placement = best.placement
  tip.style.left = `${best.left}px`
  tip.style.top = `${best.top}px`

  if (best.placement === 'left' || best.placement === 'right') {
    const caret = clamp(shape.cy - best.top, 16, Math.max(16, tipH - 16))
    tip.style.setProperty('--caret-y', `${caret}px`)
  } else {
    const caret = clamp(shape.cx - best.left, 16, Math.max(16, tipW - 16))
    tip.style.setProperty('--caret-x', `${caret}px`)
  }
}

export function FriendsNetwork() {
  const [active, setActive] = useState<string | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<SVGSVGElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef(new Map<string, HTMLAnchorElement>())

  const nodeRef = (id: string) => (el: HTMLAnchorElement | null) => {
    if (el) nodeRefs.current.set(id, el)
    else nodeRefs.current.delete(id)
  }

  const activeFriend =
    active && active !== HOST_ID
      ? friends.find((friend) => friend.id === active) ?? null
      : null

  const activeInfo =
    active === HOST_ID
      ? {
          kicker: 'Host',
          index: `${pad(friends.length)} friends`,
          name: friendsHost.name,
          site: friendsHost.site,
        }
      : activeFriend
        ? {
            kicker: 'Friend',
            index: `${pad(friends.indexOf(activeFriend) + 1)} / ${pad(friends.length)}`,
            name: activeFriend.name,
            site: activeFriend.site,
          }
        : null

  const enter = (id: string) => (event: ReactPointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType === 'touch') return
    setActive(id)
  }

  const leave = (id: string) => (event: ReactPointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType === 'touch') return
    setActive((current) => (current === id ? null : current))
  }

  useIsomorphicLayoutEffect(() => {
    const map = mapRef.current
    const svg = linesRef.current
    if (!map || !svg) return

    let frame = 0

    const draw = () => {
      const mapRect = map.getBoundingClientRect()
      const host = nodeRefs.current.get(HOST_ID)
      if (!host) return

      const hostRect = localRect(host, mapRect)
      const a = { x: hostRect.cx, y: hostRect.cy }
      const lineElements = svg.querySelectorAll<SVGLineElement>('line[data-for]')

      lineElements.forEach((line) => {
        const id = line.dataset.for
        const node = id ? nodeRefs.current.get(id) : null
        if (!node) return

        const targetRect = localRect(node, mapRect)
        const b = { x: targetRect.cx, y: targetRect.cy }
        const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const gap = 0.5 / distance

        const exitT = crossing(hostRect, a, b, false)
        const entryT = crossing(targetRect, a, b, true)
        const startT = Math.min(exitT + gap, 1)
        const endT = Math.max(entryT - gap, 0)

        if (endT <= startT) {
          line.style.display = 'none'
          return
        }

        line.style.display = ''
        const p1 = pointOn(a, b, startT)
        const p2 = pointOn(a, b, endT)
        line.setAttribute('x1', p1.x.toFixed(1))
        line.setAttribute('y1', p1.y.toFixed(1))
        line.setAttribute('x2', p2.x.toFixed(1))
        line.setAttribute('y2', p2.y.toFixed(1))
      })

      // The SVG fades in once the first measurement is done, so the server
      // HTML never paints zero-length connector lines.
      map.dataset.ready = 'true'
    }

    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(draw)
    }

    const handleResize = () => {
      setActive(null)
      if (tipRef.current) {
        tipRef.current.style.left = ''
        tipRef.current.style.top = ''
      }
      schedule()
    }

    schedule()

    let observer: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule)
      observer.observe(map)
    }
    window.addEventListener('resize', handleResize)
    document.fonts?.ready.then(schedule).catch(() => {})

    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', handleResize)
    }
  }, [])

  useIsomorphicLayoutEffect(() => {
    if (!active) return
    const map = mapRef.current
    const tip = tipRef.current
    const node = nodeRefs.current.get(active)
    if (!map || !tip || !node) return
    positionTip(map, node, tip)
  }, [active])

  useEffect(() => {
    if (!active) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [active])

  const hostStyle = { '--x': '44%', '--y': '52%', '--delay': '0ms' } as NodeStyle
  const mapClass = [
    'friends-map',
    active ? 'has-active' : '',
    active === HOST_ID ? 'is-host-active' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div ref={mapRef} className={mapClass}>
      <div className="friends-map-decor" aria-hidden="true">
        <div className="friends-orbit friends-orbit-1" />
        <div className="friends-orbit friends-orbit-2" />
      </div>

      <svg ref={linesRef} className="friends-lines" aria-hidden="true">
        {friends.map((friend) => (
          <line
            key={friend.id}
            data-for={friend.id}
            className={active === friend.id ? 'is-lit' : undefined}
          />
        ))}
      </svg>

      <a
        ref={nodeRef(HOST_ID)}
        className={`friend-node friend-node-host${active === HOST_ID ? ' is-current' : ''}`}
        href={friendsHost.url}
        target="_blank"
        rel="noopener noreferrer"
        style={hostStyle}
        onPointerEnter={enter(HOST_ID)}
        onPointerLeave={leave(HOST_ID)}
        onFocus={() => setActive(HOST_ID)}
        onBlur={() => setActive((current) => (current === HOST_ID ? null : current))}
        aria-label={`${friendsHost.name}, the host — open ${friendsHost.site}`}
      >
        <span className="friend-node-name">{friendsHost.name}</span>
        <span className="friend-node-badge" aria-hidden="true">
          <Icon name="mdi:arrow-top-right" />
        </span>
      </a>

      {friends.map((friend, index) => (
        <a
          key={friend.id}
          ref={nodeRef(friend.id)}
          className={`friend-node friend-size-${friend.size} friend-tone-${friend.tone}${
            active === friend.id ? ' is-current' : ''
          }`}
          href={friend.url}
          target="_blank"
          rel="noopener noreferrer"
          style={
            {
              '--x': `${friend.x}%`,
              '--y': `${friend.y}%`,
              '--delay': `${120 + index * 80}ms`,
            } as NodeStyle
          }
          onPointerEnter={enter(friend.id)}
          onPointerLeave={leave(friend.id)}
          onFocus={() => setActive(friend.id)}
          onBlur={() => setActive((current) => (current === friend.id ? null : current))}
          aria-label={`${friend.name} — open ${friend.site}`}
        >
          {friend.name}
          <span className="friend-node-badge" aria-hidden="true">
            <Icon name="mdi:arrow-top-right" />
          </span>
        </a>
      ))}

      <div
        ref={tipRef}
        className={`friends-tip${activeInfo ? ' show' : ''}`}
        role="tooltip"
        aria-hidden={!activeInfo}
      >
        {activeInfo && (
          <>
            <p className="friends-tip-kicker">
              <span>{activeInfo.kicker}</span>
              <span className="friends-tip-index">{activeInfo.index}</span>
            </p>
            <p className="friends-tip-name">{activeInfo.name}</p>
            <p className="friends-tip-link">
              <Icon name="mdi:earth" />
              <span className="friends-tip-domain">{activeInfo.site}</span>
              <Icon name="mdi:arrow-top-right" className="friends-tip-arrow" />
            </p>
          </>
        )}
      </div>

      <p className="friends-map-coord" aria-hidden="true">−7.98° S / 112.63° E</p>
      <p className="friends-map-hint" aria-hidden="true">hover · click</p>
    </div>
  )
}
