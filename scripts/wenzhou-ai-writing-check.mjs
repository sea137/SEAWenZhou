import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'

const root = fs.mkdtempSync(path.resolve('../ai-writing-check-'))
const profile = path.join(root, 'profile')
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(root, 'books') }
delete env.ELECTRON_RUN_AS_NODE
const requested = []
const server = http.createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  requested.push({ response, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
const original = '林望走向渡口。\n\n风里还留着潮气。'
const rewrite = '林望沿石阶走向渡口。'
const draftText = '黎明前，旧船已经系在芦苇边。'
const results = []
const errors = []
let app
let page
let project
let failure

const reply = (index, text) => {
  const { response } = requested[index]
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ model: 'wenzhou-local-mock', choices: [{ message: { content: text }, finish_reason: 'stop' }] }))
}

async function launch() {
  app = await electron.launch({
    executablePath: process.env.WENZHOU_TEST_EXE || path.resolve('../electron-runtime/electron.exe'),
    args: [...(process.env.WENZHOU_TEST_EXE ? [] : [path.resolve('build-wenzhou-app')]), '--user-data-dir=' + profile],
    env,
  })
  page = await app.firstWindow()
  page.setDefaultTimeout(12_000)
  page.on('pageerror', error => errors.push(error.message))
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    window.setContentSize(1380, 900)
    window.showInactive()
  })
  await page.waitForSelector('.wz-shelf')
}

const button = name => page.getByRole('button', { name, exact: true })
const row = chapter => page.locator('.chapter-row[data-chapter-id="' + chapter.id + '"]')
const recordDialog = () => page.getByRole('dialog', { name: 'AI 生成记录' })
const record = index => recordDialog().locator('.ai-journal-row').nth(index)
const persisted = async chapterId => (await page.evaluate(id => window.wenzhou.openBook(id), project.book.id)).chapters.find(chapter => chapter.id === chapterId).body
const selectFirstLine = async () => {
  await page.locator('.manuscript-scroll .cm-content').click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Shift+End')
}
const openBook = async () => {
  await button('打开作品 渡口试写').click()
  await expect(page.locator('.wz-writing')).toBeVisible()
}

