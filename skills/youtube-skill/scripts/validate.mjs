#!/usr/bin/env node
// Checks a post file offline against the platform's references/constraints.json.
// Usage: node validate.mjs <post.json> [--constraints <file>]
// Prints one JSON document. Exit 0: no error issue. 1: at least one. 2: wrong usage or unreadable input.
import { dirname } from 'node:path'
import { checkPost } from './lib/check.mjs'
import { loadConstraints, parse, print, readJsonObject, runMain } from './lib/cli.mjs'

const USAGE = 'Usage: node validate.mjs <post.json> [--constraints <file>]'

runMain(() => {
  const args = parse(process.argv.slice(2), USAGE)
  const doc = loadConstraints(args.constraints)
  const post = readJsonObject(args.post, 'post file')
  const { ok, platform, issues } = checkPost(post, doc, dirname(args.post))
  print({ ok, platform, issues })
  return ok ? 0 : 1
})
