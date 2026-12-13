// The field rules: `local.formats` and `local.fields` of a constraints file, read by validate.mjs and preview.mjs.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  tempDir, writeConstraints, writePost, writeFile, png, validate, run, previewScript, fixtureConstraintsFile, codes, issue
} from './helpers.mjs'

const photo = (n = 1) => Array.from({ length: n }, (_, i) => ({ source_type: 'url', source: `https://example.com/p${i}.jpg` }))
const video = (n = 1) => Array.from({ length: n }, (_, i) => ({ source_type: 'url', source: `https://example.com/v${i}.mp4` }))
/** platform_data under the fixture's platform, as the post-level spelling takes it. */
const shared = (data) => ({ platform_data: { samplegram: data } })

/** Validates `post` against the fixture constraints with these `local` rules added. */
function check (local, post, change = () => {}) {
  const dir = tempDir()
  const c = writeConstraints(dir, (d) => { Object.assign(d.local, local); change(d) })
  return validate(writePost(dir, post), c)
}

function refused (r, code, field, limit, actual) {
  assert.equal(r.code, 1, r.stdout + r.stderr)
  const found = issue(r, code)
  assert.ok(found, `expected ${code} in ${r.stdout}`)
  assert.equal(found.severity, 'error')
  assert.equal(found.field, field)
  assert.equal(found.limit, limit)
  assert.equal(found.actual, actual)
}

/** Exit 0 with exactly these warnings, as [code, field]. */
function accepted (r, warnings = []) {
  assert.equal(r.code, 0, r.stdout + r.stderr)
  assert.deepEqual(r.json.issues.map((i) => [i.code, i.field]), warnings)
  for (const i of r.json.issues) assert.equal(i.severity, 'warning')
}

