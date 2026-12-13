// Argument parsing, file reading and output shared by the scripts.
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fieldRulesProblem } from './fields.mjs'

export const skillDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const defaultConstraints = join(skillDir, 'references', 'constraints.json')

export class UsageError extends Error {}

/** Parses `<post.json> [--constraints <file>]` plus the given extra options. */
export function parse (argv, usage, extraOptions = {}) {
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { constraints: { type: 'string' }, ...extraOptions }
    })
  } catch (err) {
    throw new UsageError(`${err.message}\n${usage}`)
  }
  if (parsed.positionals.length !== 1) throw new UsageError(usage)
  return { post: resolve(parsed.positionals[0]), ...parsed.values }
}

/** Reads a JSON object from a file; accepts a byte order mark and CRLF. */
export function readJsonObject (file, what) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (err) {
    throw new UsageError(`cannot read ${what} ${file}: ${err.code ?? err.message}`)
  }
  let value
  try {
    value = JSON.parse(text.replace(/^﻿/, ''))
  } catch (err) {
    throw new UsageError(`${what} ${file} is not valid JSON: ${err.message}`)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new UsageError(`${what} ${file} must hold a JSON object`)
  }
  return value
}

export function loadConstraints (file = defaultConstraints) {
  const doc = readJsonObject(resolve(file), 'constraints file')
  if (typeof doc.constraints !== 'object' || doc.constraints === null) {
    throw new UsageError(`constraints file ${file} has no "constraints" object`)
  }
  const problem = fieldRulesProblem(doc)
  if (problem) throw new UsageError(`constraints file ${file}: ${problem}`)
  return doc
}

export function print (value) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n')
}

/** Runs `main`; a UsageError prints one JSON document, the message on stderr, and exits 2. */
export function runMain (main) {
  try {
    process.exitCode = main()
  } catch (err) {
    if (!(err instanceof UsageError)) throw err
    print({ ok: false, error: err.message.split('\n')[0] })
    process.stderr.write(err.message + '\n')
    process.exitCode = 2
  }
}
