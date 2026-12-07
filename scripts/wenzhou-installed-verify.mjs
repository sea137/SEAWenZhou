import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'

// Verifies the INSTALLED program at E:/ArtCraft/海京文舟/软件 against a throwaway profile + library,
// so the real works, API keys and preferences are never touched.
const exe = process.env.WENZHOU_TEST_EXE
if (!exe) { console.error('WENZHOU_TEST_EXE is required'); process.exit(2) }
const root = path.resolve('../installed-verify-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
// ELECTRON_RUN_AS_NODE must not leak in, or the packaged exe runs as plain Node and exits at once.
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const errors = [], results = []
const note = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : '')) }
const historyCount = () => page.evaluate(async ([b, c]) => (await window.wenzhou.history(b, c)).length, [bookId, chapterId])
// Destructive actions ask through the app's own in-page confirmation modal (not a native dialog).
const acceptConfirm = async () => {
  const modal = page.locator('.confirmation-content')
  await expect(modal).toBeVisible()
  await modal.getByRole('button', { name: '确认继续' }).click()
  await expect(modal).toBeHidden()
}

let app, page, bookId, chapterId
try {
  app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
  page = await app.firstWindow()
  page.setDefaultTimeout(20000)
  page.on('pageerror', e => errors.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(1500, 980); w.showInactive() })
  await page.waitForSelector('.wz-shelf')
  note('安装后的程序能启动并进入书架', true)

  const created = await page.evaluate(async () => {
    const p = await window.wenzhou.createBook({ title: '安装验收', author: '验收', description: '', targetWords: 0 })
    const c = p.chapters[0]
    await window.wenzhou.saveChapter(p.book.id, { ...c, title: '第一章', body: '第一版正文。'.repeat(40) }, c.revision)
    return p
  })
  bookId = created.book.id; chapterId = created.chapters[0].id
  note('能新建作品并写入正文', !!bookId)

  // the shelf list is loaded once at start, so refresh it after creating through the API
  await page.reload()
  await page.waitForSelector('.wz-shelf')
  await expect(page.locator('.book-card').first()).toBeVisible()
  await page.locator('.book-card').first().click()
  await page.waitForSelector('.wz-book-tabs')
  note('从书架打开作品', true)

  // ---------- ① 快照管理与删除 ----------
  await page.getByRole('button', { name: '版本历史' }).click()
  await expect(page.getByRole('button', { name: '创建快照' })).toBeVisible()
  note('进入「版本历史」页', true)
  await page.getByRole('button', { name: '创建快照' }).click()
  await page.waitForTimeout(700)
  const afterCreate = await historyCount()
  note('历史页可创建手动快照', afterCreate >= 1, `快照数=${afterCreate}`)

  await page.getByRole('button', { name: '管理快照' }).click()
  await expect(page.locator('.snapshot-manage')).toBeVisible()
  const rows = page.locator('.snapshot-row.selectable')
  const rowCount = await rows.count()
  note('「管理快照」面板出现并列出快照', rowCount === afterCreate, `可勾选行数=${rowCount}`)

  await rows.first().locator('input[type=checkbox]').check()
  await expect(page.getByRole('button', { name: '删除所选（1）' })).toBeVisible()
  await page.getByRole('button', { name: '删除所选（1）' }).click()
  await acceptConfirm()
  await page.waitForTimeout(600)
  const left = await historyCount()
  note('勾选后删除所选快照', left === rowCount - 1, `删除前=${rowCount} 删除后=${left}`)

  await page.getByRole('button', { name: '全选' }).click()
  await expect(page.getByRole('button', { name: `删除所选（${left}）` })).toBeVisible()
  await page.getByRole('button', { name: '取消全选' }).click()
  await expect(page.getByRole('button', { name: '删除所选' })).toBeDisabled()
  note('全选 / 取消全选联动「删除所选」', true)

  for (const extra of ['第二版。', '第三版。']) {
    await page.evaluate(async ([b, c, t]) => {
      const ch = (await window.wenzhou.openBook(b)).chapters.find(x => x.id === c)
      await window.wenzhou.saveChapter(b, { ...ch, body: ch.body + t }, ch.revision)
      await window.wenzhou.snapshot(b, c)
    }, [bookId, chapterId, extra])
  }
  // snapshots written behind the UI do not refresh the open list, so come back to the page to see them
  await page.reload()
  await page.waitForSelector('.book-card')
  await page.locator('.book-card').first().click()
  await page.waitForSelector('.wz-book-tabs')
  await page.getByRole('button', { name: '版本历史' }).click()
  await page.getByRole('button', { name: '管理快照' }).click()
  const beforeKeep = await historyCount()
  await expect(page.locator('.snapshot-row.selectable')).toHaveCount(beforeKeep)
  await page.locator('.snapshot-keep input').fill('1')
  await page.getByRole('button', { name: '清理较早的快照' }).click()
  await acceptConfirm()
  await page.waitForTimeout(600)
  const afterKeep = await historyCount()
  note('「只保留最近 N 份」生效', beforeKeep > 1 && afterKeep === 1, `清理前=${beforeKeep} 清理后=${afterKeep}`)

  const body = await page.evaluate(async ([b, c]) => (await window.wenzhou.openBook(b)).chapters.find(x => x.id === c).body, [bookId, chapterId])
  note('删除快照不影响当前正文', body.length > 20, `正文字数=${body.length}`)

  const prefs = await page.evaluate(async () => (await window.wenzhou.boot()).preferences)
  note('保留上限设置项存在', typeof prefs.snapshotLimit === 'number', `默认=${prefs.snapshotLimit}`)
  const set = await page.evaluate(async () => (await window.wenzhou.preferences({ snapshotLimit: 2 })).snapshotLimit)
  note('保留上限可修改并写盘', set === 2, `写入后=${set}`)

  // ---------- ② 关系类型筛选：按住 Alt 划过连续切换 ----------
  await page.evaluate(async id => {
    const mk = name => ({ id: crypto.randomUUID(), name, role: '', age: '', identity: '', goal: '', conflict: '', habits: '', confirmed: '', tentative: '', relations: '' })
    const a = mk('翠翠'), b = mk('祖父')
    await window.wenzhou.mutateBook(id, { kind: 'person', person: a })
    await window.wenzhou.mutateBook(id, { kind: 'person', person: b })
    await window.wenzhou.mutateBook(id, { kind: 'relationship', relationship: { id: crypto.randomUUID(), from: a.id, to: b.id, label: '祖孙', kind: 'family' } })
  }, bookId)
  await page.reload()
  await page.waitForSelector('.book-card')
  await page.locator('.book-card').first().click()
  await page.waitForSelector('.wz-book-tabs')
  await page.getByRole('button', { name: '人物与设定' }).click()
  await page.getByRole('button', { name: '人物关系网', exact: true }).click()
  const bar = page.locator('.graph-kind-filters')
  await expect(bar).toBeVisible()
  const hint = (await bar.innerText()).replace(/\s+/g, ' ')
  note('筛选栏带「按住 Alt 划过」提示', hint.includes('按住 Alt 划过'), hint.slice(-40))
  const chips = bar.locator('button')
  const chipCount = await chips.count()
  const title = await chips.first().getAttribute('title')
  note('筛选按钮悬停提示说明划过切换', (title || '').includes('按住 Alt 划过'), title || '')

  const pressed = () => chips.evaluateAll(els => els.map(e => e.getAttribute('aria-pressed')))
  const before = await pressed()
  // rest the pointer outside the chips first: a chip the pointer already sits on when Alt goes down must not flip
  const boxes = []
  for (let i = 0; i < Math.min(4, chipCount); i++) boxes.push(await chips.nth(i).boundingBox())
  await page.mouse.move(boxes[0].x - 60, boxes[0].y + boxes[0].height + 40)
  await page.keyboard.down('Alt')
  await page.mouse.move(boxes[0].x - 20, boxes[0].y + boxes[0].height / 2, { steps: 4 })
  for (const b of boxes) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.keyboard.up('Alt')
  await page.waitForTimeout(400)
  const after = await pressed()
  const flipped = before.slice(0, boxes.length).filter((v, i) => v !== after[i]).length
  note('按住 Alt 划过连续切换筛选', flipped === boxes.length, `划过 ${boxes.length} 个，切换 ${flipped} 个`)

  // a plain click still toggles once, with no Alt held
  const clickBefore = await pressed()
  await chips.nth(0).click()
  await page.waitForTimeout(200)
  const clickAfter = await pressed()
  note('不按 Alt 时普通点击只切换一次', clickBefore.filter((v, i) => v !== clickAfter[i]).length === 1)

  // without Alt, merely sweeping over the chips changes nothing
  const idleBefore = await pressed()
  await page.mouse.move(boxes[0].x - 60, boxes[0].y + boxes[0].height + 40)
  for (const b of boxes) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.waitForTimeout(300)
  const idleAfter = await pressed()
  note('不按 Alt 划过不会误触切换', idleBefore.every((v, i) => v === idleAfter[i]))
} catch (error) {
  errors.push('script: ' + (error && error.message ? error.message : String(error)))
  note('验收流程未中断', false, errors[errors.length - 1].split('\n')[0])
} finally {
  if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
}

const pass = results.length > 0 && results.every(r => r.ok) && errors.length === 0
console.log('\npage errors: ' + (errors.length ? JSON.stringify(errors, null, 1) : 'none'))
console.log('RESULT: ' + (pass ? 'PASS' : 'FAIL'))
fs.writeFileSync(path.join(root, 'report.json'), JSON.stringify({ exe, root, results, errors, result: pass ? 'PASS' : 'FAIL' }, null, 2))
console.log('report: ' + path.join(root, 'report.json'))
process.exit(pass ? 0 : 1)
