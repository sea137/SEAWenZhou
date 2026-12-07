import {DropImports} from './drop-import'
import {reviewChapters} from './import-review'
import {inferChapterRole} from '../../src/wenzhou/chapter-titles'
import type {ImportReviewCommand} from '../../src/wenzhou/import-review-model'
import { app, BrowserWindow, ipcMain, dialog, shell, nativeImage, nativeTheme, safeStorage, net, protocol, type IpcMainInvokeEvent } from 'electron'
import {DraftStore} from './drafts'
import {ComicStore} from './comics'
import {comicImageSize} from './comic-image'
import fs from 'node:fs'
import path from 'node:path'
import { LocalWritingStore,atomicJson } from './storage'
import { randomUUID } from 'node:crypto'
import { parseNovel, novelExtensions, type ImportedNovel } from './novel-import'
import { ReadingStore } from './reading-state'
import {ActivityStore} from './activity'
import { countWords } from '../../src/wenzhou/types'
import { installedFonts } from './fonts'
import { WritingAi } from './ai'
import { AiJournal } from './ai-journal'
import { chapterFingerprint } from './story-storage'
import { isStoryTask, sameStoryRecord } from '../../src/wenzhou/story-analysis'
import type { AiJobStart } from '../../src/wenzhou/ai-writing-model'
import { themes } from '../../src/wenzhou/themes'
import { parseManuscriptFile, syncByteLimit, syncSuffix } from '../../src/wenzhou/manuscript-sync'
import {exportAnnotations} from '../../src/wenzhou/annotation-export'
import type { BookMutation, ChapterInput, ExportOptions, Preferences, ConfirmationPrompt } from '../../src/wenzhou/types'

app.setName('海京文舟')
protocol.registerSchemesAsPrivileged([{scheme:'wzcomic',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}])
const locationFile = path.join(path.dirname(process.execPath), 'wenzhou-location.json')
const location: { profile?: string; library?: string } = fs.existsSync(locationFile) ? JSON.parse(fs.readFileSync(locationFile, 'utf8')) : {}
for (const value of [location.profile, location.library]) if (value !== undefined && (typeof value !== 'string' || !path.isAbsolute(value))) throw new Error('文舟数据目录必须使用绝对路径。')
if (process.platform === 'win32') app.setAppUserModelId('com.haijing.wenzhou')
const override = app.commandLine.getSwitchValue('user-data-dir')
if (override && !path.isAbsolute(override)) throw new Error('User data path must be absolute')
app.setPath('userData', override || location.profile || path.join(app.getPath('appData'), 'haijing-wenzhou'))
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-gpu-sandbox')
const locked = app.requestSingleInstanceLock()
if (!locked) app.quit()
let win: BrowserWindow | null = null
let approvedClose = false
let closeRequestedAt = 0

