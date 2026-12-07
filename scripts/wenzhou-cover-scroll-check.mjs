import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve('../..'), version = JSON.parse(fs.readFileSync('package.json')).version
const test = path.join(root, 'work', 'cover-scroll-' + Date.now()), screenshots = path.join(root, 'outputs', '海京文舟-' + version, '实际界面')
fs.mkdirSync(test, { recursive: true }); fs.mkdirSync(screenshots, { recursive: true })
const executable = process.env.WENZHOU_TEST_EXE || path.join(root, 'work', 'electron-runtime', 'electron.exe')
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(test, '资料', '作品') }; delete env.ELECTRON_RUN_AS_NODE
const result = { version, test, checks: [], errors: [] }; let app, page
const launch = async () => {
  app = await electron.launch({ executablePath: executable, args: [...(process.env.WENZHOU_TEST_EXE ? [] : [path.resolve('build-wenzhou-app')]), '--user-data-dir=' + path.join(test, 'profile')], env })
  page = await app.firstWindow(); page.on('pageerror', e => result.errors.push(e.message))
  await expect(page.getByRole('heading', { name: '我的书架', exact: true })).toBeVisible()
  const file = path.join(test, 'cover.png'); await page.screenshot({ path: file })
  await app.evaluate(({ dialog }, file) => {
    dialog.showMessageBox = async () => ({ response: 1 })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
}
const pass = name => { result.checks.push(name); console.log('PASS ' + name) }
try {
  await launch()
  await page.getByRole('button', { name: '新建作品', exact: true }).first().click()
  await page.getByLabel('作品名称', { exact: true }).fill('封面与滚动验收')
  await page.getByRole('button', { name: '创建并开始写作' }).click()
  await expect(page.locator('.cm-content')).toBeVisible()
  await page.getByRole('button', { name: '返回书架', exact: true }).click()
  await page.locator('.book-cover-area').hover()
  await page.getByRole('button', { name: '编辑封面 封面与滚动验收', exact: true }).click()
  await page.getByLabel('作品名称', { exact: true }).fill('雾港来信')
  await page.getByLabel('作者 / 笔名').fill('海京')
  await page.getByRole('button', { name: '封面配色 靛蓝' }).click()
  await page.screenshot({ path: path.join(screenshots, '01-编辑封面.png') })
  await page.getByRole('button', { name: '选择本地图片', exact: true }).click()
  await expect(page.locator('.cover-live-preview img')).toBeVisible()
  await page.getByLabel('图片显示方式').selectOption('cover')
  await page.getByRole('button', { name: '保存封面', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const item = await page.evaluate(async () => (await window.wenzhou.boot()).library[0])
  expect(item.cover.image).toMatch(/^data:image\/jpeg;base64,/); expect(item.cover.fit).toBe('cover'); expect(item.title).toBe('雾港来信')
  pass('书架常驻封面入口、配色和标题预览、本地图片导入保存')
  await app.close(); await launch()
  await expect(page.locator('.book-card .image-cover img')).toBeVisible()
  expect(await page.locator('.book-card img').evaluate(el => el.naturalWidth)).toBeGreaterThan(0)
  await page.getByRole('button', { name: '打开作品 雾港来信', exact: true }).click()
  await page.getByRole('button', { name: '编辑作品封面', exact: true }).click()
  await expect(page.getByLabel('图片显示方式')).toHaveValue('cover')
  await page.getByRole('button', { name: '恢复文字封面', exact: true }).click()
  await page.getByRole('button', { name: '保存封面', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.tree-cover-button .cover-frame')).toBeVisible()
  pass('重启图片保留、目录封面入口、恢复文字封面同步')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '石墨黑', exact: true }).click()
  await page.getByRole('button', { name: '返回写作', exact: true }).click()
  await page.locator('.cm-content').fill(Array.from({ length: 150 }, (_, i) => '第' + (i + 1) + '段：雾气沿着石阶缓缓涌上来，他终于听见了熟悉的钟声。').join('\n\n'))
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const scroll = page.locator('.manuscript-scroll')
  expect(await scroll.evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('auto')
  await scroll.evaluate(el => { el.scrollTop = 0 })
  await scroll.hover(); await page.mouse.wheel(0, 650)
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(100)
  await page.locator('.cm-content').click(); await page.keyboard.press('Control+End')
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(600)
  pass('长文滚轮与键盘滚动有效，正文保留细滚动条、轨道透明')
  await scroll.evaluate(el => { el.scrollTop = 0 })
  await page.screenshot({ path: path.join(screenshots, '02-无轨道正文.png') })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 720))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  expect(overflow).toBe(false)
  expect(result.errors).toEqual([]); pass('900×720 无窗口横向溢出且无渲染异常'); result.status = 'PASS'
} catch (error) { result.status = 'FAIL'; result.error = String(error); throw error }
finally { fs.writeFileSync(path.join(root, 'work', 'cover-scroll-latest.json'), JSON.stringify(result, null, 2)); await app?.close() }
