import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wenzhou-story-check-'))
const profile = path.join(root, 'profile')
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(root, 'books') }
delete env.ELECTRON_RUN_AS_NODE
const earlier = '沈星在北港答应把铜钥匙留在灯塔。'
const current = '沈星摸出铜钥匙，打开了南堤的门。\n\n守门人起身。'
const later = '沈星在后章发现密语【绝不可随前章发送】。'
const presetReply = '沈星掏出铜钥匙，打开南堤的门。'
const requests = []
const server = http.createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const user = data.messages.at(-1).content
  requests.push(data)
  const review = {
    issues: [
      { title: '钥匙的位置', description: '钥匙的去向可能需要补一句交代。', suggestion: '说明沈星取回钥匙的经过。', currentQuote: '沈星摸出铜钥匙，打开了南堤的门。', referenceKey: 'R1', referenceQuote: earlier },
      { title: '未找到的引句', description: '请作者核对灯塔是否有人居住。', currentQuote: '这句原文不存在。', referenceKey: 'R8', referenceQuote: '虚构出处。' },
    ],
  }
  const records = {
    entries: [
      { kind: 'summary', subject: '南堤', detail: '沈星用铜钥匙打开了南堤的门。', quote: '沈星摸出铜钥匙，打开了南堤的门。' },
      { kind: 'character', subject: '沈星', detail: '沈星控制了南堤入口。', quote: '沈星摸出铜钥匙，打开了南堤的门。' },
      { kind: 'thread', subject: '铜钥匙为何回到沈星手中', detail: '钥匙的流转尚未交代。', state: 'open', quote: '沈星摸出铜钥匙，打开了南堤的门。' },
      { kind: 'thread', subject: '失效示例', detail: '这条不能保存。', state: 'open', quote: '虚构出处。' },
    ],
  }
  const content = user.includes('任务：章节审稿') ? JSON.stringify(review) : user.includes('任务：定稿整理') ? JSON.stringify(records) : presetReply
  response.writeHead(200, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ model: 'local-story-fixture', choices: [{ message: { content }, finish_reason: 'stop' }] }))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'
let app
let page
const observed = []

