// Checks a post file against one platform's constraints, offline.
import { countText, hashtags, mentions, unitName } from './text.mjs'
import { describeMedia, probeVideo } from './media.mjs'
import { checkFields, shownFields, viewsOf } from './fields.mjs'

const RFC3339 = /^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/

/**
 * Returns { ok, platform, issues, texts, media } where texts and media list
 * what was checked at each place of the post (for the preview). With field rules
 * (local.formats, local.fields), texts has one entry for each different thing a
 * target publishes, which then also has format, title, visibility, ratio and account.
 */
export function checkPost (post, doc, postDir, { now = Date.now() } = {}) {
  const c = doc.constraints
  const issues = []
  const add = (code, severity, field, message, limit, actual) => {
    const issue = { code, severity, field, message }
    if (limit !== undefined) issue.limit = limit
    if (actual !== undefined) issue.actual = actual
    // Targets that share a value share its problem: report it once.
    if (!issues.some((i) => i.code === code && i.field === field && i.message === message)) issues.push(issue)
  }
  const error = (...a) => add(a[0], 'error', ...a.slice(1))
  const warning = (...a) => add(a[0], 'warning', ...a.slice(1))

  const targets = Array.isArray(post.targets) ? post.targets : []
  const mediaPlaces = []
  if (Array.isArray(post.media)) mediaPlaces.push({ field: 'media', list: post.media })
  targets.forEach((t, i) => {
    if (Array.isArray(t?.media)) mediaPlaces.push({ field: `targets[${i}].media`, list: t.media })
  })

  const media = mediaPlaces.map((place) => ({
    field: place.field,
    items: place.list.map((item, i) => ({ field: `${place.field}[${i}]`, item, ...describeMedia(item, postDir) }))
  }))
  const views = viewsOf(post, doc, media)
  // The image ratios of each format the media is published in, else the platform's.
  const ratios = (place) => {
    const formats = views.filter((v) => v.media === place).map((v) => doc.local?.formats?.[v.format])
    return (formats.length ? formats : [undefined]).map((format) => ({ ...doc.local, ...format }))
  }
  for (const place of media) checkMedia(place, c, ratios(place), error, warning)

  const ruled = views.map((view) => ({ view, text: checkFields(post, doc, view, error, warning) }))

  // Text: the post's own, and each target's override with the media that target gets.
  let texts = []
  const postMedia = media.find((m) => m.field === 'media')?.items ?? []
  if (typeof post.text === 'string') texts.push({ field: 'text', text: post.text, media: postMedia })
  targets.forEach((t, i) => {
    if (typeof t?.text === 'string') {
      const own = media.find((m) => m.field === `targets[${i}].media`)?.items
      texts.push({ field: `targets[${i}].text`, text: t.text, media: own ?? postMedia })
    }
  })
  if (doc.local?.formats || doc.local?.fields) texts = ruledTexts(ruled, doc)
  const hasText = (t) => typeof t?.text === 'string' && t.text.trim() !== ''
  if (ruled.some(({ view, text }) => text.required && !hasText(post) && !hasText(view.target))) {
    error('text_required', 'text', 'The post has no text: set text, or a text on every target.')
  }
  for (const t of texts) checkText(t, c.text ?? {}, error, warning)

  checkScheduling(post, targets, c.scheduling ?? {}, now, error)

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    platform: doc.platform,
    issues,
    texts,
    media
  }
}

/** One entry for each different thing the targets publish, with the limit and the look of its format. */
function ruledTexts (ruled, doc) {
  const texts = new Map()
  for (const { view, text } of ruled) {
    const { title, visibility } = shownFields(doc, view)
    const key = JSON.stringify([text.field, view.media.field, view.format, title, visibility, text.rule.max_length, text.rule.ignored])
    if (texts.has(key)) continue
    texts.set(key, {
      field: text.field,
      text: text.value,
      media: view.media.items,
      maxLength: text.rule.max_length,
      on: text.rule.on,
      format: view.format,
      title,
      visibility,
      ratio: doc.local.formats?.[view.format]?.crop_aspect_ratio,
      account: view.target?.account_id
    })
  }
  return [...texts.values()]
}

