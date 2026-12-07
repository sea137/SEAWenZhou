import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const workspace = path.resolve('../..'), root = path.join(workspace, 'work', 'wenzhou-close-check-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, '文舟', '作品')
fs.mkdirSync(root, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }; delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: path.join(workspace, 'work', 'electron-runtime', 'electron.exe'), args: [path.resolve('build-wenzhou-app'), '--user-data-dir=' + profile], env })
try {
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: '我的书架' })).toBeVisible()
  const project = await page.evaluate(() => window.wenzhou.createBook({ title: '关闭回归', author: '测试', description: '', targetWords: 0 }))
  await page.reload()
  await page.getByRole('button', { name: '打开作品 关闭回归', exact: true }).click()
  const boot = await page.evaluate(() => window.wenzhou.boot())
  // Hold only the secondary shelf refresh; chapter saving continues through the real filesystem implementation.
  await app.evaluate(({ ipcMain }, data) => {
    ipcMain.removeHandler('wz:boot')
    globalThis.__wzCloseProbeHeld = false
    ipcMain.handle('wz:boot', () => new Promise(resolve => { globalThis.__wzCloseProbeHeld = true; globalThis.__wzCloseProbeRelease = () => resolve(data) }))
  }, boot)
  await page.locator('.cm-content').fill('第一笔编辑。')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => app.evaluate(() => globalThis.__wzCloseProbeHeld)).toBe(true)
  await page.locator('.cm-content').fill('第一笔编辑。\n等待书架刷新时新增的文字。')
  await expect(page.getByText('有修改，等待保存…', { exact: true })).toBeVisible()
  const exited = new Promise(resolve => app.process().once('exit', resolve))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await app.evaluate(() => { globalThis.__wzCloseProbeRelease(); globalThis.__wzCloseProbeHeld = false })
  // A second shelf refresh from a correctly drained save must not remain deliberately blocked by this fixture.
  try { await app.evaluate(({ ipcMain }, data) => { ipcMain.removeHandler('wz:boot'); ipcMain.handle('wz:boot', () => data) }, boot) } catch {}
  await exited
  const chapter = JSON.parse(fs.readFileSync(path.join(project.folder, 'chapters', project.chapters[0].id + '.json'), 'utf8'))
  const passed = chapter.body.includes('等待书架刷新时新增的文字。')
  const result = { result: passed ? 'PASS' : 'FAIL', testRoot: root, savedBody: chapter.body, expectedLastEdit: '等待书架刷新时新增的文字。' }
  fs.writeFileSync(path.join(workspace, 'work', 'wenzhou-close-regression.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
  expect(passed).toBe(true)
} finally { await app.close() }
