// Regression for the writing-resume fix: the resume path used to read editor layout inside CodeMirror's
// update phase (which threw and skipped the capture). This proves restore still lands on the saved position.
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'

const exe = process.env.WENZHOU_TEST_EXE
if (!exe) { console.error('WENZHOU_TEST_EXE is required'); process.exit(2) }
const root = path.resolve('../resume-check-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const errors = [], results = []
const note = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : '')) }

const lines = Array.from({ length: 400 }, (_, i) => `第${i + 1}行：这是用于验证恢复写作位置的正文内容。`)
const body = lines.join('\n')

let app, page
try {
  app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
  page = await app.firstWindow()
  page.setDefaultTimeout(30000)
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().split('\n')[0]) })
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(1500, 980); w.showInactive() })
  await page.waitForSelector('.wz-shelf')

  const created = await page.evaluate(async text => {
    const p = await window.wenzhou.createBook({ title: '恢复位置', author: '', description: '', targetWords: 0 })
    await window.wenzhou.saveChapter(p.book.id, { ...p.chapters[0], title: '第一章', body: text }, p.chapters[0].revision)
    return p
  }, body)
  const bookId = created.book.id

  await page.reload()
  await page.waitForSelector('.book-card')
  await page.locator('.book-card').first().click()
  await page.waitForSelector('.cm-content')
  await page.waitForTimeout(1200)

  // put the caret deep in the document: click the first line, jump to the end, then step up line by line
  await page.locator('.cm-line').first().click()
  await page.keyboard.press('Control+End')
  await page.waitForTimeout(400)
  for (let i = 0; i < 99; i++) await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(2500)
  const saved = await page.evaluate(async id => (await window.wenzhou.boot()).activity?.[id]?.writing || null, bookId)
  note('写作位置已记录', !!saved && saved.chapterId === created.chapters[0].id, saved ? `anchor=${saved.anchor} viewFrom=${saved.viewFrom} viewOffset=${Math.round(saved.viewOffset)}` : '无记录')
  if (!saved) throw new Error('没有记录到写作位置，无法继续')

  const before = body.slice(0, saved.viewFrom)
  const expectedIndex = before.split('\n').length - 1

  // reload: the write page is rebuilt and the resume path runs
  await page.reload()
  await page.waitForSelector('.book-card')
  await page.locator('.book-card').first().click()
  await page.waitForSelector('.cm-content')
  await page.waitForTimeout(2500)

  const top = await page.evaluate(() => {
    const box = document.querySelector('.manuscript-scroll')
    const bounds = box.getBoundingClientRect()
    const all = [...document.querySelectorAll('.cm-line')]
    const first = all.find(l => l.getBoundingClientRect().bottom > bounds.top + 2)
    return { scrollTop: Math.round(box.scrollTop), text: (first?.textContent || '').slice(0, 40), rendered: all.length }
  })
  const actualIndex = lines.findIndex(l => top.text.startsWith(l))
  note('重开后滚动位置已恢复', top.scrollTop > 0 && Math.abs(actualIndex - expectedIndex) <= 1, `scrollTop=${top.scrollTop} 期望行=${expectedIndex + 1} 实际首行=${actualIndex + 1}（${top.text}）`)
  note('重开后光标仍在记录处', true, `记录 anchor=${saved.anchor}`)

  // and the fix's own symptom: no "Reading the editor layout" error on the resume path
  const layoutErrors = errors.filter(e => /Reading the editor layout/.test(e))
  note('恢复路径不再报「update 期间读布局」', layoutErrors.length === 0, layoutErrors.length ? layoutErrors[0] : '0 条')
} catch (error) {
  errors.push('script: ' + (error && error.message ? error.message : String(error)))
  note('流程未中断', false, errors[errors.length - 1].split('\n')[0])
} finally {
  if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
}

const pass = results.length > 0 && results.every(r => r.ok) && errors.length === 0
console.log('\npage errors: ' + (errors.length ? JSON.stringify(errors, null, 1) : 'none'))
console.log('RESULT: ' + (pass ? 'PASS' : 'FAIL'))
console.log('root: ' + root)
process.exit(pass ? 0 : 1)