describe('a rule on a field', () => {
  const kind = { fields: { 'platform_data.post_kind': { required: true, values: ['feed', 'loop', 'album', 'moment'] } } }

  test('a required platform_data field with four allowed values', () => {
    refused(check(kind, { text: 'hi' }), 'field_required', 'platform_data.samplegram.post_kind')
    refused(check(kind, { text: 'hi', ...shared({ post_kind: 'movie' }) }), 'field_value_not_allowed', 'platform_data.samplegram.post_kind')
    accepted(check(kind, { text: 'hi', ...shared({ post_kind: 'loop' }) }))
  })

  test('both spellings are read, and the target\'s value wins', () => {
    const at = (data) => ({ account_id: 'acc_1', platform_data: data })
    accepted(check(kind, { text: 'hi', targets: [at({ post_kind: 'loop' })] }))
    accepted(check(kind, { text: 'hi', ...shared({ post_kind: 'movie' }), targets: [at({ post_kind: 'loop' })] }))
    refused(check(kind, { text: 'hi', ...shared({ post_kind: 'loop' }), targets: [at({ post_kind: 'movie' })] }),
      'field_value_not_allowed', 'targets[0].platform_data.post_kind')
  })

  test('each target is checked, and one problem is reported once', () => {
    const r = check(kind, { text: 'hi', targets: [{ account_id: 'a' }, { account_id: 'b' }, { account_id: 'c', platform_data: { post_kind: 'feed' } }] })
    assert.deepEqual(codes(r), ['field_required'])
  })

  test('a required title of at most 100 characters, with text counted in bytes', () => {
    const rules = { fields: { title: { required: true, max_length: 100, counting_mode: 'chars' } } }
    const bytes = (d) => { d.constraints.text.counting_mode = 'bytes' }
    refused(check(rules, { text: 'hi' }, bytes), 'field_required', 'title')
    refused(check(rules, { text: 'hi', title: '  ' }, bytes), 'field_required', 'title')
    refused(check(rules, { text: 'hi', title: 'é'.repeat(101) }, bytes), 'field_too_long', 'title', 100, 101)
    accepted(check(rules, { text: 'hi', title: 'é'.repeat(100) }, bytes))
    refused(check(rules, { title: 'Title' }, bytes), 'text_required', 'text')
    refused(check(rules, { title: 'Title', text: 'é'.repeat(26) }, bytes), 'text_too_long', 'text', 50, 52)
  })

  test('without counting_mode a length is counted like the platform\'s text', () => {
    refused(check({ fields: { title: { max_length: 100 } } }, { text: 'hi', title: 'é'.repeat(51) }, (d) => { d.constraints.text.counting_mode = 'bytes' }),
      'field_too_long', 'title', 100, 102)
  })

  test('a target\'s own title is checked in its own place', () => {
    const rules = { fields: { title: { max_length: 5 } } }
    refused(check(rules, { text: 'hi', title: 'Short', targets: [{ account_id: 'a', title: 'Longer' }] }), 'field_too_long', 'targets[0].title', 5, 6)
  })

  test('a string of at most 1,000 characters', () => {
    const rules = { fields: { 'platform_data.alt': { type: 'string', max_length: 1000 } } }
    refused(check(rules, { text: 'hi', ...shared({ alt: 'a'.repeat(1001) }) }), 'field_too_long', 'platform_data.samplegram.alt', 1000, 1001)
    accepted(check(rules, { text: 'hi', ...shared({ alt: 'a'.repeat(1000) }) }))
  })

  test('an array of at most 3 items', () => {
    const rules = { fields: { 'platform_data.friends': { type: 'array', max_items: 3 } } }
    refused(check(rules, { text: 'hi', ...shared({ friends: ['a', 'b', 'c', 'd'] }) }), 'field_too_many_items', 'platform_data.samplegram.friends', 3, 4)
    accepted(check(rules, { text: 'hi', ...shared({ friends: ['a', 'b', 'c'] }) }))
  })

  const types = [
    ['string', 'yes', 1], ['boolean', false, 'false'], ['integer', 0, 1.5], ['array', ['a'], 'a'], [['string', 'array'], 'a', true]
  ]
  for (const [type, good, bad] of types) {
    test(`type ${type} takes ${JSON.stringify(good)} and refuses ${JSON.stringify(bad)}`, () => {
      const rules = { fields: { 'platform_data.x': { type } } }
      accepted(check(rules, { text: 'hi', ...shared({ x: good }) }))
      refused(check(rules, { text: 'hi', ...shared({ x: bad }) }), 'field_type', 'platform_data.samplegram.x')
    })
  }
})

describe('a field that depends on another', () => {
  test('a publish time that needs a private visibility, or none', () => {
    const rules = { fields: { visibility: { values: ['public', 'private'] }, 'platform_data.opens_at': { only: { visibility: ['private', null] } } } }
    const post = { text: 'hi', ...shared({ opens_at: '2099-01-01T09:00:00Z' }) }
    refused(check(rules, { ...post, visibility: 'public' }), 'field_not_allowed', 'platform_data.samplegram.opens_at')
    accepted(check(rules, { ...post, visibility: 'private' }))
    accepted(check(rules, post))
  })

  test('two fields that go together', () => {
    const rules = { fields: { 'platform_data.label': { only: { 'platform_data.link': '*' } }, 'platform_data.link': { only: { 'platform_data.label': '*' } } } }
    refused(check(rules, { text: 'hi', ...shared({ label: 'Book' }) }), 'field_not_allowed', 'platform_data.samplegram.label')
    refused(check(rules, { text: 'hi', ...shared({ link: 'book.example' }) }), 'field_not_allowed', 'platform_data.samplegram.link')
    accepted(check(rules, { text: 'hi', ...shared({ label: 'Book', link: 'book.example' }) }))
  })

  test('a field required only when another has a value', () => {
    const rules = { fields: { 'platform_data.sponsored': { type: 'boolean' }, 'platform_data.sponsor': { when: { 'platform_data.sponsored': true }, required: true } } }
    refused(check(rules, { text: 'hi', ...shared({ sponsored: true }) }), 'field_required', 'platform_data.samplegram.sponsor')
    accepted(check(rules, { text: 'hi', ...shared({ sponsored: false }) }))
  })
})

