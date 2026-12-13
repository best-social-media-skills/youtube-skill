import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  tempDir, writeConstraints, writePost, writeFile, validate, run, validateScript,
  fixtureConstraintsFile, codes, issue, png, jpeg, gif, webp, pdf, mp4, fakeFfprobe, noFfprobe
} from './helpers.mjs'

const C = fixtureConstraintsFile

/** Asserts one error issue with this code, field, limit and actual, and exit 1. */
function assertBreaks (result, code, { field, limit, actual }) {
  assert.equal(result.code, 1, result.stdout + result.stderr)
  assert.equal(result.json.ok, false)
  const found = issue(result, code)
  assert.ok(found, `expected ${code} in ${result.stdout}`)
  assert.equal(found.severity, 'error')
  assert.equal(typeof found.message, 'string')
  if (field !== undefined) assert.equal(found.field, field)
  assert.equal(found.limit, limit)
  assert.equal(found.actual, actual)
}

function remote (name, type) {
  const item = { source_type: 'url', source: `https://example.com/media/${name}` }
  if (type) item.type = type
  return item
}

describe('output and exit codes', () => {
  test('a valid post exits 0 with ok true and the platform', () => {
    const dir = tempDir()
    const r = validate(writePost(dir, { text: 'Hello there', media: [remote('a.jpg')] }), C)
    assert.equal(r.code, 0, r.stdout + r.stderr)
    assert.deepEqual(r.json, { ok: true, platform: 'samplegram', issues: [] })
  })

  test('a missing post file exits 2 with one JSON document on stdout', () => {
    const r = validate(join(tempDir(), 'nope.json'), C)
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
    assert.match(r.stderr, /nope\.json/)
  })

  test('a malformed post file exits 2', () => {
    const r = validate(writePost(tempDir(), '{ "text": '), C)
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('a post that is not a JSON object exits 2', () => {
    const r = validate(writePost(tempDir(), '[1, 2]'), C)
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('no post argument exits 2', () => {
    const r = run(validateScript, [])
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('an unknown option exits 2', () => {
    const r = run(validateScript, [writePost(tempDir(), { text: 'hi' }), '--nope'])
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('an unreadable constraints file exits 2', () => {
    const r = validate(writePost(tempDir(), { text: 'hi' }), join(tempDir(), 'missing.json'))
    assert.equal(r.code, 2)
    assert.equal(r.json.ok, false)
  })

  test('stdout is exactly one JSON document', () => {
    const dir = tempDir()
    const r = validate(writePost(dir, { text: 'x'.repeat(60) }), C)
    assert.equal(r.stdout.trim(), JSON.stringify(JSON.parse(r.stdout), null, 2))
  })

  test('unknown fields of the post file are left alone', () => {
    const dir = tempDir()
    const post = { text: 'Hello', custom_field: { a: [1, 2] }, targets: [{ account_id: 'acc_1', extra: true }] }
    const file = writePost(dir, post)
    const before = readFileSync(file)
    const r = validate(file, C)
    assert.equal(r.code, 0, r.stdout)
    assert.deepEqual(readFileSync(file), before)
  })
})

describe('text limits', () => {
  test('max_length: text longer than the limit', () => {
    const r = validate(writePost(tempDir(), { text: 'a'.repeat(51) }), C)
    assertBreaks(r, 'text_too_long', { field: 'text', limit: 50, actual: 51 })
  })

  test('a target text override is checked on its own field', () => {
    const r = validate(writePost(tempDir(), { text: 'ok', targets: [{ account_id: 'acc_1', text: 'b'.repeat(55) }] }), C)
    assertBreaks(r, 'text_too_long', { field: 'targets[0].text', limit: 50, actual: 55 })
  })

  test('text within 10% of the limit is a warning, not an error', () => {
    const r = validate(writePost(tempDir(), { text: 'a'.repeat(46) }), C)
    assert.equal(r.code, 0)
    assert.equal(r.json.ok, true)
    const w = issue(r, 'text_near_limit')
    assert.equal(w.severity, 'warning')
    assert.equal(w.limit, 50)
    assert.equal(w.actual, 46)
  })

  test('max_hashtags: more hashtags than allowed', () => {
    const r = validate(writePost(tempDir(), { text: 'Sale #one #two #three' }), C)
    assertBreaks(r, 'too_many_hashtags', { field: 'text', limit: 2, actual: 3 })
  })

  test('a # inside a word or a URL fragment is not a hashtag', () => {
    const r = validate(writePost(tempDir(), { text: 'C# and x.com/a#b #one' }), C)
    assert.equal(r.code, 0, r.stdout)
  })

  test('max_mentions: more mentions than allowed', () => {
    const r = validate(writePost(tempDir(), { text: 'Hi @ann @bob @cy' }), C)
    assertBreaks(r, 'too_many_mentions', { field: 'text', limit: 2, actual: 3 })
  })

  test('an e-mail address is not a mention', () => {
    const r = validate(writePost(tempDir(), { text: 'Write to a@b.co and c@d.co or e@f.co' }), C)
    assert.equal(r.code, 0, r.stdout)
  })

  test('photo_max_length: a photo-only post has the stricter cap', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.text.photo_max_length = 10 })
    const r = validate(writePost(dir, { text: 'a'.repeat(15), media: [remote('a.jpg')] }), c)
    assertBreaks(r, 'text_too_long', { field: 'text', limit: 10, actual: 15 })
  })

  test('photo_max_length does not apply to a video post', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.text.photo_max_length = 10 })
    const r = validate(writePost(dir, { text: 'a'.repeat(15), media: [remote('a.mp4')] }), c)
    assert.equal(r.code, 0, r.stdout)
  })

  test('a post without text and a target without text is an error', () => {
    const r = validate(writePost(tempDir(), { targets: [{ account_id: 'acc_1' }] }), C)
    assert.equal(r.code, 1)
    assert.ok(codes(r).includes('text_required'))
  })

  test('a post without text is fine when every target has its own', () => {
    const r = validate(writePost(tempDir(), { targets: [{ account_id: 'acc_1', text: 'Own text' }] }), C)
    assert.equal(r.code, 0, r.stdout)
  })
})

describe('counting_mode', () => {
  // "😀" is 1 Unicode character, 2 UTF-16 code units and 4 UTF-8 bytes.
  // "é" (U+00E9) is 1 character, 1 UTF-16 unit and 2 bytes.
  const text = '😀😀é'
  const cases = [
    ['chars', 3],
    ['utf16', 5],
    ['bytes', 10]
  ]
  for (const [mode, expected] of cases) {
    test(`${mode} counts "${text}" as ${expected}`, () => {
      const dir = tempDir()
      const c = writeConstraints(dir, (d) => {
        d.constraints.text.counting_mode = mode
        d.constraints.text.max_length = 2
      })
      const r = validate(writePost(dir, { text }), c)
      assertBreaks(r, 'text_too_long', { field: 'text', limit: 2, actual: expected })
    })
  }

  test('a missing counting_mode counts like chars', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => {
      delete d.constraints.text.counting_mode
      d.constraints.text.max_length = 2
    })
    const r = validate(writePost(dir, { text }), c)
    assertBreaks(r, 'text_too_long', { field: 'text', limit: 2, actual: 3 })
  })
})

