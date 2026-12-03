const LINE = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

const PATHS = {
  up: 'M12 19V5M5.5 11.5 12 5l6.5 6.5',
  plus: 'M12 5v14M5 12h14',
} as const

/** Small line icon inside a button label (painted icons start at 32 px). */
export function LineIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg {...LINE} className="line-icon">
      <path d={PATHS[name]} />
    </svg>
  )
}
