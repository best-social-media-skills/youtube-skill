import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, basename } from 'node:path'
import { productDir, skillDir, productConstraints, validate, codes } from './helpers.mjs'

const examples = join(productDir, 'examples', 'posts')
const jsonFiles = (dir) => readdirSync(dir).filter((f) => f.endsWith('.json')).sort()

describe('examples against the product constraints', () => {
  for (const file of jsonFiles(join(examples, 'valid'))) {
    test(`valid/${file} passes`, () => {
      const r = validate(join(examples, 'valid', file))
      assert.equal(r.code, 0, r.stdout + r.stderr)
      assert.equal(r.json.ok, true)
    })
  }
  for (const file of jsonFiles(join(examples, 'invalid'))) {
    const code = basename(file, '.json')
    test(`invalid/${file} fails with ${code}`, () => {
      const r = validate(join(examples, 'invalid', file))
      assert.equal(r.code, 1, r.stdout + r.stderr)
      assert.ok(codes(r).includes(code), r.stdout)
      assert.equal(r.json.issues.find((i) => i.code === code).severity, 'error')
    })
  }
  test('every example folder holds at least one post', () => {
    assert.ok(jsonFiles(join(examples, 'valid')).length > 0)
    assert.ok(jsonFiles(join(examples, 'invalid')).length > 0)
  })
})

function walk (dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

describe('base files', () => {
  const doc = JSON.parse(readFileSync(productConstraints, 'utf8'))
  const names = [doc.platform, doc.platform_name, basename(skillDir)].filter(Boolean).map((n) => n.toLowerCase())
  const base = [
    ...walk(join(skillDir, 'scripts')),
    join(skillDir, 'references', 'socialapi.md'),
    join(skillDir, 'assets', 'preview.html'),
    ...walk(join(productDir, 'test')).filter((f) => !/^platform[\\/]/.test(relative(join(productDir, 'test'), f))),
    ...['package.json', 'LICENSE', '.gitignore', '.gitattributes', join('.github', 'workflows', 'ci.yml')].map((f) => join(productDir, f))
  ]

  test('name no platform: they read it from references/constraints.json', () => {
    for (const file of base) {
      const text = readFileSync(file, 'utf8').toLowerCase()
      for (const name of names) assert.ok(!text.includes(name), `${relative(productDir, file)} names ${name}`)
    }
  })

  test('the skill folder holds no test file', () => {
    const tests = walk(skillDir).filter((f) => /\.test\./.test(basename(f)))
    assert.deepEqual(tests, [])
  })
})
