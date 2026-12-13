/**
 * Line wrapping for labels.
 *
 * SVG does not wrap text by itself. The width is estimated from the average
 * character width -- accurate enough for labels in models and much faster
 * than real measuring in the DOM.
 */

/** Empirical value for the system font: character width per font size. */
const AVG_CHAR_RATIO = 0.54

export function wrapText(text: string, maxWidth: number, fontSize: number, maxLines = 4): string[] {
  const trimmed = text.trim()
  if (trimmed === '') return []

  const charsPerLine = Math.max(1, Math.floor(maxWidth / (fontSize * AVG_CHAR_RATIO)))
  // A hard break keeps one column for the hyphen -- but always takes at least
  // one character. With a one-character line it would otherwise take none and
  // never end (a tiny element froze the whole window).
  const chunk = Math.max(1, charsPerLine - 1)
  const hyphen = chunk < charsPerLine ? '‐' : ''
  const lines: string[] = []
  let current = ''

  for (const word of trimmed.split(/\s+/)) {
    // Past the limit everything else is cut off anyway.
    if (lines.length > maxLines) break
    const candidate = current === '' ? word : `${current} ${word}`
    if (candidate.length <= charsPerLine) {
      current = candidate
      continue
    }
    if (current !== '') lines.push(current)
    // A single word longer than the line is hard-broken.
    let rest = word
    while (rest.length > charsPerLine && lines.length <= maxLines) {
      lines.push(rest.slice(0, chunk) + hyphen)
      rest = rest.slice(chunk)
    }
    current = rest
  }
  if (current !== '') lines.push(current)

  if (lines.length <= maxLines) return lines
  const shortened = lines.slice(0, maxLines)
  shortened[maxLines - 1] = shortened[maxLines - 1]!.replace(/.{1}$/, '…')
  return shortened
}

/** Line height of labels as a multiple of the font size. */
export const LINE_FACTOR = 1.25

/**
 * Fits a label into a box: wraps it to the width, uses as many lines as the
 * height allows and shrinks the font step by step down to `minSize` before
 * breaking words or cutting the text off. So the label follows when an
 * element is resized.
 */
export function fitText(
  text: string,
  width: number,
  height: number,
  fontSize: number,
  minSize = 8
): { lines: string[]; fontSize: number } {
  const linesFor = (size: number) => Math.max(1, Math.floor(height / (size * LINE_FACTOR)))
  for (let size = fontSize; size > minSize; size -= 1) {
    const lines = wrapText(text, width, size, linesFor(size) + 1)
    if (lines.length <= linesFor(size) && !lines.some((l) => l.endsWith('‐'))) return { lines, fontSize: size }
  }
  return { lines: wrapText(text, width, minSize, linesFor(minSize)), fontSize: minSize }
}
