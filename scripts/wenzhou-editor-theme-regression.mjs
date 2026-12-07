import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve('../..'), test = path.join(root, 'work', 'editor-theme-' + Date.now()), screenshots = path.join(root, 'outputs', '海京文舟-' + JSON.parse(fs.readFileSync('package.json')).version, '实际界面')
fs.mkdirSync(test, { recursive: true }); fs.mkdirSync(screenshots, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(test, '作品') }; delete env.ELECTRON_RUN_AS_NODE
const packaged = process.env.WENZHOU_TEST_EXE
const app = await electron.launch({ executablePath: packaged || path.join(root, 'work/electron-runtime/electron.exe'), args: [...(packaged ? [] : [path.resolve('build-wenzhou-app')]), '--user-data-dir=' + path.join(test, 'profile')], env })
const result = { packaged: Boolean(packaged), samples: [], errors: [] }
try {
  const page = await app.firstWindow(); page.on('pageerror', e => result.errors.push(e.message)); await page.setViewportSize({ width: 1600, height: 950 })
  await expect(page.getByRole('heading', { name: '我的书架', exact: true })).toBeVisible()
  await page.evaluate(async () => { await window.wenzhou.createBook({ title: '编辑器配色验收', author: '', description: '', targetWords: 0 }); await window.wenzhou.preferences({ theme: 'night' }) })
  await page.reload(); await page.getByRole('button', { name: '打开作品 编辑器配色验收', exact: true }).click()
  const sample = () => page.evaluate(() => {
    const editor = document.querySelector('.cm-editor'), content = document.querySelector('.cm-content'), parent = document.querySelector('.wz-writing')
    const cs = getComputedStyle(editor), prose = getComputedStyle(content)
    let node = content, effective = 'rgb(255, 255, 255)'
    while (node) { const bg = getComputedStyle(node).backgroundColor; if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { effective = bg; break } node = node.parentElement }
    const colors = text => text.match(/[\d.]+/g).slice(0, 3).map(Number)
    const luminance = rgb => colors(rgb).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126,.7152,.0722][i], 0)
    const a = luminance(effective), b = luminance(prose.color)
    const view = content.cmTile?.root?.view
    return { theme: document.querySelector('.wz-app').dataset.theme, editor: cs.backgroundColor, paper: getComputedStyle(parent).backgroundColor, effective, color: prose.color, contrast: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), dark: view ? view.state.facet(view.constructor.darkTheme) : null }
  })
  const check = async () => { const value = await sample(); result.samples.push(value); console.log(JSON.stringify(value)); expect(value.effective, '正文背景应与当前纸张颜色一致').toBe(value.paper); expect(value.contrast, '正文必须清晰可读').toBeGreaterThanOrEqual(4.5); expect(value.dark).toBe(['night','graphite','plum'].includes(value.theme)) }
  await page.screenshot({ path: path.join(test, 'initial.png') })
  await check()
  for (const name of ['石墨黑','暮紫','纸白','极简白','护眼','暖砂','雾蓝','墨夜']) {
    await page.getByRole('button', { name: '设置', exact: true }).click(); await page.getByRole('button', { name, exact: true }).click(); await page.getByRole('button', { name: '返回写作', exact: true }).click()
    await check()
    await page.locator('.cm-content').fill('深色与浅色主题下，这段中文都应该清晰可读。')
    await page.getByRole('button', { name: '保存', exact: true }).click(); await check()
    if (name === '墨夜' || name === '纸白') await page.screenshot({ path: path.join(screenshots, name + '-正文.png') })
    await page.locator('.cm-content').fill(''); await page.getByRole('button', { name: '保存', exact: true }).click()
  }
  await page.getByRole('button', { name: '设置', exact: true }).click(); await page.getByRole('checkbox', { name: /跟随系统明暗/ }).check(); await page.getByRole('button', { name: '返回写作', exact: true }).click()
  await page.locator('.cm-content').fill('切换系统明暗时，保留这段文字。')
  await page.emulateMedia({ colorScheme: 'dark' }); await expect(page.locator('.wz-app')).toHaveAttribute('data-theme', 'graphite'); await check()
  await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('.wz-app')).toHaveAttribute('data-theme', 'pure'); await check()
  await expect(page.locator('.cm-content')).toContainText('保留这段文字')
  await page.emulateMedia({ colorScheme: 'dark' }); await expect(page.locator('.wz-app')).toHaveAttribute('data-theme', 'graphite'); await check()
  await page.locator('.cm-content').click(); await page.keyboard.press('Control+f'); await expect(page.locator('.cm-panel.cm-search')).toBeVisible()
  const search = await page.locator('.cm-panel.cm-search').evaluate(el => ({ background: getComputedStyle(el).backgroundColor, parent: getComputedStyle(el.parentElement).backgroundColor, color: getComputedStyle(el).color }))
  expect(search.parent).not.toBe('rgb(255, 255, 255)'); result.searchPanel = search
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: '保存', exact: true }).click()
  expect(result.errors).toEqual([]); result.result = 'PASS'
} catch (error) { result.result = 'FAIL'; result.error = String(error); throw error }
finally { fs.writeFileSync(path.join(root, 'work', 'editor-theme-latest.json'), JSON.stringify({ ...result, testRoot: test }, null, 2)); await app.close() }