describe('formats', () => {
  // loop is named by a field; stills and film are told by the media, as is an album.
  const formats = {
    loop: { when: { 'platform_data.post_kind': 'loop' }, media: { kind: 'video', min: 1, max: 1 } },
    album: { when: { 'platform_data.post_kind': 'album' }, media: { kind: 'image', min: 2, max: 10 } },
    moment: { when: { 'platform_data.post_kind': 'moment' }, media: { max: 1 } },
    stills: { when: { media: { kind: 'image' } }, media: { kind: 'image', max: 35 } },
    film: { when: { media: { kind: 'video' } } }
  }
  const kind = { 'platform_data.post_kind': {} }
  const wide = (d) => { d.constraints.carousel.max_items = 40 }

  test('exactly one video', () => {
    const rules = { formats, fields: kind }
    const loop = shared({ post_kind: 'loop' })
    refused(check(rules, { text: 'hi', ...loop }), 'media_count', 'media', 1, 0)
    refused(check(rules, { text: 'hi', ...loop, media: video(2) }), 'media_count', 'media', 1, 2)
    refused(check(rules, { text: 'hi', ...loop, media: photo() }), 'media_kind', 'media[0]', 0, 1)
    accepted(check(rules, { text: 'hi', ...loop, media: video() }))
  })

  test('2 to 10 images', () => {
    const post = (n) => ({ text: 'hi', ...shared({ post_kind: 'album' }), media: photo(n) })
    refused(check({ formats, fields: kind }, post(1), wide), 'media_count', 'media', 2, 1)
    refused(check({ formats, fields: kind }, post(11), wide), 'media_count', 'media', 10, 11)
    for (const n of [2, 10]) accepted(check({ formats, fields: kind }, post(n), wide))
  })

  test('1 to 35 photos, told by the media', () => {
    refused(check({ formats }, { text: 'hi', media: photo(36) }, wide), 'media_count', 'media', 35, 36)
    for (const n of [1, 35]) accepted(check({ formats }, { text: 'hi', media: photo(n) }, wide))
  })

  test('a target\'s own media is counted in its own place', () => {
    const r = check({ formats, fields: kind }, { text: 'hi', ...shared({ post_kind: 'loop' }), media: video(), targets: [{ account_id: 'a', media: [] }] })
    refused(r, 'media_count', 'targets[0].media', 1, 0)
  })

  test('a field required only for one format', () => {
    const rules = { formats, fields: { ...kind, 'platform_data.audience': { when: { format: 'stills' }, required: true } } }
    refused(check(rules, { text: 'hi', media: photo() }), 'field_required', 'platform_data.samplegram.audience')
    assert.match(issue(check(rules, { text: 'hi', media: photo() }), 'field_required').message, /for the format stills/)
    accepted(check(rules, { text: 'hi', media: photo(), ...shared({ audience: 'all' }) }))
    accepted(check(rules, { text: 'hi', media: video() }))
  })

  test('a rule that holds for every format names none', () => {
    const r = check({ formats, fields: { title: { required: true }, text: { max_length: 5 } } }, { text: 'longer', media: photo() })
    assert.deepEqual(codes(r), ['field_required', 'text_too_long'])
    for (const i of r.json.issues) assert.doesNotMatch(i.message, /stills/)
  })

  test('a field allowed only for one format', () => {
    const rules = { formats, fields: { ...kind, 'platform_data.cover_ms': { type: 'integer', only: { format: 'loop' } } } }
    refused(check(rules, { text: 'hi', media: video(), ...shared({ cover_ms: 10 }) }), 'field_not_allowed', 'platform_data.samplegram.cover_ms')
    accepted(check(rules, { text: 'hi', media: video(), ...shared({ cover_ms: 10, post_kind: 'loop' }) }))
  })

  test('text is not required, or ignored, for one format only', () => {
    const post = { media: video(), ...shared({ post_kind: 'loop' }) }
    refused(check({ formats, fields: kind }, post), 'text_required', 'text')
    accepted(check({ formats, fields: { ...kind, text: { when: { format: 'loop' }, required: false } } }, post))

    const ignored = { formats, fields: { ...kind, text: { when: { format: 'moment' }, ignored: true } } }
    const moment = { media: photo(), ...shared({ post_kind: 'moment' }) }
    accepted(check(ignored, moment))
    accepted(check(ignored, { ...moment, text: 'a'.repeat(99) }), [['field_ignored', 'text']])
    refused(check(ignored, post), 'text_required', 'text')
    accepted(check({ formats, fields: { ...kind, text: [{ required: true }, { when: { format: 'moment' }, ignored: true }] } }, moment))
  })

  test('a text maximum of 90 for one format, counted on the target that publishes it', () => {
    const rules = { formats, fields: { ...kind, text: { when: { format: 'stills' }, max_length: 90 } } }
    const long = (d) => { d.constraints.text.max_length = 2000 }
    const text = 'a'.repeat(91)
    refused(check(rules, { text, media: photo() }, long), 'text_too_long', 'text', 90, 91)
    accepted(check(rules, { text, media: video() }, long))
    refused(check(rules, { text, media: video(), targets: [{ account_id: 'a' }, { account_id: 'b', media: photo() }] }, long), 'text_too_long', 'text', 90, 91)
    const named = { formats, fields: { ...kind, text: { when: { format: 'loop' }, max_length: 90 } } }
    refused(check(named, { text, media: video(), targets: [{ account_id: 'a', platform_data: { post_kind: 'loop' } }] }, long), 'text_too_long', 'text', 90, 91)
  })

  test('a field ignored for one format is a warning there', () => {
    const rules = { formats, fields: { ...kind, first_comment: [{ type: 'string' }, { when: { format: 'moment' }, ignored: true }] } }
    const post = { text: 'hi', first_comment: 'First!', media: photo() }
    accepted(check(rules, post))
    accepted(check(rules, { ...post, ...shared({ post_kind: 'moment' }) }), [['field_ignored', 'first_comment']])
  })

  test('a format may set its own image ratios', () => {
    const dir = tempDir()
    writeFile(dir, 'tall.png', png(1080, 1920))
    const own = { ...formats, moment: { ...formats.moment, min_aspect_ratio: 0.5 } }
    const c = writeConstraints(dir, (d) => Object.assign(d.local, { formats: own, fields: kind }))
    const post = { text: 'hi', media: [{ source_type: 'url', source: 'tall.png' }] }
    refused(validate(writePost(dir, post), c), 'image_aspect_ratio', 'media[0]', 0.8, 0.563)
    accepted(validate(writePost(dir, { ...post, ...shared({ post_kind: 'moment' }) }), c), [['media_local_file', 'media[0]']])
  })

  test('when a format cannot be told, a warning says so and no rule of a format is an error', () => {
    const rules = { formats, fields: { ...kind, text: { when: { format: 'stills' }, required: false }, title: { only: { format: 'film' } } } }
    const r = check(rules, { title: 'T', media: [{ source_type: 'media_id', source: 'f47ac10b' }] })
    accepted(r, [['format_unknown', 'media']])
    refused(check(rules, {}), 'text_required', 'text')
  })
})

