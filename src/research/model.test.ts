import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { confine } from '../shared/files'
import { parseMarkdown } from '../shared/markdown'
import { readResearchIndex, relativeFileProblem } from './model'

test('refuses .., absolute paths and non-Markdown files in the index', () => {
  assert.equal(relativeFileProblem('900001.md'), null)
  assert.equal(relativeFileProblem('cards/009001.md'), null)
  assert.match(relativeFileProblem('../other/x.md') ?? '', /\.\./)
  assert.match(relativeFileProblem('cards/../../x.md') ?? '', /\.\./)
  assert.match(relativeFileProblem('/etc/passwd.md') ?? '', /绝对路径/)
  assert.match(relativeFileProblem('notes.txt') ?? '', /\.md/)
  const index = readResearchIndex('index.json', JSON.stringify([{ code: '1', name: 'x', updated: null, one_liner: null, file: '../a.md' }]))
  assert.match(index.items[0].fileProblem ?? '', /\.\./)
})

test('refuses a symlink that leads outside the research folder', async () => {
  const root = mkdtempSync(join(tmpdir(), 'research-'))
  try {
    mkdirSync(join(root, 'research'))
    writeFileSync(join(root, 'secret.md'), 'outside')
    writeFileSync(join(root, 'research', 'ok.md'), 'inside')
    symlinkSync(join(root, 'secret.md'), join(root, 'research', 'leak.md'))
    assert.equal((await confine(join(root, 'research'), 'ok.md')).status, 'ok')
    assert.deepEqual(await confine(join(root, 'research'), 'leak.md'), { status: 'rejected', reason: '链接指向了 research 目录以外' })
    assert.deepEqual(await confine(join(root, 'research'), 'gone.md'), { status: 'missing' })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('keeps raw HTML as literal text and has no HTML node to render', () => {
  const blocks = parseMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(2)> **粗体**\n\n| a | b |\n|---|--:|\n| <b>1</b> | 2 |')
  assert.deepEqual(blocks[0], { t: 'para', children: [{ t: 'text', text: '<script>alert(1)</script>' }] })
  assert.deepEqual(blocks[1], { t: 'para', children: [{ t: 'text', text: '<img src=x onerror=alert(2)> ' }, { t: 'strong', children: [{ t: 'text', text: '粗体' }] }] })
  assert.equal(blocks[2].t, 'table')
  const kinds = JSON.stringify(blocks).match(/"t":"[a-z]+"/g) ?? []
  assert.ok(kinds.every((k) => /"t":"(para|text|strong|table)"/.test(k)), kinds.join(','))
  const links = parseMarkdown('[链接](https://example.com) ![图](http://x/y.png)')[0]
  assert.deepEqual(links.t === 'para' ? links.children.map((c) => c.t) : [], ['link', 'text', 'image'])
})
