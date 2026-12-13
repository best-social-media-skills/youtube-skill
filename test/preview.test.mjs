import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, basename } from 'node:path'
import {
  tempDir, writeConstraints, writePost, writeFile, run, previewScript,
  fixtureConstraintsFile, png, jpeg, noFfprobe
} from './helpers.mjs'

const C = fixtureConstraintsFile

function preview (postFile, extra = [], opts) {
  const r = run(previewScript, [postFile, '--constraints', C, ...extra], opts)
  const html = r.json?.file && existsSync(r.json.file) ? readFileSync(r.json.file, 'utf8') : ''
  return { ...r, html }
}

/** Every http(s) or protocol-relative URL in the HTML. */
function urlsIn (html) {
  return [...html.matchAll(/(?<![\w/:])(?:https?:)?\/\/[^\s"'<>)]+/gi)].map((m) => m[0])
}

const REMOTE = 'https://cdn.example.com/media/photo-1.jpg'

describe('preview.mjs', () => {
  test('writes one HTML file beside the post and prints its absolute path', () => {
    const dir = tempDir()
    const post = writePost(dir, { text: 'Hello', media: [{ source_type: 'url', source: REMOTE }] })
    const r = preview(post)
    assert.equal(r.code, 0, r.stdout + r.stderr)
    assert.equal(r.json.ok, true)
    assert.ok(isAbsolute(r.json.file))
    assert.equal(dirname(r.json.file), dir)
    assert.match(r.html, /^<!DOCTYPE html>/i)
  })

  test('--out chooses the file', () => {
    const dir = tempDir()
    const out = join(tempDir(), 'my preview.html')
    const r = preview(writePost(dir, { text: 'Hello' }), ['--out', out])
    assert.equal(r.json.file, out)
    assert.ok(existsSync(out))
  })

  test('a post with an error issue still gets its preview, with exit 1', () => {
    const dir = tempDir()
    const r = preview(writePost(dir, { text: 'a'.repeat(60) }))
    assert.equal(r.code, 1)
    assert.equal(r.json.ok, false)
    assert.ok(existsSync(r.json.file))
    assert.match(r.html, /text_too_long/)
  })

  test('a missing post file exits 2 with one JSON document', () => {
    const r = preview(join(tempDir(), 'missing.json'))
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('references no host other than the post\'s own remote media', () => {
    const dir = tempDir()
    writeFile(dir, 'local.png', png(100, 100))
    const post = writePost(dir, {
      text: 'Visit https://example.org/page and #tag',
      media: [{ source_type: 'url', source: REMOTE }, { source_type: 'url', source: 'local.png' }]
    })
    const r = preview(post)
    assert.doesNotMatch(r.html, /<script\b[^>]*\bsrc=/i)
    assert.doesNotMatch(r.html, /<link\b/i)
    assert.doesNotMatch(r.html, /@import|@font-face/i)
    const allowed = new Set([REMOTE])
    // The post text is shown as text, never as a link or a resource.
    const resources = [...r.html.matchAll(/\b(?:src|href|poster)="([^"]*)"/gi)].map((m) => m[1])
    for (const url of resources) {
      assert.ok(allowed.has(url) || url.startsWith('file:') || url.startsWith('data:') || url.startsWith('#'), `unexpected resource ${url}`)
    }
    // Outside the shown caption, every URL belongs to the post's remote media.
    const origin = new URL(REMOTE).origin
    for (const url of urlsIn(r.html.replace(/<p class="caption"[\s\S]*?<\/p>/g, ''))) {
      assert.ok(url.startsWith(origin), `unexpected URL ${url}`)
    }
  })

  test('shows the text, escaped, with the fold at local.caption_fold_chars', () => {
    const dir = tempDir()
    // caption_fold_chars is 20 in the fixture.
    const text = '<b>Fold</b> after 20 then the rest'
    const r = preview(writePost(dir, { text }))
    assert.doesNotMatch(r.html, /<b>Fold<\/b>/)
    const above = r.html.match(/<span class="above">([\s\S]*?)<\/span>/)[1]
    const below = r.html.match(/<span class="below">([\s\S]*?)<\/span>/)[1]
    const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    assert.equal(unescape(above), [...text].slice(0, 20).join(''))
    assert.equal(unescape(below), [...text].slice(20).join(''))
    assert.match(r.html, /data-fold/)
  })

  test('a short text has no fold marker', () => {
    const r = preview(writePost(tempDir(), { text: 'Short' }))
    assert.doesNotMatch(r.html, /data-fold/)
    assert.match(r.html, /Short/)
  })

  test('shows character, hashtag and mention counts against their limits', () => {
    const r = preview(writePost(tempDir(), { text: 'Hi @ann and @bob #one #two #three' }))
    assert.match(r.html, /data-count="length"[^>]*>\s*33 \/ 50/)
    assert.match(r.html, /data-count="hashtags"[^>]*>\s*3 \/ 2/)
    assert.match(r.html, /data-count="mentions"[^>]*>\s*2 \/ 2/)
  })

  test('a limit of 0 shows as no limit', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.text.max_hashtags = 0 })
    const r = run(previewScript, [writePost(dir, { text: '#a #b' }), '--constraints', c])
    const html = readFileSync(r.json.file, 'utf8')
    assert.match(html, /data-count="hashtags"[^>]*>\s*2 \/ no limit/)
  })

  test('shows each media item in a crop frame of local.crop_aspect_ratio', () => {
    const dir = tempDir()
    writeFile(dir, 'a.jpg', jpeg(1080, 1350))
    const r = preview(writePost(dir, {
      text: 'Three items',
      media: [
        { source_type: 'url', source: REMOTE },
        { source_type: 'url', source: 'a.jpg' },
        { source_type: 'media_id', source: 'f47ac10b', type: 'video' }
      ]
    }), [], { env: noFfprobe() })
    const frames = [...r.html.matchAll(/<figure class="frame"[^>]*data-media-index="(\d+)"[^>]*>/g)]
    assert.deepEqual(frames.map((f) => f[1]), ['0', '1', '2'])
    assert.match(r.html, /aspect-ratio:\s*0\.8/)
    assert.match(r.html, new RegExp(`<img[^>]+src="${REMOTE.replace(/\./g, '\\.')}"`))
    assert.match(r.html, /src="file:\/\/[^"]*a\.jpg"/)
    assert.match(r.html, /1080 x 1350/)
  })

  test('shows the validate issues', () => {
    const r = preview(writePost(tempDir(), { text: 'Sale #a #b #c @x @y @z' }))
    for (const code of ['too_many_hashtags', 'too_many_mentions']) assert.match(r.html, new RegExp(code))
  })

  test('shows each target text override', () => {
    const r = preview(writePost(tempDir(), { text: 'Main text', targets: [{ account_id: 'acc_1', text: 'Target text' }] }))
    assert.match(r.html, /Main text/)
    assert.match(r.html, /Target text/)
    assert.match(r.html, /targets\[0\]\.text/)
  })

  test('the same file from another working directory, with CRLF input', () => {
    const dir = tempDir()
    const json = JSON.stringify({ text: 'Same everywhere #a', media: [{ source_type: 'url', source: REMOTE }] }, null, 2)
    const lf = preview(writePost(dir, json, 'lf.json'))
    const crlf = preview(writePost(dir, json.replace(/\n/g, '\r\n'), 'crlf.json'), [], { cwd: tempDir() })
    assert.equal(crlf.html, lf.html)
    assert.equal(basename(lf.json.file), 'lf.preview.html')
  })
})
