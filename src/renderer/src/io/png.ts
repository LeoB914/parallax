/**
 * PNG from an SVG drawing.
 *
 * The browser can draw SVG onto a pixel canvas; that is exactly what we use.
 * This way the bitmap comes from the same source as the vector export and
 * cannot deviate from it.
 */

/** Multiple of the screen resolution. 2 corresponds to a Retina image. */
export const DEFAULT_SCALE = 2

export async function svgToPngBase64(
  svg: string,
  width: number,
  height: number,
  scale = DEFAULT_SCALE
): Promise<string> {
  const image = new Image()
  image.width = width
  image.height = height

  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('The drawing could not be converted into a bitmap'))
    image.src = source
  })

  const area = document.createElement('canvas')
  area.width = Math.max(1, Math.round(width * scale))
  area.height = Math.max(1, Math.round(height * scale))
  const ctx = area.getContext('2d')
  if (!ctx) throw new Error('No canvas available for the conversion')

  ctx.scale(scale, scale)
  ctx.drawImage(image, 0, 0, width, height)

  // Only the payload, without the "data:image/png;base64," prefix.
  return area.toDataURL('image/png').split(',')[1] ?? ''
}