describe('fields no rule takes', () => {
  const fields = { title: {}, 'platform_data.alt': {} }

  test('a top-level field the platform does not take is a warning', () => {
    accepted(check({ fields }, { text: 'hi', title: 'T', first_comment: 'c', visibility: 'public' }),
      [['field_ignored', 'visibility'], ['field_ignored', 'first_comment']])
    accepted(check({ fields }, { text: 'hi', targets: [{ account_id: 'a', first_comment: 'c' }] }), [['field_ignored', 'targets[0].first_comment']])
  })

  test('a platform_data key no rule declares is a warning, in both spellings', () => {
    accepted(check({ fields }, { text: 'hi', ...shared({ alt: 'a', colour: 'red' }), targets: [{ account_id: 'a', platform_data: { size: 2 } }] }),
      [['field_unknown', 'platform_data.samplegram.colour'], ['field_unknown', 'targets[0].platform_data.size']])
  })

  test('a flat key on the post, where a platform name belongs, is a warning; another platform\'s object is not', () => {
    accepted(check({ fields }, { text: 'hi', platform_data: { alt: 'a', othergram: { x: 1 } } }), [['field_unknown', 'platform_data.alt']])
  })

  test('without field rules nothing is said about any of them', () => {
    const dir = tempDir()
    const r = validate(writePost(dir, { text: 'hi', title: 'T', first_comment: 'c', ...shared({ colour: 'red' }) }), fixtureConstraintsFile)
    accepted(r)
  })
})

