import { createFileRoute } from '@tanstack/react-router'
import { FriendsNetwork } from '../components/FriendsNetwork'
import { contacts } from '../data/contact'
import { friends } from '../data/friends'
import { seo } from '../lib/seo'
import { Icon } from '../components/Icon'

export const Route = createFileRoute('/friends')({
  head: () =>
    seo({
      title: 'Friends - Alexander Agung Raya',
      description:
        'The people in Alexander Agung Raya’s corner of the internet — the ones I build with, learn from, and hang out with online.',
      path: '/friends',
    }),
  component: FriendsPage,
})

function FriendsPage() {
  const count = String(friends.length).padStart(2, '0')
  const emailHref =
    contacts.find((contact) => contact.id === 'email')?.href ??
    'mailto:alexanderagungraya08@gmail.com'

  return (
    <div className="wrap friends-page">
      <header className="hero">
        <h1>
          F<span className="sage">riends</span>
        </h1>
        <p className="hero-sub">
          <Icon name="mdi:account-group" />
          {friends.length} friends in my corner of the internet
        </p>
        <p className="hero-copy">
          The ones I build with, learn from, and hang out with online. Hover a
          name to see who is behind it and where to find them — click to open
          their portfolio.
        </p>
      </header>

      <section className="friends-network" aria-labelledby="friends-network-title">
        <div className="friends-network-head">
          <h2 id="friends-network-title">The friend network</h2>
          <p className="friends-network-meta">
            <span className="friends-live-dot" aria-hidden="true" />
            <span>{count} friends</span>
            <span className="friends-meta-sep">/</span>
            <span className="friends-meta-hover">hover to reveal</span>
            <span className="friends-meta-sep friends-meta-hover">/</span>
            <span className="friends-meta-hover">click to visit</span>
            <span className="friends-meta-touch">tap a name to visit</span>
          </p>
        </div>

        <FriendsNetwork />

        <p className="friends-note">
          <span>Want your node on this map?</span>
          <a href={emailHref} target="_blank" rel="noopener noreferrer">
            Say hello
          </a>
          <span aria-hidden="true">→</span>
        </p>
      </section>
    </div>
  )
}