function checkText (t, tc, error, warning) {
  const mode = tc.counting_mode || 'chars'
  const length = countText(t.text, mode)
  const photoOnly = t.media.length > 0 && t.media.every((m) => m.kind === 'image')
  const max = t.maxLength ?? (photoOnly && tc.photo_max_length > 0 ? tc.photo_max_length : tc.max_length)
  const what = t.maxLength !== undefined ? t.on : max === tc.photo_max_length ? ' for a photo post' : ''
  t.length = length
  t.max = max
  t.unit = unitName(mode)
  t.hashtags = hashtags(t.text)
  t.mentions = mentions(t.text)
  if (max > 0 && length > max) {
    error('text_too_long', t.field, `Text is ${length} ${t.unit}, over the limit of ${max}${what}.`, max, length)
  } else if (max > 0 && length >= max * 0.9) {
    warning('text_near_limit', t.field, `Text is ${length} ${t.unit}, within 10% of the limit of ${max}.`, max, length)
  }
  if (tc.max_hashtags > 0 && t.hashtags.length > tc.max_hashtags) {
    error('too_many_hashtags', t.field, `${t.hashtags.length} hashtags, over the limit of ${tc.max_hashtags}.`, tc.max_hashtags, t.hashtags.length)
  }
  if (tc.max_mentions > 0 && t.mentions.length > tc.max_mentions) {
    error('too_many_mentions', t.field, `${t.mentions.length} mentions, over the limit of ${tc.max_mentions}.`, tc.max_mentions, t.mentions.length)
  }
}

function checkMedia (place, c, ratios, error, warning) {
  const mc = c.media ?? {}
  const cc = c.carousel ?? {}
  const items = place.items

  for (const m of items) {
    if (m.sourceType === 'platform_attachment_id' && !c.supports_platform_attachment_id) {
      error('platform_attachment_id_not_supported', m.field, 'This platform takes no platform_attachment_id media.', 0, 1)
    }
    if (m.local) {
      if (!m.exists) {
        error('media_not_found', m.field, `Local file not found: ${m.path}`)
        continue
      }
      warning('media_local_file', m.field, `${m.source} is a local file: upload it and replace it by the returned URL or media_id before publishing.`)
    }
    checkOneMedia(m, mc, ratios, error, warning)
  }

  const attachments = items.filter((m) => m.sourceType === 'platform_attachment_id')
  if (attachments.length > 0 && c.supports_platform_attachment_id && !c.supports_mixed_media && items.length > 1) {
    error('mixed_media', place.field, 'A platform_attachment_id item must be the only media item on this platform.', 1, items.length)
  }

  if (items.length < 2) return
  if (!cc.supported) {
    error('carousel_not_supported', place.field, `${items.length} media items, but this platform takes one per post.`, 1, items.length)
    return
  }
  if (cc.max_items > 0 && items.length > cc.max_items) {
    error('carousel_too_many_items', place.field, `${items.length} items, over the carousel limit of ${cc.max_items}.`, cc.max_items, items.length)
  }
  if (cc.min_items > 0 && items.length < cc.min_items) {
    error('carousel_too_few_items', place.field, `${items.length} items, under the carousel minimum of ${cc.min_items}.`, cc.min_items, items.length)
  }
  for (const m of items) {
    if (!cc.allow_video && m.kind === 'video') {
      error('carousel_video_not_allowed', m.field, 'A carousel on this platform takes no video.', 0, 1)
    }
    if (cc.images_only && m.kind !== 'image') {
      error('carousel_images_only', m.field, 'A carousel on this platform takes images only.', 0, 1)
    }
    if (cc.photos_only && (m.kind !== 'image' || m.mime === 'image/gif')) {
      error('carousel_photos_only', m.field, 'A carousel on this platform takes photos only: no video and no GIF.', 0, 1)
    }
  }
}

