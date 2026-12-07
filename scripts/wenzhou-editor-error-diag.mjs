import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

// Finds exactly when the editor prints "Reading the editor layout isn't allowed during an update":
// which page/transition triggers it. Throwaway profile, nothing real is touched.
const exe = process.env.WENZHOU_TEST_EXE
const root = path.resolve('../editor-error-diag-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(20000)
let step = 'boot'
page.on('console', m => { if (m.type() === 'error') console.log(`[${step}] console.error: ${m.text().split('\n')[0]}`) })
page.on('pageerror', e => console.log(`[${step}] pageerror: ${e.message}`))
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(1500, 980); w.showInactive() })

step = 'shelf'
await page.waitForSelector('.wz-shelf')
const created = await page.evaluate(async () => {
  const p = await window.wenzhou.createBook({ title: '报错定位', author: '', description: '', targetWords: 0 })
  await window.wenzhou.saveChapter(p.book.id, { ...p.chapters[0], title: '第一章', body: '正文。'.repeat(60) }, p.chapters[0].revision)
  return p
})
const bookId = created.book.id

step = 'shelf-after-create'
await page.reload()
await page.waitForSelector('.book-card')

step = 'open-book'
await page.locator('.book-card').first().click()
await page.waitForSelector('.wz-book-tabs')
await page.waitForTimeout(2500)

for (const name of ['阅读', '大纲', '人物与设定', '灵感', '版本历史', '正文']) {
  step = 'tab:' + name
  await page.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(1500)
}

step = 'history-open'
await page.getByRole('button', { name: '版本历史', exact: true }).click()
await page.waitForTimeout(800)
await page.locator('.snapshot-row').first().click()
await page.waitForTimeout(1500)

step = 'back-to-write'
await page.getByRole('button', { name: '返回写作' }).click()
await page.waitForTimeout(2500)

step = 'type'
await page.locator('.cm-content').first().click()
await page.keyboard.type('打字测试')
await page.waitForTimeout(1500)

step = 'reload-in-write'
await page.reload()
await page.waitForTimeout(3000)

await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('done; root=' + root)
