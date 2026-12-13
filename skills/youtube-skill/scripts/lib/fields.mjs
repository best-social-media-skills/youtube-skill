// The field rules of references/constraints.json: `local.formats` says how to tell a post's format and
// what media it takes, `local.fields` what each field may hold. A file without them checks nothing here.
import { countText, unitName } from './text.mjs'

const TOP_FIELDS = ['title', 'visibility', 'first_comment']
const FORMAT_KEYS = ['when', 'media', 'crop_aspect_ratio', 'min_aspect_ratio', 'max_aspect_ratio']
const RULE_KEYS = ['when', 'required', 'ignored', 'only', 'type', 'values', 'max_length', 'counting_mode', 'max_items']
const TEXT_KEYS = ['when', 'required', 'ignored', 'max_length']
const TYPES = {
  string: (v) => typeof v === 'string',
  boolean: (v) => typeof v === 'boolean',
  integer: Number.isInteger,
  array: Array.isArray
}

// What the plain values of a rule must be.
const isCount = [(v) => Number.isInteger(v) && v >= 0, 'a whole number, 0 or more']
const isRatio = [(v) => Number.isFinite(v) && v >= 0, 'a number, 0 or more']
const isFlag = [(v) => typeof v === 'boolean', 'true or false']
const VALUES = {
  required: isFlag,
  ignored: isFlag,
  max_length: isCount,
  max_items: isCount,
  min: isCount,
  max: isCount,
  counting_mode: [(v) => ['chars', 'utf16', 'bytes'].includes(v), 'chars, utf16 or bytes'],
  crop_aspect_ratio: isRatio,
  min_aspect_ratio: isRatio,
  max_aspect_ratio: isRatio
}

const list = (v) => [].concat(v)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const object = (v) => (isObject(v) ? v : {})
const isSet = (v) => v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '')
const dataKey = (name) => /^platform_data\.(.+)$/.exec(name)?.[1]

/**
 * What each target publishes, or the post itself when it has no target: the target's own value of a
 * field, else the post's. `read(name)` gives { field, value }, `field` being the place it was read from.
 * `format` is a name of `local.formats`, null when none fits, undefined when the post does not tell.
 */
export function viewsOf (post, doc, media) {
  const targets = Array.isArray(post.targets) && post.targets.length ? post.targets : [undefined]
  const shared = object(object(post.platform_data)[doc.platform])
  return targets.map((target, i) => {
    const at = target ? `targets[${i}].` : ''
    const own = object(target?.platform_data)
    const place = (field) => media.find((m) => m.field === field)
    const view = {
      at,
      target,
      media: place(`${at}media`) ?? place('media') ?? { field: 'media', items: [] },
      read (name) {
        const key = dataKey(name)
        if (key) {
          return Object.hasOwn(own, key)
            ? { field: `${at}platform_data.${key}`, value: own[key] }
            : { field: `platform_data.${doc.platform}.${key}`, value: shared[key] }
        }
        return isSet(target?.[name]) ? { field: at + name, value: target[name] } : { field: name, value: post[name] }
      }
    }
    view.format = formatOf(doc.local?.formats, view)
    return view
  })
}

function formatOf (formats, view) {
  for (const [name, f] of Object.entries(formats ?? {})) {
    const fits = holds(f.when, view)
    if (fits !== false) return fits ? name : undefined
  }
  return null
}

/** Whether a condition, or any condition of a list, holds: true, false, or undefined when the post does not tell. */
function holds (when, view) {
  const results = list(when ?? {}).map((condition) => {
    const parts = Object.entries(condition).map(([key, want]) => {
      if (key === 'media') return mediaFits(want, view.media.items)
      if (key === 'format') return view.format === undefined ? undefined : list(want).includes(view.format)
      const { value } = view.read(key)
      return list(want).some((w) => (w === null ? !isSet(value) : w === '*' ? isSet(value) : w === value))
    })
    return parts.includes(false) ? false : parts.includes(undefined) ? undefined : true
  })
  return results.includes(true) ? true : results.includes(undefined) ? undefined : false
}

const least = (media) => media.min ?? (media.max === 0 ? 0 : 1)
const most = (media) => media.max ?? Infinity

function mediaFits (want, items) {
  if (items.length < least(want) || items.length > most(want)) return false
  if (!want.kind) return true
  if (items.some((m) => m.kind && m.kind !== want.kind)) return false
  return items.every((m) => m.kind) ? true : undefined
}

/**
 * The one rule a field follows on this view: every rule whose `when` holds, a later one winning key by key.
 * `unsure` is true when the post does not tell whether another rule applies, and `on` names the
 * format in a message when one of the rules is for that format.
 */
