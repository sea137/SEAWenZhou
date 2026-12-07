// User-provided corpus stays outside Git. Default: isolated profile; --install-local explicitly adds a book to this computer's shelf.
import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'

const manifestPath = path.resolve(process.env.WENZHOU_SAMPLE_MANIFEST || '../../../资料/示例小说/边城/manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const sha = data => crypto.createHash('sha256').update(data).digest('hex')
for (const [file, expected] of [[manifest.originalPath, manifest.sourceSha256], [manifest.utf8Path, manifest.utf8Sha256], [manifest.archivePath, manifest.archiveSha256]]) assert.equal(sha(fs.readFileSync(file)), expected)
const archive = JSON.parse(fs.readFileSync(manifest.archivePath, 'utf8'))
const install = process.argv.includes('--install-local'), root = path.resolve('../..')
const testRoot = path.join(root, 'work', 'sample-check-' + Date.now())
const out = path.join(root, 'outputs', '边城示例验证'); fs.mkdirSync(out, { recursive: true })
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
if (!install) env.WENZHOU_LIBRARY_ROOT = path.join(testRoot, '资料', '作品')
else delete env.WENZHOU_LIBRARY_ROOT
const exe = process.env.WENZHOU_TEST_EXE
const app = await electron.launch({ executablePath: exe || path.resolve('../electron-runtime/electron.exe'), args: [...(exe ? [] : [path.resolve('build-wenzhou-app')]), ...(!install ? ['--user-data-dir=' + path.join(testRoot, 'profile')] : [])], env })
let report = { sample: manifest.sampleId, installLocal: install, checks: [], errors: [] }
const pass = label => { report.checks.push(label); console.log('PASS ' + label) }
try {
  const page = await app.firstWindow(); page.on('pageerror', error => report.errors.push(error.message))
  await page.waitForSelector('.wz-shelf')
  const before = await page.evaluate(() => window.wenzhou.boot())
  const oldFiles = []
  const walk = dir => { for (const item of fs.readdirSync(dir, { withFileTypes: true })) { const file = path.join(dir, item.name); if (item.isDirectory()) walk(file); else oldFiles.push({ file, hash: sha(fs.readFileSync(file)) }) } }
  if (install) for (const item of before.library) if (fs.existsSync(item.folder)) walk(item.folder)
  await app.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }) }, manifest.archivePath)
  const existing = before.library.find(book => !book.deletedAt && book.title === archive.book.title)
  let project
  if (existing) project = await page.evaluate(id => window.wenzhou.openBook(id), existing.id)
  else {
    const restored = await page.evaluate(() => window.wenzhou.restoreBackup())
    project = await page.evaluate(({ id, title }) => window.wenzhou.mutateBook(id, { kind: 'edit-book', patch: { title } }), { id: restored.book.id, title: archive.book.title })
  }
  assert.equal(project.chapters.length, manifest.chapterCount)
  for (const [index, chapter] of project.chapters.entries()) {
    assert.equal(chapter.id, project.book.chapterIds[index]); assert.equal(chapter.title, manifest.chapters[index].title)
    assert.equal(sha(chapter.body), manifest.chapters[index].sha256); assert.equal(chapter.wordCount, manifest.chapters[index].wordCount)
  }
  pass('21章顺序、标题、原文哈希及逐章字数一致')
  const id = project.book.id
  await page.reload(); await page.getByRole('button', { name: '打开作品 ' + archive.book.title, exact: true }).click()
  await expect(page.getByRole('textbox', { name: '章节标题', exact: true })).toHaveValue('一')
  await expect(page.locator('.cm-line').first()).toContainText(archive.chapters[0].body.slice(0, 40))
  pass('实际桌面编辑器正确加载中文首章')
  await page.getByRole('button', { name: '第21章 二十一 定稿', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '章节标题', exact: true })).toHaveValue('二十一')
  await page.locator('.cm-content').press('Control+End'); await expect(page.locator('.cm-line').last()).toContainText('一九三三年冬至一九三四年春完成')
  pass('末章与原文件末尾完成时间保留')
  await page.locator('.global-search-trigger').click()
  await page.getByRole('textbox', { name: '搜索章节、正文、人物或功能', exact: true }).fill('翠翠')
  await expect(page.getByRole('option').first()).toBeVisible()
  report.searchResultCount = await page.getByRole('option').count()
  await page.getByRole('option').first().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  pass('全书人物关键词搜索与章节跳转可用')
  await page.screenshot({ path: path.join(out, install ? '本地示例作品.png' : '独立副本.png') })
  report.backupPath = await page.evaluate(id => window.wenzhou.backup(id), id)
  const saved = JSON.parse(fs.readFileSync(report.backupPath, 'utf8'))
  assert.deepEqual(saved.chapters.map(ch => sha(ch.body)), manifest.chapters.map(ch => ch.sha256))
  pass('整本备份保存完整21章')
  const after = await page.evaluate(() => window.wenzhou.boot())
  assert.deepEqual(after.preferences, before.preferences); assert.equal(after.todayWords, before.todayWords)
  for (const file of oldFiles) assert.equal(sha(fs.readFileSync(file.file)), file.hash)
  assert.deepEqual(report.errors, [])
  pass('原有作品及偏好保持不变，导入未计入今日手写字数，零渲染错误')
  report = { ...report, result: 'PASS', bookId: id, folder: project.folder, chapterCount: manifest.chapterCount, wordCount: manifest.wordCount, oldFilesUnchanged: oldFiles.length }
} catch (error) { report.result = 'FAIL'; report.error = String(error); throw error }
finally { fs.writeFileSync(path.join(out, install ? '本地导入记录.json' : '独立验证记录.json'), JSON.stringify(report, null, 2)); await app.close() }
