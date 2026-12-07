import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

const exe = process.env.WENZHOU_TEST_EXE
const root = path.resolve('../installed-diag-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(15000)
page.on('pageerror', e => console.log('PAGEERROR: ' + e.message))
page.on('crash', () => console.log('RENDERER CRASH'))
page.on('close', () => console.log('PAGE CLOSED'))
app.process().on('exit', code => console.log('APP PROCESS EXIT code=' + code))
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(1500, 980); w.showInactive() })
await page.waitForSelector('.wz-shelf')

const created = await page.evaluate(async () => {
  const p = await window.wenzhou.createBook({ title: '诊断', author: '验收', description: '', targetWords: 0 })
  const c = p.chapters[0]
  await window.wenzhou.saveChapter(p.book.id, { ...c, title: '第一章', body: '第一版正文。'.repeat(40) }, c.revision)
  await window.wenzhou.snapshot(p.book.id, c.id)
  await window.wenzhou.snapshot(p.book.id, c.id)
  return p
})
const bookId = created.book.id, chapterId = created.chapters[0].id
await page.reload()
await page.waitForSelector('.book-card')
await page.locator('.book-card').first().click()
await page.waitForSelector('.wz-book-tabs')

// ---------- A. snapshot delete confirmation ----------
await page.getByRole('button', { name: '版本历史' }).click()
await page.getByRole('button', { name: '创建快照' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: '管理快照' }).click()
const rows = page.locator('.snapshot-row.selectable')
console.log('rows=' + await rows.count())
await rows.first().locator('input[type=checkbox]').check()
console.log('delete button text: ' + await page.getByRole('button', { name: /删除所选/ }).innerText())
await page.getByRole('button', { name: /删除所选/ }).click()
await page.waitForTimeout(1200)
const modal = await page.evaluate(() => {
  const el = document.querySelector('.confirmation-content')
  return el ? { text: el.innerText.replace(/\s+/g, ' ').slice(0, 200), buttons: [...el.querySelectorAll('button')].map(b => b.innerText.trim()) } : null
})
console.log('modal after click: ' + JSON.stringify(modal))
await page.screenshot({ path: path.join(root, 'A-confirm.png') })
if (modal) {
  const accept = page.locator('.confirmation-content button').filter({ hasText: /确认|删除|继续/ }).last()
  console.log('accept label: ' + await accept.innerText())
  await accept.click()
  await page.waitForTimeout(1500)
}
const left = await page.evaluate(async ([b, c]) => (await window.wenzhou.history(b, c)).length, [bookId, chapterId])
console.log('snapshots after delete: ' + left)
const notice = await page.evaluate(() => document.querySelector('.wz-toast, .notice, [role=status]')?.textContent?.trim() || '(no notice element)')
console.log('notice: ' + notice)

// ---------- B. people page ----------
await page.getByRole('button', { name: '人物与设定' }).click()
await page.waitForTimeout(1200)
const subtabs = await page.evaluate(() => [...document.querySelectorAll('.subtabs button, .materials-tabs button')].map(b => b.textContent.trim()))
console.log('subtabs: ' + JSON.stringify(subtabs))
console.log('people page html length: ' + await page.evaluate(() => document.querySelector('main')?.innerHTML.length || 0))
await page.screenshot({ path: path.join(root, 'B-people-empty.png') })

// add two people + one relationship through the API, then reload and look at the graph
await page.evaluate(async id => {
  const mk = (name, role) => ({ id: crypto.randomUUID(), name, role, age: '', identity: '', goal: '', conflict: '', habits: '', confirmed: '', tentative: '', relations: '' })
  const a = mk('翠翠', '主角'), b = mk('祖父', '长辈')
  await window.wenzhou.mutateBook(id, { kind: 'person', person: a })
  await window.wenzhou.mutateBook(id, { kind: 'person', person: b })
  await window.wenzhou.mutateBook(id, { kind: 'relationship', relationship: { id: crypto.randomUUID(), from: a.id, to: b.id, label: '祖孙', kind: 'family' } })
}, bookId)
await page.reload()
await page.waitForSelector('.book-card')
await page.locator('.book-card').first().click()
await page.waitForSelector('.wz-book-tabs')
await page.getByRole('button', { name: '人物与设定' }).click()
await page.waitForTimeout(800)
await page.getByRole('button', { name: '人物关系网' }).click()
await page.waitForTimeout(1500)
const bar = await page.evaluate(() => {
  const el = document.querySelector('.graph-kind-filters')
  return el ? { text: el.innerText.replace(/\s+/g, ' ').slice(0, 260), buttons: [...el.querySelectorAll('button')].map(b => ({ name: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), title: b.getAttribute('title') })) } : null
})
console.log('filter bar: ' + JSON.stringify(bar, null, 1))
await page.screenshot({ path: path.join(root, 'C-graph.png') })

await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('diag root: ' + root)
