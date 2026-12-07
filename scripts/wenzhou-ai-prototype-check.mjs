import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve('../..'), output = path.join(root, 'outputs', 'AI辅助-设计草图')
const test = path.join(root, 'work', 'ai-prototype-' + Date.now()); fs.mkdirSync(test, { recursive: true }); fs.mkdirSync(output, { recursive: true })
const source = path.resolve('docs/ai-assistant-prototype.html'); fs.copyFileSync(source, path.join(output, 'AI辅助-交互草图.html'))
const boot = path.join(test, 'main.cjs')
fs.writeFileSync(boot, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(path.join(test, 'profile'))});app.whenReady().then(()=>{const w=new BrowserWindow({width:1440,height:1030,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});w.setMenu(null);w.loadFile(${JSON.stringify(source)})});app.on('window-all-closed',()=>app.quit());`)
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: path.join(root, 'work', 'electron-runtime', 'electron.exe'), args: [boot], env })
const page = await app.firstWindow(), errors = []; page.on('pageerror', e => errors.push(e.message))
try {
  await expect(page.locator('#writing')).toBeVisible()
  await page.screenshot({ path: path.join(output, '01-选文与伴写.png'), fullPage: true })
  await page.locator('[data-task="扩写"]').click(); await expect(page.locator('#task-name')).toHaveText('扩写选文')
  await page.locator('[data-prompt]').nth(1).click(); await expect(page.locator('#instruction')).toHaveValue(/增加细节/)
  await page.locator('#generate').click(); await expect(page.locator('#compare')).toBeVisible()
  await page.screenshot({ path: path.join(output, '02-对比与采纳.png'), fullPage: true })
  await page.locator('#accept').click(); await expect(page.locator('#demo-passage')).toHaveText(/静静躺着/)
  await page.locator('[data-view="models"]').click()
  await page.screenshot({ path: path.join(output, '03-模型与连接.png'), fullPage: true })
  await page.locator('#login-tab').click(); await expect(page.locator('#login-form')).toBeVisible()
  await page.screenshot({ path: path.join(output, '04-网页登录预留.png'), fullPage: true })
  await page.locator('#api-tab').click(); await page.locator('#test-connection').click(); await expect(page.locator('#connection-status')).toContainText('未发起网络请求')
  for (const size of [[1024,1000],[736,1000],[390,900]]) {
    await app.evaluate(({ BrowserWindow }, [width,height]) => BrowserWindow.getAllWindows()[0].setSize(width,height), size)
    for (const id of ['writing','compare','models']) {
      await page.locator('[data-view="'+id+'"]').click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
  }
  expect(errors).toEqual([])
  fs.writeFileSync(path.join(output, '草图验证.json'), JSON.stringify({ status: 'PASS', checks: ['三页切换','选文任务与指令','对比采纳示例','登录方案预留','不请求网络','1024/736/390宽度无横向溢出'], errors }, null, 2))
  console.log('PASS AI prototype interactions and responsive layouts')
} finally { await app.close() }