if (locked) void app.whenReady().then(() => {
  const defaultFolder = process.env.WENZHOU_LIBRARY_ROOT || location.library || path.join(app.getPath('documents'), '海京文舟', '作品')
  const store = new LocalWritingStore(app.getPath('userData'), defaultFolder)
  const drafts=new DraftStore(path.join(app.getPath('userData'),'draft-recovery'))
  const reading = new ReadingStore(app.getPath('userData'))
  const comics=new ComicStore(app.getPath('userData'),path.join(path.dirname(defaultFolder),'漫画'))
  let imageJobs=0
  protocol.handle('wzcomic',async request=>{
    try{const url=new URL(request.url),parts=url.pathname.split('/').filter(Boolean);if(url.hostname!=='page'||parts.length!==2||request.method!=='GET')return new Response(null,{status:404});while(imageJobs>=3)await new Promise(resolve=>setTimeout(resolve,20));imageJobs++;
      try{const buffer=await comics.image(decodeURIComponent(parts[0]),decodeURIComponent(parts[1]));const asset=comics.resource(decodeURIComponent(parts[0])).pages.find(p=>p.id===decodeURIComponent(parts[1]));if(asset?.pdfPage)return new Response(new Uint8Array(buffer),{headers:{'Content-Type':'application/pdf','Cache-Control':'private, max-age=300','Access-Control-Allow-Origin':'*'}});const size=comicImageSize(buffer);let data=buffer,mime=/\.jpe?g$/i.test(asset?.name||'')?'image/jpeg':/\.webp$/i.test(asset?.name||'')?'image/webp':/\.gif$/i.test(asset?.name||'')?'image/gif':/\.bmp$/i.test(asset?.name||'')?'image/bmp':'image/png';if(url.searchParams.has('thumb')){const image=nativeImage.createFromBuffer(buffer);if(image.isEmpty())return new Response(null,{status:422});data=image.resize({width:140}).toJPEG(75);mime='image/jpeg'}return new Response(new Uint8Array(data),{headers:{'Content-Type':mime,'Cache-Control':'private, max-age=300','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff','X-Image-Width':String(size.width),'X-Image-Height':String(size.height)}})}finally{imageJobs--}
    }catch{return new Response(null,{status:404})}
  })
  const dropped=new DropImports(path.join(app.getPath('userData'),'novel-import-sources.json'),atomicJson)
  const activity=new ActivityStore(app.getPath('userData'))
  let pendingImport: { file:string; token: string; document: ImportedNovel; fileName: string; expires: number; original:ImportedNovel; history:ImportedNovel[] } | null = null
  const ai = new WritingAi(app.getPath('userData'), safeStorage, net.fetch.bind(net))
  const aiJournal = new AiJournal(path.join(app.getPath('userData'), 'ai-writing-journal'), ai, event => {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('wz:ai-journal-change', event)
  })
  const applyChrome = () => {
    const prefs = store.preferences()
    const skin = prefs.theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'graphite' : 'pure') : prefs.theme
    if (win && !win.isDestroyed()) {
      if (Math.abs(win.webContents.getZoomFactor() - prefs.uiZoom) > .001) win.webContents.setZoomFactor(prefs.uiZoom)
      if (process.platform === 'win32') win.setTitleBarOverlay({ color: themes[skin].colors[1], symbolColor: themes[skin].colors[4], height: Math.round(36 * prefs.uiZoom) })
      win.setBackgroundColor(themes[skin].colors[0])
    }
  }
  const grantedFolders = new Set([path.resolve(defaultFolder)])
  const safe = (event: IpcMainInvokeEvent) => {
    if (!win || event.sender.id !== win.webContents.id || event.senderFrame !== win.webContents.mainFrame) throw new Error('窗口身份无效。')
  }
  const handle = (channel: string, action: (...args: any[]) => unknown) => ipcMain.handle('wz:' + channel, (event, ...args) => { safe(event); return action(...args) })
  const confirmations=new Map<string,(accepted:boolean)=>void>()
  const ask=(prompt:Omit<ConfirmationPrompt,'id'>)=>new Promise<boolean>(resolve=>{
    if(!win||win.isDestroyed()){resolve(false);return}
    const id=randomUUID(),timer=setTimeout(()=>finish(false),300_000)
    const finish=(accepted:boolean)=>{clearTimeout(timer);confirmations.delete(id);resolve(accepted)}
    confirmations.set(id,finish);win.webContents.send('wz:confirmation',{...prompt,id})
  })
  handle('answer-confirmation',(id:string,accepted:boolean)=>{if(typeof accepted!=='boolean')throw Error('确认结果无效。');confirmations.get(id)?.(accepted)})
  handle('comics-list',()=>comics.list())
  handle('comics-preview',async(kind)=>{if(!['folder','zip'].includes(kind))throw Error('导入类型无效。');const pick=await dialog.showOpenDialog(win!,{title:kind==='folder'?'选择漫画文件夹（图片、PDF或电子书）':'选择PDF、EPUB、MOBI、AZW、CBZ或ZIP漫画',properties:[kind==='folder'?'openDirectory':'openFile'],...(kind==='zip'?{filters:[{name:'漫画文件',extensions:['pdf','epub','mobi','azw','cbz','zip']}]}:{})});return pick.canceled?null:comics.preview(pick.filePaths[0],progress=>win?.webContents.send('wz:comic-progress',progress))})
  handle('comics-discard',token=>comics.discard(token))
  handle('comics-commit',input=>comics.commit(input))
  handle('comics-update',(id,command)=>comics.update(id,command))
  handle('comics-relink',async id=>{const book=comics.get(id),pick=await dialog.showOpenDialog(win!,{title:'重新定位同一份漫画来源',properties:[book.sourceKind==='folder'?'openDirectory':'openFile']});return pick.canceled?null:comics.relink(id,pick.filePaths[0])})
  handle('comics-purge',async id=>{const book=comics.get(id);if(!await ask({title:'永久删除漫画',message:book.managed?'这会删除文舟托管副本和阅读记录。原导入文件不受影响。':'这只删除文舟收藏及阅读记录，原漫画文件保留。',danger:true}))return;if(!await ask({title:'最后确认',message:'永久删除后无法在漫画回收站恢复，确认继续？',danger:true}))return;comics.purge(id)})
  handle('comics-export',async id=>{const b=comics.get(id),pick=await dialog.showSaveDialog(win!,{title:'导出漫画阅读记录',defaultPath:b.title+'-阅读记录.json',filters:[{name:'阅读记录',extensions:['json']}]});if(pick.canceled||!pick.filePath)return false;atomicJson(pick.filePath,{version:1,type:'wenzhou-comic-reading',book:b});return true})
  handle('boot', () => {let activityData={};let activityWarning:string|undefined;try{activityData=activity.list()}catch{activityWarning='上次使用记录暂时无法读取，原文件已保留；作品仍可正常打开。'}return{ library: store.library(), preferences: store.preferences(), defaultFolder, backupFolder: store.backupFolder, todayWords: store.todayWords(), version: app.getVersion(),activity:activityData,...(activityWarning?{activityWarning}:{}) }})
  handle('activity',(id,command)=>{if(!store.library().some(b=>b.id===id&&!b.deletedAt))throw Error('作品已移入回收站或不在书架中。');return activity.state(id,command)})
  handle('open', (id: string) => store.open(id))
  handle('create', (input) => {
    if (input.folder && !grantedFolders.has(path.resolve(input.folder))) throw new Error('请使用“选择文件夹”授予作品目录。')
    return store.create(input)
  })
  handle('save-draft',(id:string,input:ChapterInput,revision:number)=>{if(!store.library().some(b=>b.id===id&&!b.deletedAt))throw Error('作品不在书架中。');drafts.save(id,input,revision)})
  handle('recovery-drafts',(id:string)=>drafts.list(store.open(id)))
  handle('save', (id: string, input: ChapterInput, revision: number) => {const receipt=store.saveChapter(id,input,revision);try{drafts.acknowledge(id,input)}catch{}return receipt})
  handle('mutate', (id: string, mutation: BookMutation) => store.mutate(id, mutation))
  handle('trash', (id: string, restore: boolean) => store.trashBook(id, restore))
  handle('shelf-catalog', command=>store.shelfCatalog(command))
  handle('fonts', () => installedFonts())
  handle('ai-list', () => ai.list())
  handle('ai-save', input => ai.save(input))
  handle('ai-delete', id => ai.delete(id))
  handle('ai-models', id => ai.models(id))
  handle('ai-generate', input => ai.generate(input))
  handle('ai-cancel', id => ai.cancel(id))
  handle('ai-journal-list', (bookId, before) => aiJournal.list(bookId, before))
  handle('ai-journal-get', (bookId, id) => aiJournal.get(bookId, id))
  handle('ai-journal-start', (input: AiJobStart) => {
    if (input && isStoryTask(input.task)) {
      const project = store.open(input.bookId)
      const at = project.chapters.findIndex(item => item.id === input.chapterId && !item.deletedAt)
      const chapter = project.chapters[at]
      if (!chapter || !input.source || chapter.body.slice(input.source.from, input.source.to) !== input.source.text
        || chapterFingerprint(chapter.body) !== input.source.fingerprint) throw new Error('正文已变化，请重新打开此任务。')
      if (input.task === '定稿整理' && chapter.status !== 'final') throw new Error('请先将当前章标记为定稿。')
      if (input.references !== undefined && (!Array.isArray(input.references) || input.references.length > 12
        || input.references.some(entry => {
          if (!entry || typeof entry.text !== 'string') return true
          const earlier = project.chapters.findIndex(item => item.id === entry.chapterId && !item.deletedAt)
          return earlier < 0 || earlier >= at || project.chapters[earlier].body.slice(entry.from, entry.from + entry.text.length) !== entry.text
        }))) throw new Error('引用已变动，只能引用当前章之前的原文。请重新勾选。')
    }
    return aiJournal.start(input)
  })
  handle('ai-journal-stop', (bookId, id) => aiJournal.stop(bookId, id))
  handle('ai-journal-applied', (bookId, id) => aiJournal.markApplied(bookId, id))
  handle('ai-journal-review-decision', (bookId, id, issueId, decision) => aiJournal.decideReview(bookId, id, issueId, decision))
  handle('ai-journal-story-accept', (bookId, id, selected) => {
    const record = aiJournal.get(bookId, id)
    if (record.analysis?.kind !== 'records' || !Array.isArray(selected) || !selected.length || selected.length > 24
      || new Set(selected).size !== selected.length) throw new Error('请选择要保存的定稿记录。')
    const entries = record.analysis.entries.filter(entry => selected.includes(entry.id))
    if (entries.length !== selected.length) throw new Error('部分定稿候选已失效。')
    const project = store.mutate(bookId, { kind: 'story-accept', chapterId: record.chapterId, fingerprint: record.source.fingerprint, entries })
    if (record.status === 'ready' && record.analysis.entries.every(entry => project.book.storyRecords?.some(saved => !saved.deletedAt && sameStoryRecord(saved, entry)))) {
      aiJournal.markApplied(bookId, id)
    }
    return project
  })
  handle('ai-journal-save', (bookId, id) => aiJournal.retrySave(bookId, id))
  handle('ai-journal-remove', (bookId, id) => aiJournal.remove(bookId, id))
  handle('appearance', (skin: keyof typeof themes) => {
    if (!Object.hasOwn(themes, skin)) throw new Error('主题无效。')

    if (process.platform === 'win32') win!.setTitleBarOverlay({ color: themes[skin].colors[1], symbolColor: themes[skin].colors[4], height: Math.round(36 * store.preferences().uiZoom) })
  })
  handle('import-cover', async () => {
    const result = await dialog.showOpenDialog(win!, { title: '选择小说封面', filters: [{ name: '封面图片', extensions: ['jpg', 'jpeg', 'png', 'webp'] }], properties: ['openFile'] })
    if (result.canceled || !result.filePaths.length) return null
    const file = result.filePaths[0]
    if (fs.statSync(file).size > 20 * 1024 * 1024) throw new Error('封面图片请控制在 20 MB 内。')
    const image = nativeImage.createFromBuffer(fs.readFileSync(file))
    if (image.isEmpty()) throw new Error('无法读取这张图片，请选择 JPG、PNG 或 WebP。')
    const size = image.getSize(), scale = Math.min(1, 900 / size.width, 1350 / size.height)
    const resized = image.resize({ width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)), quality: 'best' })
    const encoded = resized.toJPEG(85).toString('base64')
    if (encoded.length > 1_400_000) throw new Error('图片细节过多，请缩小图片后重新导入。')
    return 'data:image/jpeg;base64,' + encoded
  })
  handle('purge', async (targets) => {
    const plan = store.describePurge(targets)
    const detail = plan.labels.slice(0, 8).map(s => '• ' + s).join('\n') + (plan.labels.length > 8 ? '\n……' : '') + '\n\n章节及分卷会连同其中正文、历史快照和场景删除；人物会连同关系删除。独立备份文件会保留。'
    if(!await ask({title:'彻底删除 · 第一次确认',message:`彻底删除选中的 ${plan.targets.length} 项内容？`,detail,confirmLabel:'继续确认',danger:true}))return false
    if(!await ask({title:'彻底删除 · 最终确认',message:'删除后，无法通过回收站恢复。',detail:'请再次确认要删除以上内容的原文件和历史快照。独立备份不在本次删除范围内。',confirmLabel:'彻底删除',danger:true}))return false
    store.purge(plan.targets)
    return true
  })
  handle('folder', async () => {
    const result = await dialog.showOpenDialog(win!, { title: '选择作品保存位置', defaultPath: defaultFolder, properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return null
    const folder = path.resolve(result.filePaths[0]); grantedFolders.add(folder); return folder
  })
  handle('import', async (id: string) => {
    const result = await dialog.showOpenDialog(win!, { title: '向当前作品导入文稿', filters: [{ name: '文稿', extensions: novelExtensions }], properties: ['openFile'] })
    if (result.canceled) return null
    const document = await parseNovel(result.filePaths[0])
    store.backup(id)
    return store.importChapters(id, document.chapters)
  })
  const previewNovel=async(file:string)=>{
    pendingImport = null
    const document = await parseNovel(file), token = randomUUID()
    pendingImport = { file, token, document, fileName: path.basename(file), expires: Date.now() + 600_000,original:document,history:[] }
    return { token, fileName: path.basename(file), format: document.format, title: document.title, chapterCount: document.chapters.length, wordCount: document.chapters.reduce((n, c) => n + countWords(c.content), 0), warnings: document.warnings, chapters: document.chapters.map(c => ({ title: c.title, wordCount: countWords(c.content),role:c.role||inferChapterRole(c.title,document.title,c.content) })), selected:{index:0,body:document.chapters[0].content},canUndo:false, excerpt: document.chapters[0].content.slice(0, 1200) }
  }
  handle('preview-novel-import',async()=>{const selected=await dialog.showOpenDialog(win!,{title:'导入小说到书架',filters:[{name:'小说文件',extensions:novelExtensions}],properties:['openFile']});return selected.canceled?null:previewNovel(selected.filePaths[0])})
  handle('register-drop',(file:string)=>dropped.register(file,store.library(),comics.list()))
  handle('drop-preview',async(token:string,kind:'novel'|'comic')=>{if(!['novel','comic'].includes(kind))throw Error('导入方式无效。');const file=dropped.resolve(token,kind);return kind==='novel'?{kind,preview:await previewNovel(file)}:{kind,preview:await comics.preview(file,progress=>win?.webContents.send('wz:comic-progress',progress))}})
  handle('revise-novel-import',(token:string,command:ImportReviewCommand)=>{
    if(!pendingImport||pendingImport.token!==token||Date.now()>pendingImport.expires)throw Error('导入预览已过期，请重新选择文件。')
    if(!command||typeof command!=='object')throw Error('校对操作无效。')
    const pending=pendingImport;let index='index'in command?command.index:0
    if(command.kind==='undo'){if(pending.history.length)pending.document=pending.history.pop()!}
    else if(command.kind==='reset'){pending.history=[...pending.history,pending.document].slice(-20);pending.document=pending.original}
    else{const chapters=reviewChapters(pending.document,command);if(command.kind!=='select'){pending.history=[...pending.history,pending.document].slice(-20);pending.document={...pending.document,chapters}}}
    const document=pending.document;index=Math.max(0,Math.min(document.chapters.length-1,index));pending.expires=Date.now()+600_000
    return{token,fileName:pending.fileName,format:document.format,title:document.title,chapterCount:document.chapters.length,wordCount:document.chapters.reduce((n,c)=>n+countWords(c.content),0),warnings:document.warnings,chapters:document.chapters.map(c=>({title:c.title,wordCount:countWords(c.content),role:c.role||inferChapterRole(c.title,document.title,c.content)})),selected:{index,body:document.chapters[index].content},canUndo:pending.history.length>0,excerpt:document.chapters[index].content.slice(0,1200)}
  })
  handle('discard-novel-import', (token: string) => { if (pendingImport?.token === token) pendingImport = null })
  handle('commit-novel-import', (token: string, input: { title: string; author: string }) => {
    if (!pendingImport || pendingImport.token !== token || Date.now() > pendingImport.expires) throw new Error('导入预览已过期，请重新选择文件。')
    const pending = pendingImport
    const project = store.create({ title: input.title, author: input.author, description: '导入自：' + pending.fileName + '（' + pending.document.format + '文字版）', targetWords: 0 }, pending.document.chapters.map(c=>({...c,role:c.role||inferChapterRole(c.title,pending.document.title,c.content)})))
    pendingImport = null
    try{dropped.remember(pending.file,project.book.id)}catch{}
    return project
  })
  handle('reading-state', (bookId: string, command) => reading.state(bookId, command))
  handle('attach-epub',async(id:string)=>{
    store.open(id)
    const picked=await dialog.showOpenDialog(win!,{title:'选择同一本原书，补充插图与脚注',filters:[{name:'EPUB原书',extensions:['epub']}],properties:['openFile']})
    if(picked.canceled)return null
    const document=await parseNovel(picked.filePaths[0]);return store.attachReadingEdition(id,document.chapters)
  })
  handle('export-annotations',async(id:string,format:'md'|'json',filter)=>{
    const p=store.open(id),content=exportAnnotations(p,format,filter,reading.state(id).colorLabels)
    const result=await dialog.showSaveDialog(win!,{title:'导出筛选后的批注',defaultPath:p.book.title.replace(/[<>:"/\\|?*]/g,'_')+'-批注.'+format,filters:[{name:format==='md'?'Markdown摘录':'JSON批注档案',extensions:[format]}]})
    if(result.canceled||!result.filePath)return null
    const temp=result.filePath+'.wenzhou-'+randomUUID()+'.tmp';let fd:number|undefined
    try{fd=fs.openSync(temp,'wx');fs.writeFileSync(fd,content,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(temp,result.filePath)}finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(temp))fs.unlinkSync(temp)}
    return result.filePath
  })
  handle('import-material', async () => {
    const result = await dialog.showOpenDialog(win!, { title: '导入设定或灵感文档', filters: [{ name: 'UTF-8 文本', extensions: ['md', 'txt'] }], properties: ['openFile'] })
    if (result.canceled) return null
    const file = result.filePaths[0]
    if (fs.statSync(file).size > 2 * 1024 * 1024) throw new Error('资料文件请控制在 2 MB 内。')
    const content = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file))
    if (content.length > 1000000) throw new Error('资料超过一百万字符，请拆分后导入。')
    return content
  })
  handle('export', async (id: string, options: ExportOptions) => {
    const content = store.exportText(id, options), book = store.open(id).book
    const result = await dialog.showSaveDialog(win!, { title: '导出作品', defaultPath: `${book.title.replace(/[<>:"/\\|?*]/g, '_')}.${options.format}`, filters: [{ name: options.format === 'txt' ? '纯文本' : 'Markdown', extensions: [options.format] }] })
    if (result.canceled || !result.filePath) return null
    // Native save dialog obtains overwrite consent. Replace from a flushed same-directory temporary file.
    const temporary = result.filePath + '.wenzhou-' + Date.now() + '.tmp'
    let descriptor: number | undefined
    try {
      descriptor = fs.openSync(temporary, 'wx'); fs.writeFileSync(descriptor, (options.format === 'txt' ? '\uFEFF' : '') + content, 'utf8'); fs.fsyncSync(descriptor); fs.closeSync(descriptor); descriptor = undefined
      fs.renameSync(temporary, result.filePath)
    } finally { if (descriptor !== undefined) fs.closeSync(descriptor); if (fs.existsSync(temporary)) fs.unlinkSync(temporary) }
    return result.filePath
  })
  handle('history', (id: string, chapterId: string) => store.history(id, chapterId))
  handle('snapshot', (id: string, chapterId: string) => store.snapshot(id, chapterId))
  handle('delete-snapshots', (id: string, chapterId: string, command: { ids?: string[]; keep?: number }) => store.deleteSnapshots(id, chapterId, command))
  handle('restore-snapshot', (id: string, chapterId: string, snapshotId: string) => store.restoreSnapshot(id, chapterId, snapshotId))
  handle('backup', (id: string) => store.backup(id))
  handle('backups', (id: string) => store.backups(id))
  handle('manuscript-sync-export', async (id: string) => {
    const book = store.open(id).book
    const pick = await dialog.showSaveDialog(win!, { title: '导出稿件同步文件',
      defaultPath: book.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 80) + syncSuffix,
      filters: [{ name: '文舟同步文件', extensions: ['json'] }],
    })
    if (pick.canceled || !pick.filePath) return null
    atomicJson(pick.filePath, await store.exportManuscriptSync(id))
    return pick.filePath
  })
  handle('manuscript-sync-import', async (id?: string) => {
    const pick = await dialog.showOpenDialog(win!, { title: '接收稿件同步文件', properties: ['openFile'],
      filters: [{ name: '文舟同步文件', extensions: ['json'] }],
    })
    if (pick.canceled || !pick.filePaths[0]) return null
    const file = pick.filePaths[0]
    if (fs.statSync(file).size > syncByteLimit) throw new Error('同步文件超过 100 MB。')
    const packet = parseManuscriptFile(JSON.parse(fs.readFileSync(file, 'utf8')))
    const target = store.manuscriptSyncTarget(packet, id)
    const confirmed = await ask({ title: '接收稿件同步文件',
      message: target ? '将同步到「' + target.book.title + '」。' : '将在本机建立「' + packet.title + '」。',
      detail: '文件包含 ' + packet.chapters.length + ' 章。两边都改过的正文将保留冲突副本。',
      confirmLabel: '接收稿件',
    })
    return confirmed ? store.importManuscriptSync(packet, target?.book.id ?? id) : null
  })
  handle('restore-backup', async () => {
    const result = await dialog.showOpenDialog(win!, { title: '从备份恢复为新作品', defaultPath: store.backupFolder, filters: [{ name: '文舟备份', extensions: ['json'] }], properties: ['openFile'] })
    if(result.canceled)return null;const file=result.filePaths[0];if(fs.statSync(file).size>100*1024*1024)throw Error('备份超过100 MB上限。');const info=JSON.parse(fs.readFileSync(file,'utf8'));if(info.format!=='haijing-wenzhou-backup')throw Error('所选文件不是文舟备份。');if(!await ask({title:'预览备份并恢复',message:'将恢复“'+String(info.book?.title||'未命名').slice(0,160)+'”为独立副本。原作品保持不变。',detail:'备份时间：'+String(info.createdAt||'未知')+'\n章节数：'+String(info.chapters?.length||0)+'\n文件大小：'+(fs.statSync(file).size/1024/1024).toFixed(1)+' MB',confirmLabel:'恢复为独立副本'}))return null;return store.restoreBackup(file)
  })
  handle('preferences', (patch: Partial<Preferences>) => { const prefs = store.preferences(patch); if ('theme' in patch || 'uiZoom' in patch) applyChrome(); return prefs })
  handle('reveal', async (id?: string) => {
    const folder = id ? store.open(id).folder : store.backupFolder
    fs.mkdirSync(folder, { recursive: true }); const error = await shell.openPath(folder); if (error) throw new Error(error)
  })
  handle('confirm', async (message: string) => {
    return ask({title:'确认操作',message:String(message).slice(0,2000),danger:/删除|清空|放弃|移.*回收/.test(String(message))})
  })
  handle('source', () => shell.openExternal('https://github.com/EthanYoQ/AI-Novel-Writer'))
  ipcMain.on('wz:close-ready', event => { if (win && event.sender.id === win.webContents.id && event.senderFrame === win.webContents.mainFrame) { approvedClose = true; win.close() } })
  win = new BrowserWindow({ width: 1440, height: 960, minWidth: 900, minHeight: 620, titleBarStyle: 'hidden', ...(process.platform === 'win32' ? { titleBarOverlay: { color: '#faf9f5', symbolColor: '#20363a', height: 36 } } : {}), title: '海京·文舟', icon: path.join(app.getAppPath(), 'wenzhou.ico'), backgroundColor: '#f4f2ec', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
  win.setMenu(null)
  win.webContents.on('did-finish-load', applyChrome)
  nativeTheme.on('updated', applyChrome)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.on('close', event => {
    if (approvedClose) return
    event.preventDefault()
    if (closeRequestedAt && Date.now() - closeRequestedAt > 8000) {
      const answer = dialog.showMessageBoxSync(win!, { type: 'warning', message: '写作窗口暂未响应，可能有尚未保存的内容。', buttons: ['返回等待', '仍然关闭'], defaultId: 0, cancelId: 0 })
      if (answer === 1) { approvedClose = true; win!.close(); return }
    }
    closeRequestedAt = Date.now(); win!.webContents.send('wz:close-request')
  })
  win.on('closed', () => { for(const finish of confirmations.values())finish(false);aiJournal.interrupt();ai.dispose(); nativeTheme.removeListener('updated', applyChrome); win = null })
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  void win.loadFile(path.join(app.getAppPath(), 'dist-wenzhou', 'index.html'))
})
app.on('window-all-closed', () => app.quit())
