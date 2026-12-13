// What can be known offline about one media item: where it is, its type,
// size, image dimensions, PDF pages, and video duration when ffprobe exists.
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { delimiter, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BY_EXTENSION = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
}

const HEADER_BYTES = 512 * 1024
const PDF_READ_LIMIT = 100 * 1024 * 1024

/**
 * Describes a media item of the post file. `postDir` anchors relative paths.
 * Returns { sourceType, source, remote, local, path, exists, mime, kind,
 * size, width, height, pages, duration, fps, probed }.
 */
export function describeMedia (item, postDir) {
  const d = {
    sourceType: item?.source_type,
    source: typeof item?.source === 'string' ? item.source : '',
    remote: false,
    local: false,
    path: null,
    exists: null,
    mime: null,
    kind: null,
    size: null,
    width: null,
    height: null,
    pages: null,
    duration: null,
    fps: null,
    probed: false
  }
  if (d.sourceType === 'url' || d.sourceType === undefined) {
    if (/^https?:\/\//i.test(d.source)) {
      d.remote = true
      d.mime = mimeFromName(urlPath(d.source))
    } else if (d.source) {
      d.local = true
      d.path = localPath(d.source, postDir)
      d.mime = mimeFromName(d.path)
      readLocal(d)
    }
  }
  d.kind = kindOf(d.mime) ?? kindFromType(item?.type)
  return d
}

function urlPath (url) {
  try { return decodeURIComponent(new URL(url).pathname) } catch { return url }
}

function localPath (source, postDir) {
  if (/^file:/i.test(source)) {
    try { return fileURLToPath(source) } catch { return source }
  }
  return resolve(postDir, source)
}

function mimeFromName (name) {
  return BY_EXTENSION[extname(name).toLowerCase()] ?? null
}

function kindOf (mime) {
  if (!mime) return null
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('application/')) return 'document'
  return null
}

function kindFromType (type) {
  if (type === 'image' || type === 'video') return type
  if (type === 'file') return 'document'
  return null
}

function readLocal (d) {
  let stat
  try { stat = statSync(d.path) } catch { d.exists = false; return }
  if (!stat.isFile()) { d.exists = false; return }
  d.exists = true
  d.size = stat.size
  const head = readHead(d.path, HEADER_BYTES)
  const sniffed = sniff(head)
  if (sniffed) d.mime = sniffed
  const dims = dimensions(head, d.mime)
  if (dims) { d.width = dims.width; d.height = dims.height }
  if (d.mime === 'application/pdf' && d.size <= PDF_READ_LIMIT) d.pages = pdfPages(readFileSync(d.path))
}

function readHead (file, bytes) {
  const fd = openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    const n = readSync(fd, buf, 0, bytes, 0)
    return buf.subarray(0, n)
  } finally {
    closeSync(fd)
  }
}

function sniff (b) {
  const ascii = (start, end) => b.toString('latin1', start, end)
  if (b.length >= 8 && b.readUInt32BE(0) === 0x89504e47) return 'image/png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (ascii(0, 5) === '%PDF-') return 'application/pdf'
  if (ascii(4, 8) === 'ftyp') return ascii(8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4'
  return null
}

/** Width and height from a PNG, JPEG, GIF or WebP header, or null. */
export function dimensions (b, mime) {
  try {
    if (mime === 'image/png' && b.length >= 24) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
    if (mime === 'image/gif' && b.length >= 10) return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) }
    if (mime === 'image/webp') return webpDimensions(b)
    if (mime === 'image/jpeg') return jpegDimensions(b)
  } catch {}
  return null
}

function webpDimensions (b) {
  const form = b.toString('latin1', 12, 16)
  if (form === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  if (form === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (form === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  return null
}

// shortcut: ignores the EXIF orientation, so a photo stored rotated reports its stored size.
function jpegDimensions (b) {
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) { i++; continue }
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (isSof) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { i += 2; continue }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

function pdfPages (buf) {
  return buf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0
}

/** Full path of an executable on PATH, or null. */
export function findOnPath (name) {
  const path = process.env.PATH ?? process.env.Path ?? ''
  const exts = process.platform === 'win32'
    ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';').filter(Boolean)
    : ['']
  for (const dir of path.split(delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const file = join(dir, name + ext)
      if (existsSync(file)) return file
    }
  }
  return null
}

/** Adds duration (seconds) and fps to a local video, read by ffprobe. Returns false without ffprobe. */
export function probeVideo (d, ffprobe = findOnPath('ffprobe')) {
  if (!ffprobe) return false
  const args = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', d.path]
  // A .cmd or .bat file runs only through the shell on Windows; quote every argument.
  const r = /\.(cmd|bat)$/i.test(ffprobe)
    ? spawnSync([ffprobe, ...args].map((a) => `"${a}"`).join(' '), { shell: true, encoding: 'utf8' })
    : spawnSync(ffprobe, args, { encoding: 'utf8' })
  if (r.status !== 0) return true
  let out
  try { out = JSON.parse(r.stdout) } catch { return true }
  const video = (out.streams ?? []).find((s) => s.codec_type === 'video')
  const duration = parseFloat(out.format?.duration ?? video?.duration)
  if (Number.isFinite(duration)) d.duration = Math.round(duration * 1000) / 1000
  const fps = rate(video?.avg_frame_rate) ?? rate(video?.r_frame_rate)
  if (fps) d.fps = Math.round(fps * 100) / 100
  d.probed = true
  return true
}

function rate (value) {
  const [num, den] = String(value ?? '').split('/').map(Number)
  if (!Number.isFinite(num) || !num) return null
  return den ? num / den : num
}