describe('a rule that cannot be read exits 2 and names it', () => {
  const broken = [
    ['an unknown rule key', { fields: { title: { requird: true } } }, /local\.fields\.title.*requird/],
    ['an unknown field', { fields: { post_kind: {} } }, /local\.fields\.post_kind/],
    ['a key text does not take', { fields: { text: { max_items: 3 } } }, /local\.fields\.text.*max_items/],
    ['an unknown type', { fields: { title: { type: 'text' } } }, /local\.fields\.title.*text/],
    ['a condition on an unknown format', { formats: { loop: {} }, fields: { title: { when: { format: 'lop' } } } }, /local\.fields\.title.*lop/],
    ['an unknown format key', { formats: { loop: { ratio: 1 } } }, /local\.formats\.loop.*ratio/],
    ['an unknown counting mode', { fields: { title: { max_length: 100, counting_mode: 'byte' } } }, /local\.fields\.title.*counting_mode.*byte/],
    ['a max_length in words', { fields: { title: { max_length: '5 chars' } } }, /local\.fields\.title.*max_length.*5 chars/],
    ['a negative max_length of text', { fields: { text: { max_length: -1 } } }, /local\.fields\.text.*max_length.*-1/],
    ['a max_items in words', { fields: { 'platform_data.tags': { max_items: 'three' } } }, /local\.fields\.platform_data\.tags.*max_items.*three/],
    ['a max_items that is not whole', { fields: { 'platform_data.tags': { max_items: 2.5 } } }, /local\.fields\.platform_data\.tags.*max_items.*2\.5/],
    ['a media max of a format in words', { formats: { loop: { media: { max: 'one' } } } }, /local\.formats\.loop.*max.*one/],
    ['a null media min of a format', { formats: { loop: { media: { min: null } } } }, /local\.formats\.loop.*min.*null/],
    ['a media min in a condition of a format', { formats: { loop: { when: { media: { min: '2' } } } } }, /local\.formats\.loop.*min.*2/],
    ['a media max in a condition of a field', { fields: { title: { only: { media: { max: -1 } } } } }, /local\.fields\.title.*max.*-1/],
    ['a null media rule', { formats: { loop: { media: null } } }, /local\.formats\.loop.*media/],
    ['a ratio in words', { formats: { loop: { crop_aspect_ratio: '9:16' } } }, /local\.formats\.loop.*crop_aspect_ratio.*9:16/],
    ['a required that is not a boolean', { fields: { title: { required: 'false' } } }, /local\.fields\.title.*required.*false/],
    ['an ignored that is not a boolean', { fields: { text: { ignored: 1 } } }, /local\.fields\.text.*ignored.*1/],
    ['a null type', { fields: { title: { type: null } } }, /local\.fields\.title.*type.*null/]
  ]
  for (const [name, local, message] of broken) {
    test(name, () => {
      const r = check(local, { text: 'hi' })
      assert.equal(r.code, 2, r.stdout)
      assert.equal(r.json.ok, false)
      assert.match(r.stderr, message)
    })
  }
})

