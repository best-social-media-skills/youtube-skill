#!/usr/bin/env node
// Writes one self-contained HTML preview of a post file: phone frame, title, format
// and visibility, text with its fold, counts against the limits, each media item in
// the crop frame of its format, and the validate issues. Nothing is loaded from any host but the post's own remote media.
// Usage: node preview.mjs <post.json> [--out <file.html>] [--constraints <file>]
// Prints { "ok", "file" }. Exit 0: no error issue. 1: at least one. 2: wrong usage or unreadable input.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkPost } from './lib/check.mjs'
import { loadConstraints, parse, print, readJsonObject, runMain, skillDir, UsageError } from './lib/cli.mjs'

const USAGE = 'Usage: node preview.mjs <post.json> [--out <file.html>] [--constraints <file>]'
const assets = join(skillDir, 'assets')

runMain(() => {
  const args = parse(process.argv.slice(2), USAGE, { out: { type: 'string' } })
  const doc = loadConstraints(args.constraints)
  const post = readJsonObject(args.post, 'post file')
  const result = checkPost(post, doc, dirname(args.post))
  const out = args.out
    ? resolve(args.out)
    : join(dirname(args.post), basename(args.post, extname(args.post)) + '.preview.html')
  try {
    writeFileSync(out, render(post, doc, result))
  } catch (err) {
    throw new UsageError(`cannot write ${out}: ${err.code ?? err.message}`)
  }
  print({ ok: result.ok, file: out })
  return result.ok ? 0 : 1
})