describe('media type and size', () => {
  test('supported_image_types: an image type outside the list', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [remote('a.bmp')] }), C)
    assertBreaks(r, 'media_type_unsupported', { field: 'media[0]', limit: 0, actual: 1 })
  })

  test('supported_video_types: a video type outside the list', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [remote('a.mov')] }), C)
    assertBreaks(r, 'media_type_unsupported', { field: 'media[0]', limit: 0, actual: 1 })
  })

  test('supported_document_types: a document type outside the list', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [remote('a.docx')] }), C)
    assertBreaks(r, 'media_type_unsupported', { field: 'media[0]', limit: 0, actual: 1 })
  })

  test('the type of a local image comes from its header, not its name', () => {
    const dir = tempDir()
    writeFile(dir, 'photo.bmp', png(100, 100))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'photo.bmp' }] }), C)
    assert.equal(r.code, 0, r.stdout)
  })

  test('max_image_size_bytes: a local image over the size', () => {
    const dir = tempDir()
    writeFile(dir, 'big.png', png(100, 100, 2001))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'big.png' }] }), C)
    assertBreaks(r, 'image_too_large', { field: 'media[0]', limit: 2000, actual: 2001 })
  })

  test('max_video_size_bytes: a local video over the size', () => {
    const dir = tempDir()
    writeFile(dir, 'clip.mp4', mp4(5001))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'clip.mp4' }] }), C, { env: noFfprobe() })
    assertBreaks(r, 'video_too_large', { field: 'media[0]', limit: 5000, actual: 5001 })
  })

  test('max_document_size_bytes: a local document over the size', () => {
    const dir = tempDir()
    writeFile(dir, 'deck.pdf', pdf(1, 3001))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'deck.pdf' }] }), C)
    assertBreaks(r, 'document_too_large', { field: 'media[0]', limit: 3000, actual: 3001 })
  })

  test('max_document_pages: a local PDF with more pages', () => {
    const dir = tempDir()
    writeFile(dir, 'deck.pdf', pdf(3))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'deck.pdf' }] }), C)
    assertBreaks(r, 'document_too_many_pages', { field: 'media[0]', limit: 2, actual: 3 })
  })

  test('images are refused when the platform lists no image type', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.media.supported_image_types = [] })
    const r = validate(writePost(dir, { text: 'hi', media: [remote('a.jpg')] }), c)
    assertBreaks(r, 'media_type_unsupported', { field: 'media[0]', limit: 0, actual: 1 })
  })

  test('the type field decides for a media_id item', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.media.supported_video_types = [] })
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'media_id', source: 'f47ac10b', type: 'video' }] }), c)
    assertBreaks(r, 'media_type_unsupported', { field: 'media[0]', limit: 0, actual: 1 })
  })

  test('a target media override is checked on its own field', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', targets: [{ account_id: 'acc_1', media: [remote('a.bmp')] }] }), C)
    assertBreaks(r, 'media_type_unsupported', { field: 'targets[0].media[0]', limit: 0, actual: 1 })
  })
})

