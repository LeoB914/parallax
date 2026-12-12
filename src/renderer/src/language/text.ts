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
  const lines: string[] = []
  let current = ''

  for (const word of trimmed.split(/\s+/)) {
    const candidate = current === '' ? word : `${current} ${word}`
    if (candidate.length <= charsPerLine) {
      current = candidate
      continue
    }
    if (current !== '') lines.push(current)
    // A single word longer than the line is hard-broken.
    if (word.length > charsPerLine) {
      let rest = word
      while (rest.length > charsPerLine) {
        lines.push(rest.slice(0, charsPerLine - 1) + '‐')
        rest = rest.slice(charsPerLine - 1)
      }
      current = rest
    } else {
      current = word
    }
  }
  if (current !== '') lines.push(current)

  if (lines.length <= maxLines) return lines
  const shortened = lines.slice(0, maxLines)
  shortened[maxLines - 1] = shortened[maxLines - 1]!.replace(/.{1}$/, '…')
  return shortened
}
