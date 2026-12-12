/**
 * The application icon.
 *
 * Mark: a small graph of event (circle), activity (rectangle) and gateway
 * (diamond) over two planes offset against each other -- parallax in the
 * literal sense, and one core carrying several languages. The nodes use the
 * language colours from state/languages.ts. Deliberately only three nodes:
 * anything finer falls apart at 32 pixels, which is exactly where an app icon
 * is seen most often.
 *
 * Usage:
 *   node scripts/icon.mjs [target.svg]              -> source file
 *   npx electron scripts/rasterize.mjs <target.png> -> PNG at 1024 x 1024
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

const S = 1024
const M = S / 2

/** Apple icon shape: a superellipse, not a plain rounded corner. */
function squircle(size, n = 5) {
  const r = size / 2
  const points = []
  for (let i = 0; i <= 240; i++) {
    const t = (i / 240) * Math.PI * 2
    const cos = Math.cos(t)
    const sin = Math.sin(t)
    const x = r * Math.sign(cos) * Math.abs(cos) ** (2 / n)
    const y = r * Math.sign(sin) * Math.abs(sin) ** (2 / n)
    points.push(`${(r + x).toFixed(2)} ${(r + y).toFixed(2)}`)
  }
  return `M${points.join(' L')} Z`
}

/** Flat plane in oblique view around (x, y). */
function plane(x, y, w, h) {
  return `M${x - w / 2 + h} ${y - h / 2} H${x + w / 2 + h / 2} L${x + w / 2 - h} ${y + h / 2} H${x - w / 2 - h / 2} Z`
}

function diamond(x, y, r) {
  return `M${x} ${y - r} L${x + r} ${y} L${x} ${y + r} L${x - r} ${y} Z`
}

/**
 * @param id  Unique namespace, so several icons on one page do not share
 *            the same gradient definitions.
 */
export function iconMarkup(id = 'px') {
  return `<defs>
    <linearGradient id="${id}-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3a3e"/>
      <stop offset="1" stop-color="#161618"/>
    </linearGradient>
    <linearGradient id="${id}-shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.10"/>
      <stop offset="0.5" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="${squircle(S)}" fill="url(#${id}-base)"/>
  <path d="${squircle(S)}" fill="url(#${id}-shine)"/>
  <!-- Light edge, so the dark icon does not vanish on a dark title bar. -->
  <path d="${squircle(S)}" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="24"/>
  <path d="${plane(M - 40, M - 130, 640, 270)}" fill="#ffffff" fill-opacity="0.10"/>
  <path d="${plane(M + 40, M + 160, 640, 270)}" fill="#ffffff" fill-opacity="0.20"/>
  <path d="M${M - 190} ${M - 130} H${M + 140} L${M - 10} ${M + 160} Z" fill="none" stroke="#ffffff"
        stroke-opacity="0.75" stroke-width="40" stroke-linejoin="round"/>
  <circle cx="${M - 190}" cy="${M - 130}" r="108" fill="#007aff"/>
  <rect x="${M + 45}" y="${M - 225}" width="190" height="190" rx="44" fill="#ff9500"/>
  <path d="${diamond(M - 10, M + 160, 150)}" fill="#af52de"/>`
}

export function iconSvg(id = 'px') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
${iconMarkup(id)}
</svg>
`
}

// Running the script directly writes the source file.
if (process.argv[1]?.endsWith('icon.mjs')) {
  const target = process.argv[2] ?? 'assets/icon.svg'
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, iconSvg())
  console.log('written:', target)
}