function ruleFor (fields, name, view) {
  const rules = list(fields?.[name] ?? {}).map((rule) => ({ rule, applies: holds(rule.when, view) }))
  const applied = rules.filter((r) => r.applies).map((r) => r.rule)
  const byFormat = applied.some((rule) => list(rule.when ?? {}).some((condition) => condition.format))
  return Object.assign({ unsure: rules.some((r) => r.applies === undefined), on: byFormat ? ` for the format ${view.format}` : '' }, ...applied)
}

/** Checks the format's media and every field but `text`, which is returned with its rule for checkText. */
export function checkFields (post, doc, view, error, warning) {
  const { formats, fields } = object(doc.local)
  if (formats && !view.format) {
    warning('format_unknown', view.media.field, `The post fits none of the formats ${Object.keys(formats).join(', ')}, so no rule of a format is checked. Set the field that names the format, and give each media item a "type".`)
  }
  const media = formats?.[view.format]?.media
  if (media) checkFormatMedia(view, media, error)
  if (fields) {
    checkUndeclared(post, doc, view, fields, warning)
    for (const name of Object.keys(fields)) if (name !== 'text') checkField(name, doc, view, error, warning)
  }

  const rule = ruleFor(fields, 'text', view)
  const { field, value } = view.read('text')
  if (rule.ignored && isSet(value)) warning('field_ignored', field, `text is ignored${rule.on}: it will not be shown.`)
  return { field, value: typeof value === 'string' && !rule.ignored ? value : '', rule, required: !rule.ignored && (rule.required ?? !rule.unsure) }
}

/**
 * The title and visibility the post shows on this view, without one the platform ignores. With no
 * top-level title to show, the title is platform_data.title, when a field rule names it.
 */
export function shownFields (doc, view) {
  const fields = doc.local?.fields
  const shown = (name) => {
    const { value } = view.read(name)
    const taken = !fields || (Object.hasOwn(fields, name) && !ruleFor(fields, name, view).ignored)
    return taken && isSet(value) ? value : null
  }
  return { title: shown('title') ?? (fields ? shown('platform_data.title') : null), visibility: shown('visibility') }
}

function checkFormatMedia (view, media, error) {
  const { field, items } = view.media
  const n = items.length
  if (n < least(media) || n > most(media)) {
    error('media_count', field, `The format ${view.format} takes ${describeMediaRule(media)}, and the post has ${n}.`, n < least(media) ? least(media) : media.max, n)
  }
  for (const m of items) {
    if (media.kind && m.kind && m.kind !== media.kind) {
      error('media_kind', m.field, `The format ${view.format} takes ${describeMediaRule(media)}, and this item is of kind ${m.kind}.`, 0, 1)
    }
  }
}

function checkField (name, doc, view, error, warning) {
  const rule = ruleFor(doc.local.fields, name, view)
  const { field, value } = view.read(name)
  if (rule.ignored) {
    if (isSet(value)) warning('field_ignored', field, `${name} is ignored${rule.on}.`)
    return
  }
  if (!isSet(value)) {
    if (rule.required) error('field_required', field, `${name} is required${rule.on}${rule.values ? `: one of ${rule.values.join(', ')}` : ''}.`)
    return
  }
  if (rule.only && holds(rule.only, view) === false) {
    error('field_not_allowed', field, `${name} is taken only when ${describeCondition(rule.only)}.`)
  }
  if (rule.type && !list(rule.type).some((t) => TYPES[t](value))) {
    error('field_type', field, `${name} must be of type ${list(rule.type).join(' or ')}.`)
    return
  }
  const bad = rule.values && list(value).filter((v) => !rule.values.includes(v))
  if (bad?.length) {
    error('field_value_not_allowed', field, `${JSON.stringify(bad[0])} is not a value of ${name}${rule.on}; allowed: ${rule.values.join(', ')}.`)
  }
  if (typeof value === 'string' && rule.max_length !== undefined) {
    const mode = rule.counting_mode ?? doc.constraints.text?.counting_mode
    const length = countText(value, mode)
    if (length > rule.max_length) error('field_too_long', field, `${name} is ${length} ${unitName(mode)}, over the limit of ${rule.max_length}.`, rule.max_length, length)
  }
  if (Array.isArray(value) && value.length > rule.max_items) {
    error('field_too_many_items', field, `${name} has ${value.length} items, over the limit of ${rule.max_items}.`, rule.max_items, value.length)
  }
}

