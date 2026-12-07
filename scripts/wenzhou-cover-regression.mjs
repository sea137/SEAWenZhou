import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import path from 'node:path'
import fs from 'node:fs'
const root = path.resolve('../..'), test = path.join(root, 'work', 'cover-check-' + Date.now())
fs.mkdirSync(test, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(test, '作品') }; delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: path.join(root, 'work/electron-runtime/electron.exe'), args: [path.resolve('build-wenzhou-app'), '--user-data-dir=' + path.join(test, 'profile')], env })
try {
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: '我的书架', exact: true })).toBeVisible()
  await page.evaluate(async () => window.wenzhou.createBook({ title: '极斗', author: '海京', description: '', targetWords: 0 }))
  await page.reload()
  await expect(page.locator('.book-card .wz-cover')).toBeVisible()
  for (const width of [1440, 2048]) {
    await page.setViewportSize({ width, height: 1050 })
    const size = await page.locator('.book-card .wz-cover').boundingBox()
    console.log(JSON.stringify({ width, cover: size, ratio: size.width / size.height }))
    expect(size.width / size.height, '书架封面应保持约2:3比例').toBeGreaterThan(0.62)
    expect(size.width / size.height).toBeLessThan(0.73)
  }
} finally { await app.close() }