try {
  await launch()
  project = await page.evaluate(async ({ original, baseUrl }) => {
    await window.wenzhou.aiSave({
      id: crypto.randomUUID(), name: '本机模拟文本服务', provider: 'custom', baseUrl,
      model: 'wenzhou-local-mock', maxTokens: 1024, apiKey: 'local-fixture',
    })
    const p = await window.wenzhou.createBook({ title: '渡口试写', author: '测试', description: '', targetWords: 0 })
    const first = p.chapters[0]
    await window.wenzhou.saveChapter(p.book.id, { ...first, title: '渡口', body: original, status: 'final' }, first.revision)
    const next = await window.wenzhou.mutateBook(p.book.id, { kind: 'add-chapter', title: '黎明前的旧船', volumeId: first.volumeId })
    return window.wenzhou.mutateBook(p.book.id, {
      kind: 'scene',
      scene: { id: crypto.randomUUID(), chapterId: next.chapters[1].id, title: '芦苇边的旧船', summary: '林望沿芦苇寻找失踪的渡船。', pov: '林望', place: '渡口', time: '黎明前', conflict: '撑杆遗落在岸边' },
    })
  }, { original, baseUrl })
  const [first, second] = project.chapters
  await page.evaluate(() => window.wenzhou.preferences({ theme: 'graphite' }))
  await page.reload()
  await openBook()
  await expect(page.locator('.wz-app')).toHaveAttribute('data-theme', 'graphite')
  await expect(page.locator('.chapter-tree-actions')).toContainText('新建章节')
  await button('管理章节').click()
  await page.getByRole('checkbox', { name: '选择章节 渡口' }).check()
  await expect(page.locator('.chapter-management-bar')).toContainText('已选 1 章')
  await button('完成整理').click()
  await button('分卷操作 第一卷').click()
  await expect(page.getByRole('menuitem', { name: '重命名分卷' })).toBeVisible()
  await page.keyboard.press('Escape')
  const dragFrom = await row(second).boundingBox()
  const dragTo = await row(first).boundingBox()
  assert.ok(dragFrom && dragTo)
  await page.mouse.move(dragFrom.x + 58, dragFrom.y + 14)
  await page.mouse.down()
  await page.mouse.move(dragFrom.x + 72, dragFrom.y + 14, { steps: 4 })
  await page.mouse.move(dragTo.x + 34, dragTo.y + 8, { steps: 10 })
  await page.mouse.move(dragTo.x + 36, dragTo.y + 8)
  await page.mouse.up()
  const chapterOrder = () => page.evaluate(async id => (await window.wenzhou.openBook(id)).book.chapterIds, project.book.id)
  await expect.poll(chapterOrder).toEqual([second.id, first.id])
  await button('撤销章节整理').click()
  await expect.poll(chapterOrder).toEqual([first.id, second.id])
  await row(first).click()
  await page.locator('.wz-writing-contents').screenshot({ path: path.join(root, '章目录-深色.png') })
  results.push('新版章目录的卷操作、多选、拖动排序与撤销可用')

  await selectFirstLine()
  await expect(button('AI 润色')).toBeVisible()
  await expect(button('标记选文')).toBeHidden()
  await page.screenshot({ path: path.join(root, '选文快捷操作.png') })
  await button('标注工具').click()
  await expect(button('标记选文')).toBeVisible()
  await button('标注工具').click()
  await expect(button('标记选文')).toBeHidden()
  await button('更多 AI 操作').click()
  await expect(page.getByRole('group', { name: '写作任务' })).toBeVisible()
  await page.locator('.ai-composer-options summary').filter({ hasText: '预览发送内容' }).click()
  await expect(page.locator('.ai-compose-disclosure pre')).toContainText('林望走向渡口。')
  await page.screenshot({ path: path.join(root, '写作任务-发送预览.png') })
  await button('关闭写作助手').click()
  await selectFirstLine()
  await button('AI 润色').click()
  await expect.poll(() => requested.length).toBe(1)
  const sent = requested[0].body.messages[1].content
  assert.ok(sent.includes('林望走向渡口。'))
  assert.ok(!sent.includes('风里还留着潮气。'))
  await row(second).click()
  await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue(second.title)
  await button('AI 生成记录').click()
  await expect(recordDialog().getByText('生成在后台进行，可以继续写作或切换章节。')).toBeVisible()
  await expect(recordDialog()).toHaveAttribute('aria-modal', 'false')
  await button('仅本章').click()
  await expect(recordDialog().locator('.ai-journal-row')).toHaveCount(0)
  await button('仅本章').click()
  await recordDialog().getByRole('button', { name: /^进行中/ }).click()
  await expect(record(0)).toContainText('生成中')
  await page.locator('.cm-content').click()
  await page.keyboard.insertText('临时试写。')
  await expect(page.locator('.cm-content')).toContainText('临时试写。')
  await expect(recordDialog()).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect.poll(() => persisted(second.id)).toBe('')
  await button('AI 生成记录').click()
  await expect(recordDialog()).toHaveCount(0)
  reply(0, rewrite)
  await expect(button('AI 生成记录')).toContainText('待采纳')
  await button('AI 生成记录').click()
  await expect(recordDialog().getByText(rewrite)).toBeVisible()
  await page.screenshot({ path: path.join(root, '生成记录.png') })
  await button('在正文中对照').click()
  await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue(first.title)
  await expect(page.locator('.manuscript .cm-ai-insert').first()).toBeVisible()
  assert.equal(await persisted(first.id), original)
  await page.screenshot({ path: path.join(root, '正文行内对照.png') })
  await button('宽屏对照').click()
  const compare = page.getByRole('dialog', { name: 'AI 修改对照' })
  await expect(compare).toBeVisible()
  await compare.getByRole('checkbox', { name: '同步滚动版本比较' }).uncheck()
  await expect(compare.getByText('独立滚动')).toBeVisible()
  await page.keyboard.press('Escape')
  await button('替换选文').click()
  await expect.poll(() => persisted(first.id)).toBe(rewrite + '\n\n风里还留着潮气。')
  const snapshots = await page.evaluate(({ book, id }) => window.wenzhou.history(book, id), { book: project.book.id, id: first.id })
  assert.ok(snapshots.some(snapshot => snapshot.body === original))
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+z')
  await expect.poll(() => persisted(first.id)).toBe(original)
  results.push('快捷润色仅发送选文，切章继续生成，建议可行内或宽屏对照，采纳有快照且可撤销')

  await row(second).click()
  await page.locator('.navigation-items [data-tab-id="outline"]').click()
  await button('按大纲写草稿').click()
  const writing = page.getByRole('dialog', { name: '按大纲写草稿' })
  await expect(writing).toBeVisible()
  await expect(writing.getByRole('region', { name: '本章大纲预览' })).toContainText('撑杆遗落在岸边')
  await page.screenshot({ path: path.join(root, '大纲与生成设置.png') })
  await button('生成本章草稿').click()
  await expect.poll(() => requested.length).toBe(2)
  const context = requested[1].body.messages[1].content
  assert.ok(context.includes('林望沿芦苇寻找失踪的渡船。'))
  assert.ok(context.includes('冲突与转折：撑杆遗落在岸边'))
  assert.ok(!context.includes('风里还留着潮气。'))
  await expect(writing).toHaveCount(0)
  reply(1, draftText)
  await expect(button('AI 生成记录')).toContainText('待采纳')
  assert.equal(await persisted(second.id), '')
  await app.evaluate(({ app: electronApp }) => electronApp.exit(0))
  await launch()
  await openBook()
  await button('AI 生成记录').click()
  await expect(recordDialog().getByText(draftText)).toBeVisible()
  await button('在正文中对照').click()
  await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue(second.title)
  await button('采纳草稿').click()
  await expect.poll(() => persisted(second.id)).toBe(draftText)
  results.push('按真实场景和冲突发起草稿，重启可找回，确认后写入本章')

  await row(first).click()
  await selectFirstLine()
  await button('AI 校对').click()
  await expect.poll(() => requested.length).toBe(3)
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('作者追加。')
  await expect.poll(() => persisted(first.id)).toBe(original + '作者追加。')
  reply(2, '旧稿上的建议。')
  await expect(button('AI 生成记录')).toContainText('待采纳')
  await button('AI 生成记录').click()
  await expect(recordDialog().getByText('旧稿上的建议。')).toBeVisible()
  await button('在正文中对照').click()
  await expect(page.getByText('正文自生成后已有改动。可以对照或复制建议。')).toBeVisible()
  await expect(button('替换选文')).toBeDisabled()
  assert.equal(await persisted(first.id), original + '作者追加。')
  await button('关闭 AI 建议').click()
  results.push('生成期间继续写作时，旧范围的建议不会覆盖新正文')

  await selectFirstLine()
  await button('AI 校对').click()
  await expect.poll(() => requested.length).toBe(4)
  await button('AI 生成记录').click()
  await button('停止生成').click()
  await expect(record(0)).toContainText('已停止')
  await button('重新发起').click()
  await expect(button('生成校对建议')).toBeVisible()
  await button('关闭写作助手').click()
  assert.equal(requested.length, 4)
  results.push('停止生成后可打开重试设置，未确认前没有新请求')

  await page.evaluate(() => window.wenzhou.preferences({ theme: 'paper' }))
  await page.reload()
  await openBook()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(980, 740))
  await expect(page.locator('.wz-app')).toHaveAttribute('data-theme', 'paper')
  await button('AI 生成记录').click()
  await expect(recordDialog()).toBeVisible()
  const fits = await recordDialog().evaluate(element => {
    const box = element.getBoundingClientRect()
    return box.right <= innerWidth + 1 && box.left >= 0 && box.bottom <= innerHeight + 1 && element.scrollWidth <= element.clientWidth + 1
  })
  assert.ok(fits, 'narrow drawer exceeded its viewport')
  await page.locator('.cm-content').click({ position: { x: 22, y: 15 } })
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Shift+End')
  const selectionTools = page.locator('.writing-selection-tools')
  await expect(selectionTools).toBeVisible()
  const selectionBounds = await selectionTools.boundingBox(), drawerBounds = await recordDialog().boundingBox()
  assert.ok(selectionBounds && drawerBounds && selectionBounds.x + selectionBounds.width <= drawerBounds.x, 'selection tools covered the task drawer')
  await record(0).click()
  await page.screenshot({ path: path.join(root, '生成记录-窄窗口浅色.png') })
  await page.keyboard.press('Escape')
  await expect(recordDialog()).toHaveCount(0)
  results.push('紧凑选文工具、发送预览、生成记录筛选、非模态编辑和浅色窄窗口均通过')
  assert.deepEqual(errors, [])
} catch (error) {
  failure = String(error.stack || error)
  if (page) await page.screenshot({ path: path.join(root, '失败现场.png') }).catch(() => {})
} finally {
  if (app) await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => {})
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  const report = { root, results, errors, ...(failure ? { failure } : {}), status: failure ? 'FAIL' : 'PASS' }
  fs.writeFileSync(path.join(root, '验收结果.json'), JSON.stringify(report, null, 2), 'utf8')
  console.log(JSON.stringify(report, null, 2))
}
if (failure) process.exitCode = 1