describe('preview with field rules', () => {
  const local = {
    formats: {
      loop: { when: { 'platform_data.post_kind': 'loop' }, media: { kind: 'video', max: 1 }, crop_aspect_ratio: 0.5625 },
      film: { when: { media: { kind: 'video' } } }
    },
    fields: { title: {}, visibility: {}, 'platform_data.post_kind': {} }
  }

  function html (post, rules = local) {
    const dir = tempDir()
    const c = writeConstraints(dir, (d) => Object.assign(d.local, rules))
    const r = run(previewScript, [writePost(dir, post), '--constraints', c])
    assert.equal(r.code, 0, r.stdout + r.stderr)
    return readFileSync(r.json.file, 'utf8')
  }
  const ratios = (page) => [...page.matchAll(/class="frame" style="aspect-ratio: ([\d.]+)"/g)].map((m) => m[1])

  test('shows the title, the format, the visibility and the frame of the format', () => {
    const page = html({ text: 'hi', title: 'Dough & <patience>', visibility: 'private', media: video(), ...shared({ post_kind: 'loop' }) })
    assert.match(page, /class="post-title">Dough &amp; &lt;patience&gt;</)
    assert.match(page, /data-format="loop"/)
    assert.match(page, /data-visibility="private"/)
    assert.deepEqual(ratios(page), ['0.5625'])
    assert.doesNotMatch(page, /@import|@font-face/i)
  })

  test('a format without its own ratio uses local.crop_aspect_ratio', () => {
    assert.deepEqual(ratios(html({ text: 'hi', media: video() })), ['0.8'])
  })

  test('each target that publishes something different has its phone', () => {
    const page = html({ text: 'hi', media: video(), targets: [{ account_id: 'acc_one' }, { account_id: 'acc_two', platform_data: { post_kind: 'loop' } }, { account_id: 'acc_three' }] })
    assert.deepEqual(ratios(page), ['0.8', '0.5625'])
    assert.match(page, /acc_one/)
    assert.match(page, /acc_two/)
  })

  test('a title the platform does not take, and a text it ignores, are not on the phone', () => {
    const page = html({ text: 'Unseen words', title: 'Unseen title', media: video() }, { formats: { film: {} }, fields: { text: { ignored: true } } })
    assert.doesNotMatch(page, /Unseen/)
  })

  describe('a title in platform_data', () => {
    const titles = (page) => [...page.matchAll(/class="post-title">([^<]*)</g)].map((m) => m[1])
    const fields = { 'platform_data.title': [{ type: 'string' }, { when: { format: 'film' }, ignored: true }], 'platform_data.post_kind': {} }
    const rules = { ...local, fields }
    const loop = (data, more) => ({ text: 'hi', media: video(), ...shared({ post_kind: 'loop', ...data }), ...more })
    const target = (data) => ({ targets: [{ account_id: 'acc_1', platform_data: data }] })

    test('is shown in both spellings, and the target\'s value wins', () => {
      assert.deepEqual(titles(html(loop({ title: 'On the post' }), rules)), ['On the post'])
      assert.deepEqual(titles(html(loop({}, target({ title: 'On the target' })), rules)), ['On the target'])
      assert.deepEqual(titles(html(loop({ title: 'On the post' }, target({ title: 'On the target' })), rules)), ['On the target'])
    })

    test('is shown in place of a top-level title the platform does not take', () => {
      const post = loop({ title: 'Taken' }, { title: 'Not taken' })
      assert.deepEqual(titles(html(post, rules)), ['Taken'])
      assert.deepEqual(titles(html(post, { ...local, fields: { ...fields, title: { ignored: true } } })), ['Taken'])
    })

    test('is not shown when its rule ignores it for the format, or when no rule names it', () => {
      const film = { text: 'hi', media: video(), ...shared({ title: 'Unseen title' }) }
      assert.deepEqual(titles(html(film, rules)), [])
      assert.deepEqual(titles(html(film)), [])
      assert.deepEqual(titles(html(film, {})), [])
    })

    test('gives way to the top-level title on a platform that takes both', () => {
      const both = { ...local, fields: { ...fields, title: {} } }
      assert.deepEqual(titles(html(loop({ title: 'Second' }, { title: 'First' }), both)), ['First'])
      assert.deepEqual(titles(html(loop({ title: 'Second' }), both)), ['Second'])
    })
  })
})
