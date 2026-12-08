export type FriendTone = 'sage' | 'blue' | 'lavender' | 'blush' | 'tan' | 'peach'
export type FriendSize = 'lg' | 'md' | 'sm'

export interface Friend {
  id: string
  name: string
  url: string
  /** Domain shown in the hover card. */
  site: string
  tone: FriendTone
  /** Position inside the network map, in percent. */
  x: number
  y: number
  size: FriendSize
}

export const friendsHost = {
  name: 'Alex',
  url: 'https://alexanderar.com/',
  site: 'alexanderar.com',
} as const

export const friends: Friend[] = [
  {
    id: 'haqi',
    name: 'Haqi',
    url: 'https://byhaqi.my.id/',
    site: 'byhaqi.my.id',
    tone: 'tan',
    x: 34,
    y: 13,
    size: 'lg',
  },
  {
    id: 'khalid',
    name: 'Khalid',
    url: 'https://fiinnyy.my.id/',
    site: 'fiinnyy.my.id',
    tone: 'blue',
    x: 71,
    y: 27,
    size: 'md',
  },
  {
    id: 'rakai',
    name: 'Rakai',
    url: 'https://rakaiseto.com/',
    site: 'rakaiseto.com',
    tone: 'lavender',
    x: 74,
    y: 61,
    size: 'lg',
  },
  {
    id: 'syahrul',
    name: 'Syahrul',
    url: 'https://ryuko.my.id/',
    site: 'ryuko.my.id',
    tone: 'blush',
    x: 47,
    y: 87,
    size: 'md',
  },
  {
    id: 'yanuar',
    name: 'Yanuar',
    url: 'https://nuarthy.my.id/',
    site: 'nuarthy.my.id',
    tone: 'sage',
    x: 16,
    y: 42,
    size: 'sm',
  },
  {
    id: 'dicha',
    name: 'Dicha',
    url: 'https://elianiva.com/',
    site: 'elianiva.com',
    tone: 'peach',
    x: 18,
    y: 74,
    size: 'md',
  },
]