describe('local media', () => {
  test('a local path gives a warning to upload it before publishing', () => {
    const dir = tempDir()
    writeFile(dir, 'a.png', png(100, 100))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'a.png' }] }), C)
    assert.equal(r.code, 0, r.stdout)
    const w = issue(r, 'media_local_file')
    assert.equal(w.severity, 'warning')
    assert.equal(w.field, 'media[0]')
    assert.match(w.message, /upload/i)
  })

  test('a file:// URL is a local file too', () => {
    const dir = tempDir()
    const file = writeFile(dir, 'a.png', png(100, 100))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: pathToFileURL(file).href }] }), C)
    assert.equal(r.code, 0, r.stdout)
    assert.ok(codes(r).includes('media_local_file'))
  })

  test('a missing local file is an error', () => {
    const dir = tempDir()
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'gone.png' }] }), C)
    assert.equal(r.code, 1)
    assert.equal(issue(r, 'media_not_found').field, 'media[0]')
  })

  test('a remote URL gives no local-file warning', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [remote('a.png')] }), C)
    assert.equal(r.code, 0)
    assert.deepEqual(codes(r), [])
  })
})

describe('image dimensions', () => {
  const formats = [
    ['PNG', 'a.png', png],
    ['JPEG', 'a.jpg', jpeg],
    ['GIF', 'a.gif', gif],
    ['WebP VP8X', 'a.webp', (w, h) => webp(w, h, 100, 'VP8X')],
    ['WebP VP8L', 'b.webp', (w, h) => webp(w, h, 100, 'VP8L')],
    ['WebP VP8', 'c.webp', (w, h) => webp(w, h, 100, 'VP8 ')]
  ]
  for (const [name, file, make] of formats) {
    test(`${name}: width and height come from the header`, () => {
      const dir = tempDir()
      writeFile(dir, file, make(300, 600))
      const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: file }] }), C)
      // 300 x 600 is a ratio of 0.5, under local.min_aspect_ratio 0.8.
      assertBreaks(r, 'image_aspect_ratio', { field: 'media[0]', limit: 0.8, actual: 0.5 })
    })
  }

  test('an image wider than local.max_aspect_ratio', () => {
    const dir = tempDir()
    writeFile(dir, 'wide.png', png(2000, 1000))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'wide.png' }] }), C)
    assertBreaks(r, 'image_aspect_ratio', { field: 'media[0]', limit: 1.91, actual: 2 })
  })

  test('an image inside the ratios passes', () => {
    const dir = tempDir()
    writeFile(dir, 'ok.jpg', jpeg(1080, 1350))
    const r = validate(writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'ok.jpg' }] }), C)
    assert.equal(r.code, 0, r.stdout)
  })
})

