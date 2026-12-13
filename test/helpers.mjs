// Shared helpers for the base tests: run a script, write posts, build media files.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, mkdirSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

export const productDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const skillsDir = join(productDir, 'skills')
// The product holds one skill folder; its name differs per platform, so find it.
export const skillDir = join(skillsDir, readdirSync(skillsDir)[0])
export const validateScript = join(skillDir, 'scripts', 'validate.mjs')
export const previewScript = join(skillDir, 'scripts', 'preview.mjs')
export const productConstraints = join(skillDir, 'references', 'constraints.json')
export const fixtureConstraintsFile = join(productDir, 'test', 'fixtures', 'constraints.json')

export function fixtureConstraints () {
  return JSON.parse(readFileSync(fixtureConstraintsFile, 'utf8'))
}

/** A fresh temporary folder whose name holds a space. */
export function tempDir () {
  const dir = mkdtempSync(join(tmpdir(), 'skill test '))
  return dir
}

/** Writes constraints changed by `change(doc)` into `dir` and returns the path. */
export function writeConstraints (dir, change = () => {}) {
  const doc = fixtureConstraints()
  change(doc)
  const file = join(dir, 'constraints.json')
  writeFileSync(file, JSON.stringify(doc, null, 2))
  return file
}

export function writePost (dir, post, name = 'post.json') {
  const file = join(dir, name)
  writeFileSync(file, typeof post === 'string' ? post : JSON.stringify(post, null, 2))
  return file
}

/**
 * Runs a script with node and returns { code, stdout, stderr, json }.
 * `json` is stdout parsed, or undefined when stdout is not JSON.
 */
export function run (script, args, { cwd = productDir, env = process.env } = {}) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' })
  let json
  try { json = JSON.parse(r.stdout) } catch {}
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json }
}

export function validate (postFile, constraintsFile, opts) {
  const args = [postFile]
  if (constraintsFile) args.push('--constraints', constraintsFile)
  return run(validateScript, args, opts)
}

export function codes (result) {
  return (result.json?.issues ?? []).map((i) => i.code)
}

export function issue (result, code) {
  return (result.json?.issues ?? []).find((i) => i.code === code)
}

function pad (buf, size) {
  return size > buf.length ? Buffer.concat([buf, Buffer.alloc(size - buf.length)]) : buf
}

/** Minimal file headers carrying width and height, padded to `size` bytes. */
export function png (width, height, size = 100) {
  const b = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return pad(b, size)
}

export function jpeg (width, height, size = 100) {
  // SOI, an APP0 segment to skip, then SOF0 with the dimensions.
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0])
  const sof = Buffer.alloc(19)
  sof.writeUInt16BE(0xffc0, 0)
  sof.writeUInt16BE(17, 2)
  sof[4] = 8
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  return pad(Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof]), size)
}

export function gif (width, height, size = 100) {
  const b = Buffer.alloc(10)
  b.write('GIF89a', 0, 'latin1')
  b.writeUInt16LE(width, 6)
  b.writeUInt16LE(height, 8)
  return pad(b, size)
}

/** WebP in one of its three forms: 'VP8 ', 'VP8L' or 'VP8X'. */
export function webp (width, height, size = 100, form = 'VP8X') {
  const b = Buffer.alloc(30)
  b.write('RIFF', 0, 'latin1')
  b.writeUInt32LE(size - 8, 4)
  b.write('WEBP', 8, 'latin1')
  b.write(form, 12, 'latin1')
  if (form === 'VP8X') {
    b.writeUIntLE(width - 1, 24, 3)
    b.writeUIntLE(height - 1, 27, 3)
  } else if (form === 'VP8L') {
    b[20] = 0x2f
    const bits = (width - 1) | ((height - 1) << 14)
    b.writeUInt32LE(bits >>> 0, 21)
  } else {
    b[23] = 0x9d; b[24] = 0x01; b[25] = 0x2a
    b.writeUInt16LE(width, 26)
    b.writeUInt16LE(height, 28)
  }
  return pad(b, size)
}

export function pdf (pages, size = 100) {
  let body = '%PDF-1.4\n1 0 obj << /Type /Pages /Count ' + pages + ' >> endobj\n'
  for (let i = 0; i < pages; i++) body += `${i + 2} 0 obj << /Type /Page /Parent 1 0 R >> endobj\n`
  return pad(Buffer.from(body, 'latin1'), size)
}

export function mp4 (size = 100) {
  const b = Buffer.alloc(16)
  b.writeUInt32BE(16, 0)
  b.write('ftypisom', 4, 'latin1')
  return pad(b, size)
}

export function writeFile (dir, name, buf) {
  const file = join(dir, name)
  writeFileSync(file, buf)
  return file
}

/**
 * A folder holding a fake `ffprobe` that prints the given JSON, and an env
 * whose PATH starts with it.
 */
export function fakeFfprobe (output) {
  const dir = join(tempDir(), 'bin')
  mkdirSync(dir)
  const json = JSON.stringify(output)
  if (process.platform === 'win32') {
    writeFileSync(join(dir, 'ffprobe.cmd'), `@echo ${json}\r\n`)
  } else {
    const file = join(dir, 'ffprobe')
    writeFileSync(file, `#!/bin/sh\necho '${json}'\n`)
    chmodSync(file, 0o755)
  }
  return envWithPath(dir + delimiter + process.env.PATH)
}

/** An env without any ffprobe on PATH. */
export function noFfprobe () {
  const dir = join(tempDir(), 'empty-bin')
  mkdirSync(dir)
  return envWithPath(dir)
}

// Windows names the variable Path: drop every spelling before setting it.
function envWithPath (value) {
  const env = { ...process.env }
  for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k]
  env.PATH = value
  return env
}
