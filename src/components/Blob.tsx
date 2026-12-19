import type { Accessory, Face, Mood } from '../types'

interface Props {
  hue: number
  face?: Face
  mood?: Mood
  accessory?: Accessory
  size?: number
  title?: string
}

const bodies: Record<Face, string> = {
  round: 'M50 14c22 0 36 16 36 38s-14 38-36 38-36-14-36-38 14-38 36-38z',
  tall: 'M50 8c18 0 30 14 30 34v18c0 20-12 32-30 32S20 80 20 60V42C20 22 32 8 50 8z',
  square: 'M28 16h44c10 0 16 6 16 16v38c0 12-8 20-20 20H32c-12 0-20-8-20-20V32c0-10 6-16 16-16z',
}

function Eyes({ mood }: { mood: Mood }) {
  const ink = 'var(--ink)'
  switch (mood) {
    case 'happy':
      return (
        <g fill="none" stroke={ink} strokeWidth="3.5" strokeLinecap="round">
          <path d="M35 50q5-6 10 0" />
          <path d="M55 50q5-6 10 0" />
        </g>
      )
    case 'meh':
      return (
        <g stroke={ink} strokeWidth="3.5" strokeLinecap="round">
          <path d="M34 50h11" />
          <path d="M55 50h11" />
        </g>
      )
    case 'surprised':
      return (
        <g fill={ink}>
          <circle cx="40" cy="48" r="5" />
          <circle cx="60" cy="48" r="5" />
          <circle cx="41.5" cy="46.5" r="1.6" fill="#fff" />
          <circle cx="61.5" cy="46.5" r="1.6" fill="#fff" />
        </g>
      )
    case 'angry':
      return (
        <g>
          <g stroke={ink} strokeWidth="3.5" strokeLinecap="round">
            <path d="M33 40l11 5" />
            <path d="M67 40l-11 5" />
          </g>
          <circle cx="40" cy="51" r="3.5" fill={ink} />
          <circle cx="60" cy="51" r="3.5" fill={ink} />
        </g>
      )
    default:
      return (
        <g fill={ink}>
          <circle cx="40" cy="49" r="3.8" />
          <circle cx="60" cy="49" r="3.8" />
          <circle cx="41.2" cy="47.8" r="1.2" fill="#fff" />
          <circle cx="61.2" cy="47.8" r="1.2" fill="#fff" />
        </g>
      )
  }
}

function Mouth({ mood }: { mood: Mood }) {
  const p = { fill: 'none', stroke: 'var(--ink)', strokeWidth: 3.2, strokeLinecap: 'round' as const }
  switch (mood) {
    case 'happy':
      return <path d="M42 62q8 9 16 0" {...p} fill="var(--ink)" />
    case 'meh':
      return <path d="M44 65h12" {...p} />
    case 'surprised':
      return <ellipse cx="50" cy="66" rx="4" ry="5" fill="var(--ink)" />
    case 'angry':
      return <path d="M42 68q8-7 16 0" {...p} />
    default:
      return <path d="M44 63q6 5 12 0" {...p} />
  }
}

function Extra({ accessory, hue }: { accessory?: Accessory; hue: number }) {
  const ink = 'var(--ink)'
  switch (accessory) {
    case 'glasses':
      return (
        <g fill="none" stroke={ink} strokeWidth="2.5">
          <circle cx="40" cy="49" r="8" />
          <circle cx="60" cy="49" r="8" />
          <path d="M48 49h4" />
        </g>
      )
    case 'bow':
      return (
        <g fill="var(--bubblegum)" stroke={ink} strokeWidth="2" strokeLinejoin="round">
          <path d="M62 17L50 9v16z" />
          <path d="M62 17l12-8v16z" />
          <circle cx="62" cy="17" r="4" />
        </g>
      )
    case 'headphones':
      return (
        <g stroke={ink} strokeWidth="2.5">
          <path d="M18 46q0-34 32-34t32 34" fill="none" strokeWidth="4" />
          <rect x="10" y="40" width="12" height="20" rx="5" fill="var(--sunny)" />
          <rect x="78" y="40" width="12" height="20" rx="5" fill="var(--sunny)" />
        </g>
      )
    case 'beanie':
      return (
        <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M20 34q0-24 30-24t30 24z" fill={`hsl(${(hue + 160) % 360} 55% 62%)`} />
          <rect x="17" y="30" width="66" height="9" rx="4" fill={`hsl(${(hue + 160) % 360} 50% 52%)`} />
          <circle cx="50" cy="8" r="5" fill="#fff" />
        </g>
      )
    case 'tie':
      return (
        <g stroke={ink} strokeWidth="2" strokeLinejoin="round" fill="var(--bubblegum)">
          <path d="M46 78h8l-1 4 4 10h-14l4-10z" />
        </g>
      )
    case 'cap':
      return (
        <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M22 30q0-20 28-20t28 20z" fill="var(--bubblegum)" />
          <path d="M60 30h30q-2 6-10 6H60z" fill="var(--bubblegum)" />
        </g>
      )
    case 'antenna':
      return (
        <g stroke={ink} strokeWidth="2.5" strokeLinecap="round">
          <path d="M50 16V5" />
          <circle cx="50" cy="5" r="4" fill="var(--sunny)" />
        </g>
      )
    default:
      return null
  }
}

/** A cartoon blob person. Hue gives each character a color; mood changes the face. */
export function Blob({ hue, face = 'round', mood = 'neutral', accessory, size = 40, title }: Props) {
  return (
    <svg
      className={`blob mood-${mood}`}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d={bodies[face]} fill={`hsl(${hue} 70% 72%)`} stroke="var(--ink)" strokeWidth="3" />
      <path d={bodies[face]} fill={`hsl(${hue} 70% 60%)`} clipPath="inset(70% 0 0 0)" opacity="0.5" />
      <ellipse cx="31" cy="60" rx="6" ry="3.5" fill="var(--bubblegum)" opacity="0.45" />
      <ellipse cx="69" cy="60" rx="6" ry="3.5" fill="var(--bubblegum)" opacity="0.45" />
      <Eyes mood={mood} />
      <Mouth mood={mood} />
      <Extra accessory={accessory} hue={hue} />
    </svg>
  )
}