function esc (value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function readAsset (path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function render (post, doc, result) {
  const template = readFileSync(join(assets, 'preview.html'), 'utf8')
  const style = readAsset(join(assets, 'platform', 'platform.css')).replace(/<\/style/gi, '')
  // Inline SVG needs no namespace declaration; dropping it keeps every URL out of the page.
  const logo = readAsset(join(assets, 'platform', 'logo.svg')).replace(/\s+xmlns(:\w+)?="[^"]*"/g, '').replace(/<script[\s\S]*?<\/script>/gi, '')
  const name = doc.platform_name || doc.platform || 'Preview'
  const allMedia = result.media.flatMap((m) => m.items)
  const origins = [...new Set(allMedia.filter((m) => m.remote).map((m) => safeOrigin(m.source)).filter(Boolean))]
  const sources = ['data:', 'file:', ...origins].join(' ')
  const csp = `default-src 'none'; img-src ${sources}; media-src ${sources}; style-src 'unsafe-inline'`

  const texts = result.texts.length ? result.texts : [{ field: 'text', text: '', media: allMedia, length: 0, hashtags: [], mentions: [] }]
  const phones = texts.map((t, i) => phone(t, i, post, doc, name, logo)).join('\n')
  const fill = { CSP: csp, TITLE: esc(`${name} preview`), PLATFORM_STYLE: style, PHONES: phones, REPORT: report(texts, allMedia, doc, result) }
  return template.replace(/\{\{(\w+)\}\}/g, (all, key) => (key in fill ? fill[key] : all))
}

function safeOrigin (url) {
  try { return new URL(url).origin } catch { return null }
}

function phone (t, index, post, doc, name, logo) {
  const fold = Number(doc.local?.caption_fold_chars) || 0
  const chars = [...t.text]
  let caption = esc(t.text)
  if (fold > 0 && chars.length > fold) {
    caption = `<span class="above">${esc(chars.slice(0, fold).join(''))}</span>` +
      `<span class="fold" data-fold title="The text folds here after ${fold} characters">… more</span>` +
      `<span class="below">${esc(chars.slice(fold).join(''))}</span>`
  }
  const target = /^targets\[(\d+)\]/.exec(t.field)
  const account = t.account ?? (target ? post.targets[Number(target[1])]?.account_id : (post.targets?.[0]?.account_id ?? 'your account'))
  const when = post.scheduled_at ? `Scheduled ${esc(post.scheduled_at)}` : post.queue_id ? 'Next free Slot of the Queue' : post.publish_now ? 'Publish now' : 'Draft'
  const facts = ['format', 'visibility'].filter((k) => t[k]).map((k) => `<span data-${k}="${esc(t[k])}">${k}: ${esc(t[k])}</span>`).join('')
  return `<div>
<p class="phone-label">${esc(t.field)}</p>
<div class="phone">
<div class="notch"></div>
<header class="post-head"><span class="logo">${logo}</span><span class="who"><strong>${esc(name)}</strong><span>${esc(account ?? '')}</span></span></header>${facts && `
<p class="post-facts">${facts}</p>`}
${t.media.length ? `<div class="media">${t.media.map((m, i) => frame(m, i, t.ratio ?? doc.local?.crop_aspect_ratio)).join('')}</div>` : ''}${t.title ? `
<h2 class="post-title">${esc(t.title)}</h2>` : ''}
<p class="caption">${caption}</p>
<p class="post-foot">${when}</p>
</div>
</div>`
}

function frame (m, index, cropRatio) {
  const ratio = Number(cropRatio) || 1
  const label = [m.kind ?? 'media', m.width && m.height ? `${m.width} x ${m.height}` : null].filter(Boolean).join(', ')
  let src = null
  if (m.remote && /^https?:\/\//i.test(m.source)) src = m.source
  else if (m.local && m.exists) src = pathToFileURL(m.path).href
  let body
  if (src && m.kind === 'video') body = `<video src="${esc(src)}" muted controls preload="metadata"></video>`
  else if (src && m.kind !== 'document') body = `<img src="${esc(src)}" alt="Media item ${index + 1}">`
  else body = `<div class="placeholder">${esc(m.sourceType ?? 'media')}<br>${esc(m.source)}</div>`
  return `<figure class="frame" style="aspect-ratio: ${ratio}" data-media-index="${index}">${body}<figcaption>${index + 1}. ${esc(label)}</figcaption></figure>`
}

function count (key, label, value, limit) {
  const over = limit > 0 && value > limit
  return `<tr><th>${label}</th><td data-count="${key}"${over ? ' class="over"' : ''}>${value} / ${limit > 0 ? limit : 'no limit'}</td></tr>`
}

function report (texts, media, doc, result) {
  const tc = doc.constraints.text ?? {}
  const status = result.ok
    ? '<p class="status ok">No blocking issue</p>'
    : `<p class="status bad">${result.issues.filter((i) => i.severity === 'error').length} blocking issue(s)</p>`
  const counts = texts.map((t) => `<table>
<caption><code>${esc(t.field)}</code></caption>
${count('length', esc(t.unit ?? 'characters'), t.length, t.max)}
${count('hashtags', 'hashtags', t.hashtags.length, tc.max_hashtags)}
${count('mentions', 'mentions', t.mentions.length, tc.max_mentions)}
</table>`).join('\n')
  const rows = media.map((m) => `<tr><td><code>${esc(m.field)}</code></td><td>${esc(m.mime ?? m.kind ?? 'unknown')}</td><td>${m.size !== null ? `${m.size} bytes` : ''}${m.width ? `<br>${m.width} x ${m.height}` : ''}${m.duration !== null ? `<br>${m.duration} s` : ''}</td></tr>`).join('\n')
  const issues = result.issues.map((i) => `<li><span class="badge ${i.severity}">${i.severity}</span><code>${esc(i.code)}</code> <code>${esc(i.field)}</code><br>${esc(i.message)}</li>`).join('\n')
  return `<div class="card"><h2>${esc(doc.platform_name ?? doc.platform)} checks</h2>${status}</div>
<div class="card"><h2>Counts</h2>${counts}</div>
<div class="card"><h2>Media</h2>${media.length ? `<table>${rows}</table>` : '<p>No media.</p>'}</div>
<div class="card"><h2>Issues</h2>${issues ? `<ul class="issues">${issues}</ul>` : '<p>None.</p>'}</div>`
}
