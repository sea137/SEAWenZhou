import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

const exe = process.env.WENZHOU_TEST_EXE
const root = path.resolve('../installed-probe-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(15000)
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(1500, 980); w.showInactive() })
await page.waitForSelector('.wz-shelf')
await page.evaluate(async () => {
  const p = await window.wenzhou.createBook({ title: '探针', author: '验收', description: '', targetWords: 0 })
  await window.wenzhou.openBook(p.book.id)
})
await page.waitForTimeout(1500)

const nav = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('nav button, .wz-book-tabs button, [role=tab], header button')) {
    out.push({ tag: el.tagName, cls: el.className, text: (el.textContent || '').trim().slice(0, 40), aria: el.getAttribute('aria-label') })
  }
  return out
})
console.log('NAV BUTTONS:')
for (const n of nav) console.log('  ' + JSON.stringify(n))

const api = await page.evaluate(() => Object.keys(window.wenzhou).sort())
console.log('API KEYS: ' + api.join(', '))
console.log('has deleteSnapshots: ' + api.includes('deleteSnapshots') + '  has preferences: ' + api.includes('preferences') + '  has history: ' + api.includes('history'))

await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('probe root: ' + root)