describe('video duration with ffprobe', () => {
  function videoPost () {
    const dir = tempDir()
    writeFile(dir, 'clip.mp4', mp4())
    return writePost(dir, { text: 'hi', media: [{ source_type: 'url', source: 'clip.mp4' }] })
  }
  const probe = (duration, fps = '30/1') => fakeFfprobe({
    streams: [{ codec_type: 'video', avg_frame_rate: fps, r_frame_rate: fps }],
    format: { duration: String(duration) }
  })

  test('min_video_duration_sec: a video too short', () => {
    const r = validate(videoPost(), C, { env: probe(2.5) })
    assertBreaks(r, 'video_too_short', { field: 'media[0]', limit: 3, actual: 2.5 })
  })

  test('max_video_duration_sec: a video too long', () => {
    const r = validate(videoPost(), C, { env: probe(61) })
    assertBreaks(r, 'video_too_long', { field: 'media[0]', limit: 60, actual: 61 })
  })

  test('max_video_fps: a video with too many frames a second', () => {
    const r = validate(videoPost(), C, { env: probe(10, '60/1') })
    assertBreaks(r, 'video_fps_too_high', { field: 'media[0]', limit: 30, actual: 60 })
  })

  test('a video inside the limits passes', () => {
    const r = validate(videoPost(), C, { env: probe(10) })
    assert.equal(r.code, 0, r.stdout)
  })

  test('without ffprobe the duration is not checked and a warning says so', () => {
    const r = validate(videoPost(), C, { env: noFfprobe() })
    assert.equal(r.code, 0, r.stdout)
    assert.equal(issue(r, 'video_duration_unchecked').severity, 'warning')
  })
})

describe('carousel', () => {
  const images = (n) => Array.from({ length: n }, (_, i) => remote(`p${i}.jpg`))

  test('supported: false refuses several media items', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.carousel.supported = false })
    const r = validate(writePost(dir, { text: 'hi', media: images(2) }), c)
    assertBreaks(r, 'carousel_not_supported', { field: 'media', limit: 1, actual: 2 })
  })

  test('max_items: too many items', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: images(5) }), C)
    assertBreaks(r, 'carousel_too_many_items', { field: 'media', limit: 4, actual: 5 })
  })

  test('min_items: too few items', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.carousel.min_items = 3 })
    const r = validate(writePost(dir, { text: 'hi', media: images(2) }), c)
    assertBreaks(r, 'carousel_too_few_items', { field: 'media', limit: 3, actual: 2 })
  })

  test('allow_video: false refuses a video in a carousel', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.carousel.allow_video = false })
    const r = validate(writePost(dir, { text: 'hi', media: [remote('a.jpg'), remote('b.mp4')] }), c)
    assertBreaks(r, 'carousel_video_not_allowed', { field: 'media[1]', limit: 0, actual: 1 })
  })

  test('images_only: refuses anything but images', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.carousel.images_only = true })
    const r = validate(writePost(dir, { text: 'hi', media: [remote('a.jpg'), remote('b.pdf')] }), c)
    assertBreaks(r, 'carousel_images_only', { field: 'media[1]', limit: 0, actual: 1 })
  })

  test('photos_only: refuses a GIF', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.carousel.photos_only = true })
    const r = validate(writePost(dir, { text: 'hi', media: [remote('a.jpg'), remote('b.gif')] }), c)
    assertBreaks(r, 'carousel_photos_only', { field: 'media[1]', limit: 0, actual: 1 })
  })

  test('a carousel within every rule passes', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [remote('a.jpg'), remote('b.mp4')] }), C)
    assert.equal(r.code, 0, r.stdout)
  })
})