try {
  const executablePath = process.env.WENZHOU_TEST_EXE || path.resolve('../electron-runtime/electron.exe')
  app = await electron.launch({ executablePath, args: [
    ...(process.env.WENZHOU_TEST_EXE ? [] : [path.resolve('build-wenzhou-app')]),
    '--user-data-dir=' + profile,
  ], env })
  page = await app.firstWindow()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1380, 900))
  await page.waitForSelector('.wz-shelf')
  const { bookId, ids } = await page.evaluate(async ({ baseUrl, earlier, current, later }) => {
    const api = window.wenzhou
    await api.aiSave({ id: crypto.randomUUID(), name: '本机测试服务', provider: 'custom', baseUrl, model: 'local-story-fixture', maxTokens: 4096, apiKey: 'local-only' })
    let project = await api.createBook({ title: '定稿流程测试', author: '', description: '', targetWords: 0 })
    const bookId = project.book.id
    const volumeId = project.chapters[0].volumeId
    for (const [index, title, body, status] of [[0, '北港', earlier, 'final'], [1, '南堤', current, 'draft'], [2, '后章', later, 'draft']]) {
      if (index) project = await api.mutateBook(bookId, { kind: 'add-chapter', volumeId, title })
      const chapter = project.chapters[index]
      await api.saveChapter(bookId, { ...chapter, title, body, status }, chapter.revision)
    }
    return { bookId, ids: project.chapters.map(chapter => chapter.id) }
  }, { baseUrl, earlier, current, later })

  const button = name => page.getByRole('button', { name, exact: true })
  const switchTo = id => page.locator('.chapter-row[data-chapter-id="' + id + '"]').click()
  const journal = () => page.getByRole('dialog', { name: 'AI 生成记录' })
  await page.reload()
  await button('打开作品 定稿流程测试').click()
  await switchTo(ids[1])
  await button('章节审稿').click()
  await page.getByText('本章参考推荐', { exact: true }).click()
  await expect(page.getByRole('combobox', { name: '选择较早章节' })).toBeVisible()
  assert.equal(await page.getByRole('combobox', { name: '选择较早章节' }).locator('option').allTextContents().then(items => items.some(item => item.includes('后章'))), false)
  await page.getByRole('checkbox', { name: /北港/ }).check()
  await page.getByText('预览发送内容', { exact: true }).click()
  await expect(page.locator('.ai-compose-disclosure pre').last()).toContainText(earlier)
  assert.equal(requests.length, 0)
  await button('开始审稿').click()
  await expect(journal().getByText('钥匙的位置', { exact: true })).toBeVisible()
  await expect(journal().getByText('待核实', { exact: true })).toBeVisible()
  assert.ok(requests[0].messages.at(-1).content.includes(earlier))
  assert.ok(!requests[0].messages.at(-1).content.includes(later))
  await button('查看较早章节原文').click()
  await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue('北港')
  await button('有意安排').first().click()
  await expect(journal().getByRole('button', { name: '重新核对' })).toBeVisible()
  const persistedReview = await page.evaluate(async bookId => {
    const jobs = await window.wenzhou.aiJournal.list(bookId)
    return window.wenzhou.aiJournal.get(bookId, jobs.jobs[0].id)
  }, bookId)
  assert.equal(persistedReview.analysis.issues[0].decision, 'intentional')
  await button('对照改写').click()
  await expect(page.getByRole('textbox', { name: '章节标题' })).toHaveValue('南堤')
  await page.getByText('预览发送内容', { exact: true }).click()
  await expect(page.locator('.ai-compose-disclosure pre').last()).toContainText('说明沈星取回钥匙的经过')
  assert.equal(requests.length, 1)
  await button('关闭写作助手').click()
  observed.push('章节审稿、发送预览、出处跳转、待核实及有意安排持久化')

  await switchTo(ids[1])
  await button('章节操作').click()
  await button('标记为定稿').click()
  await button('章节操作').click()
  await button('整理定稿').click()
  await page.getByRole('region', { name: '定稿整理', exact: true }).getByRole('button', { name: '整理定稿', exact: true }).click()
  await expect(journal().getByText('待回收伏笔', { exact: true })).toBeVisible()
  await expect(journal().getByText(/1 条候选缺少/)).toBeVisible()
  await journal().getByRole('checkbox', { name: '南堤', exact: true }).check()
  await journal().getByRole('checkbox', { name: '铜钥匙为何回到沈星手中', exact: true }).check()
  await journal().getByRole('button', { name: '保存所选记录 · 2', exact: true }).click()
  await expect(journal().getByText('已保存', { exact: true })).toHaveCount(2)
  const saved = await page.evaluate(bookId => window.wenzhou.openBook(bookId), bookId)
  assert.deepEqual(saved.book.storyRecords.map(entry => entry.kind), ['summary', 'thread'])
  assert.equal(saved.chapters[1].body, current)
  await button('关闭生成记录').click()
  await button('章节操作').click()
  await button('人物与伏笔').click()
  await expect(page.getByRole('dialog', { name: '人物与伏笔' }).getByText('铜钥匙为何回到沈星手中')).toBeVisible()
  await page.keyboard.press('Escape')
  await switchTo(ids[2])
  await button('章节审稿').click()
  await page.getByText('本章参考推荐', { exact: true }).click()
  await expect(page.getByRole('checkbox', { name: /待回收伏笔.*铜钥匙/ })).toBeVisible()
  observed.push('定稿候选逐条勾选保存，丢弃无出处候选，后章可引用已确认记录')

  await button('关闭写作助手').click()
  await switchTo(ids[1])
  await page.locator('.manuscript-scroll .cm-content').click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Shift+End')
  await button('写作助手').click()
  for (const preset of ['压缩赘句', '只改病句', '对白更口语化']) await expect(button(preset)).toBeVisible()
  await button('压缩赘句').click()
  await page.getByText('预览发送内容', { exact: true }).click()
  await expect(page.locator('.ai-compose-disclosure pre').last()).toContainText('删减重复、空泛和可省略的表达')
  await button('生成润色建议').click()
  await button('AI 生成记录').click()
  await expect(button('在正文中对照')).toBeVisible()
  await button('在正文中对照').click()
  await expect(page.locator('.ai-suggestion').getByText('采纳', { exact: false }).first()).toBeVisible()
  const persistedBody = () => page.evaluate(async ({ bookId, chapterId }) => (await window.wenzhou.openBook(bookId)).chapters.find(item => item.id === chapterId).body, { bookId, chapterId: ids[1] })
  assert.equal(await persistedBody(), current)
  await button('替换选文').click()
  await expect.poll(persistedBody).toBe(presetReply + '\n\n守门人起身。')
  assert.ok(requests.at(-1).messages.at(-1).content.includes('删减重复'))
  assert.deepEqual(errors, [])
  observed.push('三个选文预设可见，压缩赘句走原有发送预览与对照采纳流程')
  console.log(JSON.stringify({ status: 'PASS', root, observed }, null, 2))
} catch (error) {
  const screenshot = path.join(root, 'error.png')
  await page?.screenshot({ path: screenshot }).catch(() => {})
  console.error(JSON.stringify({ root, screenshot, observed }))
  throw error
} finally {
  await app?.close().catch(() => {})
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