function checkOneMedia (m, mc, ratios, error, warning) {
  const list = { image: mc.supported_image_types, video: mc.supported_video_types, document: mc.supported_document_types }[m.kind]
  if (m.kind && (!Array.isArray(list) || list.length === 0)) {
    error('media_type_unsupported', m.field, `This platform takes no ${m.kind}.`, 0, 1)
    return
  }
  if (m.mime && list && !list.includes(m.mime)) {
    error('media_type_unsupported', m.field, `${m.mime} is not accepted; accepted: ${list.join(', ')}.`, 0, 1)
    return
  }
  if (!m.kind && (m.remote || m.local)) {
    warning('media_type_unknown', m.field, `The type of ${m.source} is unknown: add "type" or use a file name with an extension.`)
  }
  const sizeLimit = { image: mc.max_image_size_bytes, video: mc.max_video_size_bytes, document: mc.max_document_size_bytes }[m.kind]
  if (m.size !== null && sizeLimit > 0 && m.size > sizeLimit) {
    error(`${m.kind}_too_large`, m.field, `${m.size} bytes, over the ${m.kind} limit of ${sizeLimit} bytes.`, sizeLimit, m.size)
  }
  if (m.kind === 'document' && m.pages !== null && mc.max_document_pages > 0 && m.pages > mc.max_document_pages) {
    error('document_too_many_pages', m.field, `${m.pages} pages, over the limit of ${mc.max_document_pages}.`, mc.max_document_pages, m.pages)
  }
  if (m.kind === 'image' && m.width && m.height) {
    const ratio = Math.round((m.width / m.height) * 1000) / 1000
    for (const { min_aspect_ratio: min, max_aspect_ratio: max } of ratios) {
      if (min > 0 && ratio < min) {
        error('image_aspect_ratio', m.field, `${m.width}x${m.height} is a ratio of ${ratio}, under the minimum of ${min}.`, min, ratio)
      } else if (max > 0 && ratio > max) {
        error('image_aspect_ratio', m.field, `${m.width}x${m.height} is a ratio of ${ratio}, over the maximum of ${max}.`, max, ratio)
      }
    }
  }
  if (m.kind === 'video' && m.local) checkVideo(m, mc, error, warning)
}

function checkVideo (m, mc, error, warning) {
  const limited = mc.min_video_duration_sec > 0 || mc.max_video_duration_sec > 0 || mc.max_video_fps > 0
  if (!limited) return
  probeVideo(m)
  if (!m.probed) {
    warning('video_duration_unchecked', m.field, 'Duration and frame rate not checked: ffprobe is not on PATH or could not read the file.')
    return
  }
  if (m.duration !== null && mc.min_video_duration_sec > 0 && m.duration < mc.min_video_duration_sec) {
    error('video_too_short', m.field, `${m.duration} s, under the minimum of ${mc.min_video_duration_sec} s.`, mc.min_video_duration_sec, m.duration)
  }
  if (m.duration !== null && mc.max_video_duration_sec > 0 && m.duration > mc.max_video_duration_sec) {
    error('video_too_long', m.field, `${m.duration} s, over the maximum of ${mc.max_video_duration_sec} s.`, mc.max_video_duration_sec, m.duration)
  }
  if (m.fps !== null && mc.max_video_fps > 0 && m.fps > mc.max_video_fps) {
    error('video_fps_too_high', m.field, `${m.fps} frames a second, over the maximum of ${mc.max_video_fps}.`, mc.max_video_fps, m.fps)
  }
}

function checkScheduling (post, targets, sc, now, error) {
  const times = []
  if (post.scheduled_at !== undefined) times.push({ field: 'scheduled_at', value: post.scheduled_at })
  targets.forEach((t, i) => {
    if (t?.scheduled_at !== undefined) times.push({ field: `targets[${i}].scheduled_at`, value: t.scheduled_at })
  })
  for (const t of times) {
    if (!sc.supported) {
      error('scheduling_not_supported', t.field, 'This platform takes no scheduled_at.')
      continue
    }
    const ms = Date.parse(t.value)
    if (typeof t.value !== 'string' || !RFC3339.test(t.value) || Number.isNaN(ms)) {
      error('scheduled_at_invalid', t.field, `${JSON.stringify(t.value)} is not an RFC 3339 time with an offset, such as 2026-10-20T09:00:00+02:00.`)
    } else if (ms <= now) {
      error('scheduled_at_past', t.field, `${t.value} is not in the future.`)
    }
  }
  if (post.queue_id !== undefined && (post.scheduled_at !== undefined || post.publish_now === true || targets.some((t) => t?.scheduled_at !== undefined))) {
    error('queue_conflict', 'queue_id', 'queue_id cannot be combined with scheduled_at, publish_now or a target scheduled_at.')
  }
}