describe('platform_attachment_id and mixed media', () => {
  const att = { source_type: 'platform_attachment_id', source: '178414', type: 'image' }

  test('supports_mixed_media: false refuses an attachment id next to other media', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [att, remote('a.jpg')] }), C)
    assertBreaks(r, 'mixed_media', { field: 'media', limit: 1, actual: 2 })
  })

  test('an attachment id alone passes', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', media: [att] }), C)
    assert.equal(r.code, 0, r.stdout)
  })

  test('supports_platform_attachment_id: false refuses an attachment id', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.supports_platform_attachment_id = false })
    const r = validate(writePost(dir, { text: 'hi', media: [att] }), c)
    assertBreaks(r, 'platform_attachment_id_not_supported', { field: 'media[0]', limit: 0, actual: 1 })
  })
})

describe('scheduling', () => {
  test('a scheduled_at in the past is an error', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', scheduled_at: '2020-01-01T09:00:00Z' }), C)
    assert.equal(r.code, 1)
    assert.equal(issue(r, 'scheduled_at_past').field, 'scheduled_at')
  })

  test('a scheduled_at that is not RFC 3339 is an error', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', scheduled_at: 'next tuesday' }), C)
    assert.equal(r.code, 1)
    assert.ok(codes(r).includes('scheduled_at_invalid'))
  })

  test('a future scheduled_at passes', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', scheduled_at: '2099-01-01T09:00:00+02:00' }), C)
    assert.equal(r.code, 0, r.stdout)
  })

  test('a target scheduled_at is checked on its own field', () => {
    const r = validate(writePost(tempDir(), { text: 'hi', targets: [{ account_id: 'a', scheduled_at: '2020-01-01T00:00:00Z' }] }), C)
    assert.equal(issue(r, 'scheduled_at_past').field, 'targets[0].scheduled_at')
  })

  test('scheduling not supported refuses scheduled_at', () => {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => { d.constraints.scheduling = { supported: false } })
    const r = validate(writePost(dir, { text: 'hi', scheduled_at: '2099-01-01T09:00:00Z' }), c)
    assert.equal(r.code, 1)
    assert.ok(codes(r).includes('scheduling_not_supported'))
  })

  test('queue_id with scheduled_at or publish_now is an error', () => {
    for (const extra of [{ scheduled_at: '2099-01-01T09:00:00Z' }, { publish_now: true }]) {
      const r = validate(writePost(tempDir(), { text: 'hi', queue_id: 'default', ...extra }), C)
      assert.equal(r.code, 1)
      assert.ok(codes(r).includes('queue_conflict'), r.stdout)
    }
  })
})

describe('robustness', () => {
  function sample (dir) {
    writeFile(dir, 'wide.png', png(2000, 1000))
    return { text: 'a'.repeat(51) + ' #x', media: [{ source_type: 'url', source: 'wide.png' }] }
  }

  test('the same result from another working directory', () => {
    const dir = tempDir()
    const file = writePost(dir, sample(dir))
    const here = validate(file, C)
    const there = validate(file, C, { cwd: tempDir() })
    assert.equal(there.stdout, here.stdout)
    assert.equal(there.code, 1)
  })

  test('a relative post path resolves against the working directory, media against the post', () => {
    const dir = tempDir()
    const file = writePost(dir, sample(dir))
    const abs = validate(file, C)
    const rel = validate(basename(file), C, { cwd: dir })
    assert.equal(rel.stdout, abs.stdout)
  })

  test('CRLF line endings give the same result', () => {
    const dir = tempDir()
    const json = JSON.stringify(sample(dir), null, 2)
    const lf = validate(writePost(dir, json, 'lf.json'), C)
    const crlf = validate(writePost(dir, json.replace(/\n/g, '\r\n'), 'crlf.json'), C)
    assert.equal(crlf.stdout, lf.stdout)
  })

  test('a CRLF constraints file and a byte order mark are read', () => {
    const dir = tempDir()
    const c = join(dir, 'c.json')
    writeFile(dir, 'c.json', Buffer.from('﻿' + readFileSync(C, 'utf8').replace(/\n/g, '\r\n')))
    const r = validate(writePost(dir, '﻿{"text": "hi"}'), c)
    assert.equal(r.code, 0, r.stdout + r.stderr)
  })
})
