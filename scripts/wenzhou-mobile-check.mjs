import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { chromium, _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'

const assets = path.resolve(process.env.WENZHOU_MOBILE_TEST_ASSETS || 'dist-wenzhou-mobile')
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'wenzhou-mobile-check-'))
const legacyAssets = process.env.WENZHOU_MOBILE_LEGACY_ASSETS
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname
  const legacy = legacyAssets && pathname.startsWith('/legacy/')
  const base = legacy ? path.resolve(legacyAssets) : assets
  const filename = path.resolve(base, '.' + (legacy ? pathname.slice('/legacy'.length) : pathname))
  if (!filename.startsWith(base + path.sep) || !fs.existsSync(filename)) { response.writeHead(404).end(); return }
  const contentType = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript', '.css': 'text/css' }
  response.setHeader('Content-Type', contentType[path.extname(filename)] ?? 'application/octet-stream')
  response.end(fs.readFileSync(filename))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port

function zip(entries) {
  const parts = [], index = []
  let offset = 0
  for (const [name, data] of entries) {
    const filename = Buffer.from(name)
    const value = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const compressed = deflateRawSync(value)
    const local = Buffer.alloc(30), central = Buffer.alloc(46)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8)
    local.writeUInt32LE(crc32(value), 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(value.length, 22); local.writeUInt16LE(filename.length, 26)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10)
    central.writeUInt32LE(crc32(value), 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(value.length, 24)
    central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42)
    parts.push(local, filename, compressed)
    index.push(central, filename)
    offset += local.length + filename.length + compressed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(index.reduce((sum, item) => sum + item.length, 0), 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, ...index, end])
}
let browser
let page
let desktop
const checks = []
try {
  browser = await chromium.launch({ executablePath: process.env.WENZHOU_MOBILE_CHROMIUM || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true })
  const outside = []
  const errors = []
  await context.route('**/*', route => {
    if (route.request().url().startsWith(origin + '/')) return route.continue()
    outside.push(route.request().url())
    return route.abort()
  })
  page = await context.newPage()
  page.setDefaultTimeout(11000)
  page.on('pageerror', error => errors.push(error.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const writerTool = async name => {
    await button('更多写作工具').click()
    await page.getByRole('dialog', { name: '写作工具' }).getByRole('button', { name, exact: true }).click()
  }
  const add = async (name, buffer, mimeType = 'application/octet-stream') => {
    await page.locator('input[type=file]').setInputFiles({ name, buffer, mimeType })
    await expect(button('打开 ' + name.replace(/\.wenzhou(?:-mobile)?\.json$|\.[^.]+$/i, ''))).toBeVisible()
  }
  if (legacyAssets) {
    await page.goto(origin + '/legacy/wenzhou-mobile.html')
    await button('添加试读样章').click()
    await expect(button('打开 潮声停在石阶上')).toBeVisible()
    await button('打开 潮声停在石阶上').click()
    await button('添加书签').click()
    await button('返回书架').click()
    const legacyWriter = await button('新建作品').count()
    if (legacyWriter) {
      await button('新建作品').click()
      await page.getByRole('textbox', { name: '作品名称' }).fill('升级前草稿')
      await button('开始写作').click()
      await page.getByRole('textbox', { name: '章节正文' }).fill('一封保留在旧版书库的信。')
      await button('返回书架').click()
    }
    await page.goto(origin + '/wenzhou-mobile.html')
    await expect(button('打开 潮声停在石阶上')).toBeVisible()
    if (legacyWriter) {
      await button('打开 升级前草稿').click()
      await expect(page.getByRole('textbox', { name: '章节正文' })).toHaveValue('一封保留在旧版书库的信。')
      await button('章节目录').click()
      await expect(page.getByRole('region', { name: '第一卷', exact: true })).toBeVisible()
      await button('关闭面板').click()
      await button('返回书架').click()
      checks.push('旧版写作作品在升级后归入第一卷，原正文保留')
    }
    await button('打开 潮声停在石阶上').click()
    await button('书签与标注').click()
    await expect(button('移除 石阶')).toBeVisible()
    await button('移除 石阶').click()
    await button('关闭面板').click()
    await button('返回书架').click()
    checks.push('从旧版升级后保留原小说和书签')
  } else {
    await page.goto(origin + '/wenzhou-mobile.html')
    await button('添加试读样章').click()
    await expect(button('打开 潮声停在石阶上')).toBeVisible()
  }
  await button('打开 潮声停在石阶上').click()
  await expect(page.locator('.mobile-prose h1')).toHaveText('石阶')
  await page.locator('.reader-steps').getByRole('button', { name: '下一章' }).click()
  await expect(page.locator('.mobile-prose h1')).toHaveText('灯罩')
  await button('添加书签').click()
  await button('阅读设置').click()
  await button('夜读').click()
  await expect(page.locator('.mobile-app')).toHaveAttribute('data-theme', 'night')
  await button('关闭面板').click()
  await page.evaluate(() => {
    const text = document.querySelector('.mobile-prose p').firstChild
    const range = document.createRange()
    range.setStart(text, 0); range.setEnd(text, 10)
    const selection = document.getSelection()
    selection.removeAllRanges(); selection.addRange(range)
  })
  await button('标注选文').click()
  await page.getByRole('textbox', { name: '批注文字' }).fill('手机标注测试')
  await button('保存标注').click()
  await expect(page.locator('.mobile-prose mark')).toBeVisible()
  await button('关闭提示').click()
  await page.screenshot({ path: path.join(evidence, '小说夜读.png') })
  await page.reload()
  await expect(page.locator('.mobile-prose h1')).toHaveText('灯罩')
  await expect(page.locator('.mobile-prose mark')).toBeVisible()
  await button('书签与标注').click()
  await expect(page.getByText('手机标注测试')).toBeVisible()
  await button('移除 灯罩').click()
  await expect(button('移除 灯罩')).toHaveCount(0)
  await button('关闭面板').click()
  await button('阅读设置').click()
  const downloaded = page.waitForEvent('download')
  await button('导出手机版备份').click()
  const file = await downloaded
  const backupPath = await file.path()
  await button('关闭面板').click()
  await button('返回书架').click()
  await page.locator('input[type=file]').setInputFiles({ name: '潮声停在石阶上.wenzhou-mobile.json', mimeType: 'application/json', buffer: fs.readFileSync(backupPath) })
  await expect(button('打开 潮声停在石阶上')).toHaveCount(2)
  await button('打开 潮声停在石阶上').first().click()
  await expect(page.locator('.mobile-prose h1')).toHaveText('灯罩')
  await expect(page.locator('.mobile-prose mark')).toBeVisible()
  await button('返回书架').click()
  checks.push('TXT、续读、字号／主题入口、书签和选文标注、手机备份导出并恢复')

  const opf = '<package xmlns="http://www.idpf.org/2007/opf"><metadata><title xmlns="http://purl.org/dc/elements/1.1/">潮汐EPUB</title></metadata><manifest><item id="b" href="two.xhtml"/><item id="a" href="one.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>'
  const container = '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'
  const epub = zip([
    ['META-INF/container.xml', container], ['OPS/book.opf', opf],
    ['OPS/one.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>文件一</h1><p>在阅读顺序排第二。</p></body></html>'],
    ['OPS/two.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>文件二</h1><p>在阅读顺序排第一。</p></body></html>'],
  ])
  await add('潮汐EPUB.epub', epub)
  await button('打开 潮汐EPUB').click()
  await expect(page.locator('.mobile-prose h1')).toHaveText('文件二')
  await button('返回书架').click()
  await add('电脑备份.wenzhou.json', Buffer.from(JSON.stringify({
    format: 'haijing-wenzhou-backup', version: 1, book: { title: '电脑备份', chapterIds: ['b', 'a'] },
    chapters: [{ id: 'a', title: '电脑第二章', body: '乙正文' }, { id: 'b', title: '电脑第一章', body: '甲正文' }],
  })))
  await button('打开 电脑备份').click()
  await expect(page.locator('.mobile-prose h1')).toHaveText('电脑第一章')
  await button('返回书架').click()
  checks.push('文字 EPUB 阅读顺序、Windows 文舟备份正文与目录导入')

  const images = await page.evaluate(() => [240, 290, 340, 390, 440, 490].map((width, index) => {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = 530
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = ['#2a5b52', '#723d46', '#34546e'][index % 3]; ctx.fillRect(0, 0, width, 530)
    ctx.strokeStyle = '#f5ecd2'; ctx.lineWidth = 4; ctx.strokeRect(13, 13, width - 26, 504)
    ctx.fillStyle = '#f5ecd2'; ctx.font = 'bold 48px sans-serif'; ctx.fillText('PAGE ' + (index + 1), 34, 265)
    return canvas.toDataURL().split(',')[1]
  }))
  const files = images.map((item, i) => ['pages/page-' + (2 + i * 2) + '.png', Buffer.from(item, 'base64')]).reverse()
  await add('测试漫画.cbz', zip(files))
  await button('打开 测试漫画').click()
  await expect(page.getByAltText('第 1 页')).toHaveJSProperty('naturalWidth', 240)
  await button('放大').click()
  await expect(button('重置缩放')).toContainText('120%')
  await button('下一页').click()
  await expect(page.getByAltText('第 2 页')).toHaveJSProperty('naturalWidth', 290)
  await button('阅读设置').click()
  await page.getByRole('checkbox', { name: '从右向左翻页' }).check()
  await button('长条滚动').click()
  await button('关闭面板').click()
  await expect(page.locator('.comic-strip img')).toHaveCount(5)
  await expect(page.getByAltText('第 6 页')).toHaveJSProperty('naturalWidth', 490)
  await page.locator('.comic-scroll').evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(page.locator('.reader-title small')).toContainText('第 6 / 6 页')
  await button('返回书架').click()
  await button('打开 测试漫画').click()
  await expect(page.locator('.reader-title small')).toContainText('第 6 / 6 页')
  await button('返回书架').click()
  checks.push('CBZ 按数字页序、有限页解码、翻页、缩放、长条滚动和重开续读')

  const comicOpf = '<package xmlns="http://www.idpf.org/2007/opf"><metadata><title xmlns="http://purl.org/dc/elements/1.1/">图片EPUB</title></metadata><manifest><item id="left" href="left.xhtml"/><item id="right" href="right.xhtml"/></manifest><spine><itemref idref="right"/><itemref idref="left"/></spine></package>'
  const imageDoc = name => '<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="img/' + name + '" /></body></html>'
  await add('图片EPUB.epub', zip([
    ['META-INF/container.xml', container], ['OPS/book.opf', comicOpf],
    ['OPS/left.xhtml', imageDoc('one.png')], ['OPS/right.xhtml', imageDoc('two.png')],
    ['OPS/img/one.png', Buffer.from(images[0], 'base64')], ['OPS/img/two.png', Buffer.from(images[1], 'base64')],
  ]))
  await button('打开 图片EPUB').click()
  await expect(page.getByAltText('第 1 页')).toHaveJSProperty('naturalWidth', 290)
  await button('返回书架').click()
  checks.push('图片 EPUB 分类与按书内顺序翻页')

  const pdf = await PDFDocument.create()
  pdf.addPage([320, 493]).drawRectangle({ x: 20, y: 20, width: 280, height: 453, color: rgb(.2, .5, .4) })
  pdf.addPage([320, 493])
  await add('双页测试.pdf', Buffer.from(await pdf.save()), 'application/pdf')
  await button('打开 双页测试').click()
  const canvas = page.locator('canvas[aria-label="第 1 页"]')
  await expect(canvas).toBeVisible()
  assert.ok(await canvas.evaluate(element => element.width > 500 && element.getContext('2d').getImageData(element.width / 2, element.height / 2, 1, 1).data[1] > 90))
  await button('返回书架').click()
  await page.getByRole('button', { name: '漫画', exact: true }).click()
  await expect(button('打开 测试漫画')).toBeVisible()
  await expect(button('打开 潮汐EPUB')).toHaveCount(0)
  await page.getByRole('button', { name: '全部', exact: true }).click()
  if (await button('关闭提示').isVisible()) await button('关闭提示').click()
  await page.screenshot({ path: path.join(evidence, '手机书架.png') })
  checks.push('PDF 本机打开与实际画布渲染，分类书架')

  await button('新建作品').click()
  await page.getByRole('textbox', { name: '作品名称' }).fill('雾港来信')
  await page.getByRole('textbox', { name: '作者 / 笔名' }).fill('渡河人')
  await button('开始写作').click()
  const title = page.getByRole('textbox', { name: '章节标题' })
  const editor = page.getByRole('textbox', { name: '章节正文' })
  const saved = page.locator('.writer-status [data-state="saved"]')
  await expect(editor).toBeVisible()
  await title.fill('断潮')
  const firstText = '纸窗外的风把潮声吹散。\n\n有人把信压在码头边的木桩下。'
  await editor.fill(firstText)
  // Switching immediately after typing must drain the original chapter's pending save.
  await button('章节目录').click()
  await button('新建章节').click()
  await expect(title).toHaveValue('第 2 章')
  await editor.press('Control+Home')
  await page.keyboard.insertText('灯亮了，桥下有人在等。')
  await expect(saved).toBeVisible()
  await expect(page.locator('.writer-status')).toContainText('9 字')
  await editor.evaluate(el => {
    el.setSelectionRange(2, 5)
    window.dispatchEvent(new Event('pagehide'))
  })
  await page.reload()
  await expect(editor).toHaveValue('灯亮了，桥下有人在等。')
  await expect.poll(() => editor.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([2, 5])
  await button('章节目录').click()
  const toc = page.getByRole('dialog', { name: '章节目录' })
  await toc.getByRole('button', { name: /断潮/ }).click()
  await expect(editor).toHaveValue(firstText)
  await page.setViewportSize({ width: 360, height: 511 })
  await expect(button('保存章节')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: path.join(evidence, '手机写作.png') })
  checks.push('新建、中文文本输入、切章前自动保存和重开恢复光标')

  // Store a recovery snapshot, then boot from it as if the app stopped before the draft reached IndexedDB.
  await page.evaluate(async () => {
    const bookId = localStorage.getItem('wz:last')
    const position = JSON.parse(localStorage.getItem('wz:writer:' + bookId))
    const key = [bookId, position.chapterId]
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('wenzhou-mobile')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction(['draft-chapters', 'draft-text'])
    const request = store => new Promise(resolve => {
      const req = tx.objectStore(store).get(key)
      req.onsuccess = () => resolve(req.result)
    })
    const [header, body] = await Promise.all([request('draft-chapters'), request('draft-text')])
    localStorage.setItem('wz:recovery:' + bookId + ':' + position.chapterId, JSON.stringify({
      revision: header.revision, title: header.title, body: body + '\n\n窗外的灯忽然熄灭。',
    }))
    db.close()
  })
  await page.reload()
  const restored = firstText + '\n\n窗外的灯忽然熄灭。'
  await expect(editor).toHaveValue(restored)
  await expect(saved).toBeVisible()
  await button('返回书架').click()
  await expect(page.getByText('继续写作', { exact: true })).toBeVisible()
  await button('打开 雾港来信').click()
  await expect(editor).toHaveValue(restored)
  await writerTool('导出作品')
  const receiving = page.waitForEvent('download')
  await button('导出文舟备份').click()
  const manuscript = await receiving
  const desktopBackup = path.join(evidence, '写作互通测试.wenzhou.json')
  await manuscript.saveAs(desktopBackup)
  const output = JSON.parse(fs.readFileSync(desktopBackup, 'utf8'))
  assert.equal(output.book.author, '渡河人')
  assert.deepEqual(output.chapters.map(chapter => chapter.body), [restored, '灯亮了，桥下有人在等。'])
  assert.equal(output.book.shelf.usage, 'creation')
  await button('返回书架').click()
  await page.locator('input[type=file]').setInputFiles(desktopBackup)
  await expect(button('打开 雾港来信')).toHaveCount(2)
  await button('打开 雾港来信').first().click()
  await expect(editor).toHaveValue(restored)
  checks.push('未提交的草稿恢复、导出文舟备份并在手机恢复为可编辑作品')

  if (process.env.WENZHOU_TEST_DESKTOP_EXE) {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'wenzhou-mobile-desktop-'))
    desktop = await electron.launch({
      executablePath: process.env.WENZHOU_TEST_DESKTOP_EXE, args: ['--user-data-dir=' + path.join(sandbox, 'profile')],
      env: { ...process.env, WENZHOU_LIBRARY_ROOT: path.join(sandbox, 'library') },
    })
    await desktop.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, desktopBackup)
    const desktopPage = await desktop.firstWindow()
    await desktopPage.waitForSelector('.wz-shelf')
    const restore = desktopPage.evaluate(() => window.wenzhou.restoreBackup()).then(project => ({ project }), error => ({ error }))
    await desktopPage.getByRole('button', { name: '恢复为独立副本', exact: true }).click()
    const result = await restore
    if (result.error) throw result.error
    const { project } = result
    assert.deepEqual(project.chapters.map(chapter => chapter.body), [restored, '灯亮了，桥下有人在等。'])
    assert.equal(project.book.shelf.usage, 'creation')
    checks.push('电脑版通过正常备份入口恢复两章正文为写作副本')

    if (await desktopPage.evaluate(() => typeof window.wenzhou.importManuscriptSync === 'function')) {
      const pcButton = name => desktopPage.getByRole('button', { name, exact: true })
      const exportPhone = async name => {
        await writerTool('稿件同步')
        const receiving = page.waitForEvent('download')
        await button('导出同步文件').click()
        const file = path.join(evidence, name + '.wenzhou-sync.json')
        await (await receiving).saveAs(file)
        await button('关闭面板').click()
        return file
      }
      const receivePC = async file => {
        await desktop.evaluate(({ dialog }, sync) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [sync] })
        }, file)
        await pcButton('稿件同步').click()
        await pcButton('接收同步文件').click()
        await pcButton('接收稿件').click()
        await expect(desktopPage.getByRole('dialog', { name: '稿件同步' })).toHaveCount(0)
      }
      const exportPC = async name => {
        const file = path.join(evidence, name + '.wenzhou-sync.json')
        await desktop.evaluate(({ dialog }, sync) => {
          dialog.showSaveDialog = async () => ({ canceled: false, filePath: sync })
        }, file)
        await pcButton('稿件同步').click()
        await pcButton('导出同步文件').click()
        const modal = desktopPage.getByRole('dialog', { name: '稿件同步' })
        await expect(modal.getByText(/已导出同步文件/)).toBeVisible()
        await modal.getByRole('button', { name: '关闭对话框', exact: true }).click()
        return file
      }
      const receivePhone = async file => {
        await writerTool('稿件同步')
        await page.getByLabel('选择稿件同步文件').setInputFiles(file)
        await button('接收稿件').click()
        await expect(page.getByRole('dialog', { name: '稿件同步' })).toHaveCount(0)
      }

      const initialFile = await exportPhone('手机首发')
      const initial = JSON.parse(fs.readFileSync(initialFile, 'utf8'))
      await receivePC(initialFile)
      const computerBook = await desktopPage.evaluate(async manuscriptId => {
        const boot = await window.wenzhou.boot()
        return boot.library.find(book => book.manuscriptSyncId === manuscriptId).id
      }, initial.id)
      const pcProject = () => desktopPage.evaluate(id => window.wenzhou.openBook(id), computerBook)
      assert.equal((await pcProject()).chapters[0].body, restored)
      const editPC = async body => {
        await desktopPage.evaluate(async ({ bookId, body }) => {
          const current = (await window.wenzhou.openBook(bookId)).chapters[0]
          await window.wenzhou.saveChapter(bookId, { ...current, body }, current.revision)
        }, { bookId: computerBook, body })
      }

      await editPC('电脑补上的第一段。')
      const returnFile = await exportPC('电脑返稿')
      await receivePhone(returnFile)
      await expect(editor).toHaveValue('电脑补上的第一段。')
      await receivePhone(initialFile)
      await expect(editor).toHaveValue('电脑补上的第一段。')

      await editor.fill('手机独立改写这一章。')
      const diverged = await exportPhone('手机有改动')
      await editPC('电脑也独立改写这一章。')
      await receivePC(diverged)
      const merged = await pcProject()
      assert.equal(merged.chapters.length, 3)
      assert.ok(merged.chapters.some(chapter => chapter.title.startsWith('同步冲突 · ')))
      assert.ok(merged.chapters.some(chapter => chapter.body === '手机独立改写这一章。'))
      assert.ok(merged.chapters.some(chapter => chapter.body === '电脑也独立改写这一章。'))
      await receivePC(diverged)
      assert.equal((await pcProject()).chapters.length, 3)
      const joinedFile = await exportPC('合并完成')
      await receivePhone(joinedFile)
      await button('章节目录').click()
      await expect(page.getByRole('dialog', { name: '章节目录' }).getByText(/同步冲突/)).toHaveCount(1)
      await button('关闭面板').click()
      await writerTool('稿件同步')
      await page.screenshot({ path: path.join(evidence, '稿件同步.png') })
      checks.push('手机到电脑、电脑返稿、旧文件不回滚、双端冲突保留两个版本、重复接收不增加副本')
    }
  }

  if (await button('关闭面板').isVisible()) await button('关闭面板').click()
  await button('返回书架').click()
  await button('新建作品').click()
  await page.getByRole('textbox', { name: '作品名称' }).fill('沿江的信')
  await button('开始写作').click()
  const keyword = '潮汐.*线索'
  const longDraft = '风轻轻压过水面。\n'.repeat(65) + keyword + '\n渡船靠岸。'
  await title.fill('开篇')
  await editor.fill(longDraft)
  await button('章节版本历史').click()
  await button('保存快照').click()
  await expect(page.getByRole('button', { name: /手动快照/ })).toBeVisible()
  await button('关闭面板').click()
  await editor.fill('第二稿，待和开篇版本对照。')
  await button('章节版本历史').click()
  await page.getByRole('button', { name: /手动快照/ }).click()
  await expect(page.getByRole('region', { name: '历史正文' })).toContainText(keyword)
  await button('当前正文').click()
  await expect(page.getByRole('region', { name: '当前正文' })).toContainText('第二稿')
  await page.screenshot({ path: path.join(evidence, '手机版本历史.png') })
  await button('还原此版本').click()
  await button('确认还原').click()
  await expect(editor).toHaveValue(longDraft)
  await button('章节版本历史').click()
  await expect(page.getByRole('button', { name: /还原前/ })).toBeVisible()
  await button('关闭面板').click()

  await button('章节目录').click()
  await button('新建章节').click()
  await title.fill('回航')
  await editor.fill('快进到潮水重新上涨。')
  await button('章节目录').click()
  await button('新建卷').click()
  await page.getByRole('textbox', { name: '卷名' }).fill('南岸纪行')
  await button('保存卷名').click()
  const volumePicker = page.getByRole('combobox', { name: '新章节所属卷' })
  await volumePicker.selectOption({ label: '南岸纪行' })
  await button('新建章节').click()
  await title.fill('码头')
  await editor.fill('在码头边等下一班船。')

  await button('搜索正文').click()
  await page.getByRole('searchbox', { name: '搜索章节和正文' }).fill(keyword)
  const hit = page.getByRole('region', { name: '正文搜索结果' }).getByRole('button', { name: /开篇/ })
  await expect(hit).toBeVisible()
  await hit.click()
  await expect(title).toHaveValue('开篇')
  await expect.poll(() => editor.evaluate(el => [el.value.slice(el.selectionStart, el.selectionEnd), el.scrollTop > 0])).toEqual([keyword, true])
  checks.push('正文搜索按字面匹配并定位长章深处，快照对照及还原前保留当前稿')

  await writerTool('稿件同步')
  const portable = page.waitForEvent('download')
  await button('导出同步文件').click()
  const previousPacket = path.join(evidence, '回收前.wenzhou-sync.json')
  await (await portable).saveAs(previousPacket)
  await button('关闭面板').click()
  await button('章节目录').click()
  await button('管理章节').click()
  await button('整理 回航').click()
  await page.getByRole('combobox', { name: '移到分卷' }).selectOption({ label: '南岸纪行' })
  await button('移动到该卷').click()
  const south = page.getByRole('region', { name: '南岸纪行', exact: true })
  const chapterRows = south.locator('.catalog-chapter-row > button:first-child > span')
  await expect(chapterRows).toHaveText(['码头', '回航'])
  await south.getByRole('button', { name: '上移', exact: true }).click()
  await expect(chapterRows).toHaveText(['回航', '码头'])
  await page.screenshot({ path: path.join(evidence, '手机分卷目录.png') })
  await south.getByRole('button', { name: '移入回收站', exact: true }).click()
  await button('确认移入回收站').click()
  await expect(chapterRows).toHaveText(['码头'])
  await button('关闭面板').click()
  await writerTool('稿件同步')
  await page.getByLabel('选择稿件同步文件').setInputFiles(previousPacket)
  await button('接收稿件').click()
  await expect(page.getByText(/跳过 1 个已回收章节/)).toBeVisible()

  await writerTool('导出作品')
  const fullDownload = page.waitForEvent('download')
  await button('导出文舟备份').click()
  const fullBackup = path.join(evidence, '分卷和版本测试.wenzhou.json')
  await (await fullDownload).saveAs(fullBackup)
  const savedBackup = JSON.parse(fs.readFileSync(fullBackup, 'utf8'))
  assert.deepEqual(savedBackup.book.volumes.map(volume => volume.title), ['第一卷', '南岸纪行'])
  const archivedChapter = savedBackup.chapters.find(chapter => chapter.title === '回航')
  assert.ok(archivedChapter.deletedAt)
  assert.equal(archivedChapter.volumeId, savedBackup.book.volumes[1].id)
  const firstId = savedBackup.chapters.find(chapter => chapter.title === '开篇').id
  assert.ok(savedBackup.histories[firstId].some(version => version.body.includes('第二稿')))
  await button('返回书架').click()
  await page.locator('input[type=file]').setInputFiles(fullBackup)
  await expect(button('打开 沿江的信')).toHaveCount(2)
  await button('打开 沿江的信').first().click()
  await expect(editor).toHaveValue(longDraft)
  await button('章节目录').click()
  await button('章节回收站').click()
  await button('恢复章节 回航').click()
  await expect(button('恢复章节 回航')).toHaveCount(0)
  await button('章节回收站').click()
  await expect(south.locator('.catalog-chapter-row > button:first-child > span')).toHaveText(['回航', '码头'])
  await button('关闭面板').click()
  await button('章节版本历史').click()
  await page.getByRole('button', { name: /还原前/ }).click()
  await expect(page.getByRole('region', { name: '历史正文' })).toContainText('第二稿')
  await button('关闭面板').click()

  if (desktop) {
    await desktop.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, fullBackup)
    const pcPage = await desktop.firstWindow()
    const ready = pcPage.evaluate(() => window.wenzhou.restoreBackup()).then(project => ({ project }), error => ({ error }))
    await pcPage.getByRole('button', { name: '恢复为独立副本', exact: true }).click()
    const receipt = await ready
    if (receipt.error) throw receipt.error
    assert.equal(receipt.project.book.volumes.length, 2)
    assert.ok(receipt.project.chapters.find(chapter => chapter.title === '回航').deletedAt)
    const prior = await pcPage.evaluate(({ id, chapterId }) => window.wenzhou.history(id, chapterId),
      { id: receipt.project.book.id, chapterId: firstId })
    assert.ok(prior.some(version => version.body.includes('第二稿')))
  }
  checks.push('分卷、跨卷移动、顺序、回收恢复及含版本历史的双端备份')

  await button('写作排版').click()
  const writingSize = page.getByRole('dialog', { name: '写作排版' })
  const beforeSize = await editor.evaluate(el => getComputedStyle(el).fontSize)
  await button('增大写作字号').click()
  await expect(writingSize.locator('output[aria-label="写作字号"]')).toHaveText(String(parseInt(beforeSize, 10) + 1))
  await button('关闭面板').click()
  await expect(editor).toHaveValue(longDraft)
  await expect.poll(() => editor.evaluate(el => getComputedStyle(el).fontSize)).toBe((parseInt(beforeSize, 10) + 1) + 'px')
  await editor.fill([
    '涨潮以前，渡口的石阶还露着三层。明芜把信贴着衣襟，沿堤往灯下走。风从江心吹来，吹得堤上的草一阵一阵低下去。',
    '',
    '卖茶的摊子已经收了，只剩一把竹椅朝着水。她记得上次送信也是这个时辰。那天船夫说，等对岸的灯亮起来，船就要走。',
    '',
    '她在竹椅旁坐下，摸了摸信封。上面没有姓名，只写着一个地名。墨迹干透了，她却还是怕雨。'
  ].join('\n'))
  await button('保存章节').click()
  await expect(page.locator('.writer-save')).toHaveText(/已保存/)
  if (await button('关闭提示').isVisible()) await button('关闭提示').click()
  await page.screenshot({ path: path.join(evidence, '新版写作排版.png') })
  await button('返回书架').click()

  const verse = ['天刚亮，河面还很静。', '几只鸟从堤岸飞起，', '把薄雾从芦苇间带走。', '远船还没有回来，', '旧灯在窗边等候。']
  const clean = verse.join('\n')
  await add('晚潮练习.txt', Buffer.from('第一章 河岸\n\n' + Array(15).fill(clean).join('\n\n')))
  await button('打开 晚潮练习').click()
  const paragraph = page.locator('.mobile-prose p')
  const readingFont = await paragraph.first().evaluate(el => getComputedStyle(el).fontSize)
  assert.ok(Number.parseInt(readingFont, 10) >= 15)
  await expect(paragraph.nth(0)).toHaveAttribute('data-lines', 'true')
  await expect(paragraph.nth(0)).toHaveText(verse[0])
  await expect(paragraph.nth(5)).toHaveAttribute('data-break', 'true')
  await paragraph.first().tap()
  await expect(page.getByRole('navigation', { name: '阅读工具' })).toHaveCount(0)
  await expect(button('退出沉浸')).toBeVisible()
  await paragraph.first().tap()
  await expect(button('阅读设置')).toBeVisible()
  await page.locator('.novel-scroll').evaluate(el => {
    el.scrollTop = el.querySelectorAll('[data-offset]')[24].offsetTop - 15
  })
  const readOffset = () => page.evaluate(() => {
    const id = localStorage.getItem('wz:last')
    return JSON.parse(localStorage.getItem('wz:book:' + id) || '{}').place?.offset ?? 0
  })
  await expect.poll(readOffset).toBeGreaterThan(200)
  const oldOffset = await readOffset()
  await button('阅读设置').click()
  await button('纸白').click()
  await button('保留换行').click()
  await button('增大阅读字号').click()
  await page.getByRole('slider', { name: '阅读行距' }).press('End')
  await page.getByRole('slider', { name: '阅读边距' }).press('End')
  await button('关闭面板').click()
  await expect.poll(async () => Math.abs((await readOffset()) - oldOffset)).toBeLessThan(35)
  await expect.poll(() => page.locator('.mobile-prose').evaluate(el => getComputedStyle(el).paddingLeft)).toBe('38px')
  await page.reload()
  await expect(page.locator('.mobile-prose')).toBeVisible()
  await expect.poll(() => page.locator('.mobile-prose').evaluate(el => getComputedStyle(el).paddingLeft)).toBe('38px')
  await expect.poll(readOffset).toBeGreaterThan(200)
  await page.locator('.novel-scroll').evaluate(el => { el.scrollTop = 0 })
  await expect.poll(readOffset).toBe(0)
  await button('阅读设置').click()
  await button('恢复默认阅读排版').click()
  await button('保留换行').click()
  await page.screenshot({ path: path.join(evidence, '新版阅读排版设置.png') })
  await button('关闭面板').click()
  if (await button('关闭提示').isVisible()) await button('关闭提示').click()
  await page.screenshot({ path: path.join(evidence, '新版诗文阅读.png') })
  checks.push('自动保留诗文行序和空行，点击正文收放工具，独立排版设置及续读锚点')

  // 仿真翻页开关：默认竖滚不受影响，开启后左右翻页、滑动与截图
  await button('阅读设置').click()
  await button('左右翻页').click()
  await button('关闭面板').click()
  const paged = page.locator('.paged-scroll')
  await expect(paged).toBeVisible()
  const beforeProgress = await page.locator('.reader-title small').textContent()
  const flip = await paged.evaluate(el => {
    const point = x => new Touch({ identifier: 1, target: el, clientX: x, clientY: 700, pageX: x, pageY: 700, screenX: x, screenY: 700, radiusX: 1, radiusY: 1, rotationAngle: 0, force: 1 })
    const start = point(300), end = point(80)
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start], targetTouches: [start], changedTouches: [start] }))
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], targetTouches: [], changedTouches: [end] }))
    return true
  })
  assert.equal(flip, true)
  await page.waitForTimeout(450)
  const progress = await page.locator('.reader-title small').textContent()
  assert.notEqual(progress, beforeProgress, '滑动后阅读进度应随之更新')
  await page.screenshot({ path: path.join(evidence, '仿真翻页.png') })
  checks.push('左右翻页模式可切换，滑动翻页与书页位移生效')

  assert.deepEqual(outside, [])
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ status: 'PASS', evidence, checks }, null, 2))
} catch (error) {
  await page?.screenshot({ path: path.join(evidence, 'error.png') }).catch(() => {})
  console.error(JSON.stringify({ evidence, checks }))
  throw error
} finally {
  await desktop?.close().catch(() => {})
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