function checkUndeclared (post, doc, view, fields, warning) {
  for (const name of TOP_FIELDS) {
    const { field, value } = view.read(name)
    if (isSet(value) && !Object.hasOwn(fields, name)) warning('field_ignored', field, `This platform does not take ${name}: it is ignored.`)
  }
  const data = object(post.platform_data)
  const undeclared = (key, field) => {
    if (!Object.hasOwn(fields, `platform_data.${key}`)) warning('field_unknown', field, `${key} is not a platform_data key of this platform in references/constraints.json: check its name.`)
  }
  for (const key of Object.keys(object(data[doc.platform]))) undeclared(key, `platform_data.${doc.platform}.${key}`)
  for (const key of Object.keys(object(view.target?.platform_data))) undeclared(key, `${view.at}platform_data.${key}`)
  for (const [key, value] of Object.entries(data)) {
    if (key !== doc.platform && !isObject(value)) {
      warning('field_unknown', `platform_data.${key}`, `platform_data on the post is keyed by platform: write platform_data.${doc.platform}.${key}, or ${key} in a target's platform_data.`)
    }
  }
}

/** A media rule in words: "exactly 1 video", "2 to 10 images", "no media". */
export function describeMediaRule (media) {
  const min = least(media)
  const max = most(media)
  if (max === 0) return 'no media'
  const count = min === max ? `exactly ${min}` : max === Infinity ? `at least ${min}` : `${min} to ${max}`
  return `${count} ${media.kind ?? 'media item'}${(max === Infinity ? min : max) === 1 ? '' : 's'}`
}

/** A condition in words. `code` wraps each name and value, such as in backticks. */
export function describeCondition (when, code = (s) => s) {
  return list(when).map((condition) => Object.entries(condition).map(([key, want]) => {
    if (key === 'media') return `the post has ${describeMediaRule(want)}`
    const values = list(want).map((w) => (w === null ? 'not set' : w === '*' ? 'set' : code(String(w))))
    return `${key === 'format' ? 'the format' : code(key)} is ${values.join(' or ')}`
  }).join(' and ')).join(', or ')
}

/** The first rule that cannot be read, in words, or null. A rule with a typing mistake must not pass as no rule. */
export function fieldRulesProblem (doc) {
  const { formats, fields } = object(doc.local)
  const isField = (name) => name === 'text' || TOP_FIELDS.includes(name) || Boolean(dataKey(name))
  const unknown = (value, keys) => Object.keys(value).find((k) => !keys.includes(k))
  const badValue = (rule) => {
    const key = Object.keys(rule).find((k) => VALUES[k] && !VALUES[k][0](rule[k]))
    return key && `${key} must be ${VALUES[key][1]}, not ${JSON.stringify(rule[key])}`
  }
  const condition = (when, inFormat) => {
    for (const c of list(when ?? {})) {
      if (!isObject(c)) return 'a condition must be an object'
      for (const [key, want] of Object.entries(c)) {
        if (key === 'media') {
          const problem = mediaRule(want)
          if (problem) return problem
        } else if (key === 'format' && !inFormat) {
          const name = list(want).find((f) => !Object.hasOwn(object(formats), f))
          if (name !== undefined) return `unknown format "${name}"`
        } else if (!isField(key)) return `a condition cannot read "${key}"`
      }
    }
  }
  const mediaRule = (media) => {
    if (!isObject(media)) return 'media must be an object'
    const key = unknown(media, ['kind', 'min', 'max'])
    if (key) return `unknown media key "${key}"`
    if (media.kind !== undefined && !['image', 'video', 'document'].includes(media.kind)) return `unknown media kind "${media.kind}"`
    return badValue(media)
  }
  const formatProblem = (f) => {
    if (!isObject(f)) return 'a format must be an object'
    const key = unknown(f, FORMAT_KEYS)
    if (key) return `unknown key "${key}"`
    return badValue(f) ?? condition(f.when, true) ?? (f.media === undefined ? undefined : mediaRule(f.media))
  }
  const ruleProblem = (name, rule) => {
    if (!isField(name)) return 'not a field: use text, title, visibility, first_comment or platform_data.<key>'
    if (!isObject(rule)) return 'a rule must be an object, or a list of objects'
    const key = unknown(rule, name === 'text' ? TEXT_KEYS : RULE_KEYS)
    if (key) return `unknown key "${key}"`
    if (rule.type !== undefined && !list(rule.type).every((t) => Object.hasOwn(TYPES, t))) return `unknown type ${JSON.stringify(rule.type)}`
    if (rule.values !== undefined && !Array.isArray(rule.values)) return 'values must be a list'
    return badValue(rule) ?? condition(rule.when) ?? condition(rule.only)
  }
  if (formats !== undefined && !isObject(formats)) return 'local.formats: must be an object'
  if (fields !== undefined && !isObject(fields)) return 'local.fields: must be an object'
  for (const [name, f] of Object.entries(formats ?? {})) {
    const problem = formatProblem(f)
    if (problem) return `local.formats.${name}: ${problem}`
  }
  for (const [name, rules] of Object.entries(fields ?? {})) {
    for (const rule of list(rules)) {
      const problem = ruleProblem(name, rule)
      if (problem) return `local.fields.${name}: ${problem}`
    }
  }
  return null
}
