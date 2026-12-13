// Text counting by counting_mode, and hashtag and mention counts.

const encoder = new TextEncoder()

/**
 * Length of `text` in the unit of `mode`:
 * "chars" Unicode characters (code points), "utf16" UTF-16 code units,
 * "bytes" UTF-8 bytes. Any other value counts like "chars", the default.
 */
export function countText (text, mode) {
  if (mode === 'utf16') return text.length
  if (mode === 'bytes') return encoder.encode(text).length
  return [...text].length
}

export function unitName (mode) {
  if (mode === 'utf16') return 'UTF-16 units'
  if (mode === 'bytes') return 'bytes'
  return 'characters'
}

// A hashtag is # then letters, digits or underscores, not glued to a word or a URL.
const HASHTAG = /(^|[^\p{L}\p{N}_&/#])#[\p{L}\p{N}_]+/gu
// A mention is @ then a handle, not glued to a word (so an e-mail address is not one).
const MENTION = /(^|[^\p{L}\p{N}_.@])@[\p{L}\p{N}_][\p{L}\p{N}_.]*/gu

export function hashtags (text) {
  return [...text.matchAll(HASHTAG)].map((m) => m[0].slice(m[1].length))
}

export function mentions (text) {
  return [...text.matchAll(MENTION)].map((m) => m[0].slice(m[1].length).replace(/\.+$/, ''))
}
