import {planChapterBatch,recoverChapterTransaction,writeChapterTransaction} from './chapter-management'
import {validateIllustrations,remapIllustrations,validateInk} from '../../src/wenzhou/manuscript-media'
import {locateSource} from '../../src/wenzhou/knowledge-model'
import {shelfCatalog,validateBookShelf} from './shelf'
import {validateCoverOptions} from '../../src/wenzhou/cover-model'
import {validateEpubReading} from '../../src/wenzhou/epub-reading-model'
import {validateShortcuts} from '../../src/wenzhou/shortcuts-model'
import {visibleBookGroups,type ShelfCommand} from '../../src/wenzhou/shelf-model'
import {acceptRecognition,acceptOffline} from './recognition'
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { createManuscriptFile, mergeManuscript, syncByteLimit, validateManuscriptSync, type ManuscriptFile } from '../../src/wenzhou/manuscript-sync'
import { isRelationshipKind } from '../../src/wenzhou/relationship-kinds'
import { splitNovelText, decodeNovelText, type ImportedChapter } from './novel-import'
import {NOVEL_IMPORT_MAX_BYTES} from './import-size'
import { themes } from '../../src/wenzhou/themes'
import { validateStory, mutateStory } from './story-storage'
import { validateKnowledge, mutateKnowledge } from './knowledge-storage'
import type { KnowledgeMutation } from '../../src/wenzhou/knowledge-model'
import {
  countWords, defaultPreferences, projectWords, navigationTabs,
  type Book, type Chapter, type Project, type Preferences, type LibraryItem, type Person, type Scene,
  type BookMutation, type ChapterInput, type Snapshot, type SaveReceipt, type ExportOptions, type BackupItem, type PurgeTarget,
} from '../../src/wenzhou/types'

const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const now = () => new Date().toISOString()
const manuscriptHash = (value: string) => createHash('sha256').update(value).digest('hex')
function validateImportedChapters(chapters: readonly ImportedChapter[]) {
  if (!chapters.length || chapters.length > 1000) throw new Error('单次导入需要1至1000章。')
  if (chapters.reduce((sum, c) => sum + c.content.length, 0) > 10_000_000) throw new Error('导入正文请少于一千万字符。')
  for (const c of chapters) { title(c.title); text(c.content, '导入正文');validateEpubReading(c.reading) }
  if(chapters.reduce((n,c)=>n+(c.reading?.images.reduce((sum,i)=>sum+i.src.length,0)||0),0)>32_000_000)throw Error('EPUB插图资源总量超过上限。')
}
function validId(id: unknown): asserts id is string { if (typeof id !== 'string' || !ID.test(id)) throw new Error('文稿身份无效，请重新打开作品。') }
function text(value: unknown, label: string, max = 10_000_000): string {
  if (typeof value !== 'string' || value.length > max) throw new Error(`${label}格式不正确或内容过长。`)
  return value
}
function title(value: unknown): string { const result = text(value, '名称', 160).trim(); if (!result) throw new Error('名称不能为空。'); return result }
function integer(value: unknown, min: number, max: number): number { if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error('数值超出了允许范围。'); return value }

/** A saved receipt is returned only after a same-directory, flushed atomic replacement. */
export function atomicJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`)
  let handle: number | undefined
  try {
    handle = fs.openSync(temporary, 'wx', 0o600)
    fs.writeFileSync(handle, JSON.stringify(value, null, 2), 'utf8')
    fs.fsyncSync(handle)
    fs.closeSync(handle); handle = undefined
    // Keep the previous complete file for manual recovery, including a failed subsequent write.
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.previous')
    for (let attempt = 0; ; attempt++) {
      try { fs.renameSync(temporary, file); break } catch (error) {
        if (process.platform !== 'win32' || attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1))
      }
    }
  } finally {
    if (handle !== undefined) fs.closeSync(handle)
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
  }
}
function readJson<T>(file: string): T {
  const stat = fs.statSync(file)
  if (stat.size > 100 * 1024 * 1024) throw new Error('文件超过 100 MB，请分章导入。')
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T } catch { throw new Error(`无法读取“${path.basename(file)}”。原文件已保留，请从备份恢复。`) }
}
function validateChapter(value: Chapter, volumeIds: Set<string>): Chapter {
  validateEpubReading(value?.reading);validateIllustrations(value?.illustrations,value.body)
  if(value.role!==undefined&&!['body','frontmatter','backmatter'].includes(value.role))throw Error('章节分类无效。')
  if (!value || typeof value !== 'object') throw new Error('章节内容无效。')
  validId(value.id); validId(value.volumeId)
  if (!volumeIds.has(value.volumeId)) throw new Error('章节所属卷不存在。')
  title(value.title); text(value.body, '正文'); text(value.notes, '章节备忘', 100_000)
  integer(value.revision, 0, Number.MAX_SAFE_INTEGER)
  if (!['draft', 'final'].includes(value.status)) throw new Error('章节状态无效。')
  text(value.createdAt, '创建时间', 50); text(value.updatedAt, '修改时间', 50)
  if (value.deletedAt !== undefined) text(value.deletedAt, '删除时间', 50)
  value.wordCount = countWords(value.body)
  return value
}
function validatePerson(person: Person): Person {
  validId(person.id)
  for (const key of ['name', 'role', 'age', 'identity', 'goal', 'conflict', 'habits', 'confirmed', 'tentative', 'relations'] as const) text(person[key], '人物资料', 100_000)
  title(person.name)
  if (person.deletedAt !== undefined) text(person.deletedAt, '删除时间', 50)
  if (person.graphPosition) { integer(person.graphPosition.x, -10000, 10000); integer(person.graphPosition.y, -10000, 10000) }
  return person
}
function validateScene(scene: Scene, chapterIds: Set<string>): Scene {
  validId(scene.id); validId(scene.chapterId)
  if (!chapterIds.has(scene.chapterId)) throw new Error('场景关联的章节不存在。')
  for (const key of ['title', 'summary', 'pov', 'place', 'time', 'conflict'] as const) text(scene[key], '场景资料', 100_000)
  title(scene.title); return scene
}
function validateBook(book: Book): Book {
  if (!book || book.format !== 'haijing-wenzhou' || book.version !== 1) throw new Error('这不是当前版本的文舟作品。')
  validId(book.id); title(book.title); text(book.author, '笔名', 160); text(book.description, '简介', 100_000)
  if (book.cover !== undefined) {
    validateCoverOptions(book.cover)
    text(book.cover.image, '封面图片', 1_500_000)
    if (book.cover.image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(book.cover.image)) throw new Error('请通过本地图片选择器导入封面。')
  }
  integer(book.targetWords, 0, 100_000_000); text(book.createdAt, '创建时间', 50); text(book.updatedAt, '修改时间', 50)
  if (!Array.isArray(book.volumes) || !book.volumes.length || book.volumes.length > 500 || !Array.isArray(book.chapterIds) || book.chapterIds.length > 10_000) throw new Error('作品目录无效。')
  book.volumes.forEach(v => { validId(v.id); title(v.title) }); book.chapterIds.forEach(validId)
  if (new Set(book.chapterIds).size !== book.chapterIds.length || new Set(book.volumes.map(v => v.id)).size !== book.volumes.length) throw new Error('作品中存在重复的目录身份。')
  if (!Array.isArray(book.people) || !Array.isArray(book.scenes)) throw new Error('作品资料无效。')
  book.people.forEach(validatePerson); book.scenes.forEach(s => validateScene(s, new Set(book.chapterIds)))
  if (new Set(book.people.map(p => p.id)).size !== book.people.length || new Set(book.scenes.map(s => s.id)).size !== book.scenes.length) throw new Error('资料身份重复。')
  if (book.relationships !== undefined && (!Array.isArray(book.relationships) || book.relationships.length > 10000)) throw new Error('人物关系无效。')
  for (const relation of book.relationships ?? []) {
    validId(relation.id); validId(relation.from); validId(relation.to); title(relation.label)
    if (!book.people.some(p => p.id === relation.from) || !book.people.some(p => p.id === relation.to) || relation.from === relation.to) throw new Error('关系两端必须为不同的已有角色。')
    if (!isRelationshipKind(relation.kind)) throw new Error('关系类型无效。')
    if (relation.direction !== undefined && !['both','forward'].includes(relation.direction)) throw new Error('关系方向无效。')
    if (relation.notes !== undefined) text(relation.notes, '关系说明', 100_000)
  }
  if(book.shelf)validateBookShelf(book.shelf)
  validateStory(book)
  validateManuscriptSync(book.manuscriptSync)
  validateKnowledge(book);validateInk(book.inkStrokes,book.chapterIds)
  text(book.world, '设定', 1_000_000); text(book.ideas, '灵感', 1_000_000)
  return book
}

export class LocalWritingStore {
  readonly libraryFile: string
  readonly preferencesFile: string
  readonly backupFolder: string
  private lastBackups = new Map<string, number>()
  private snapshotTimes = new Map<string, number>()
  private snapshotCache = new Map<string, { mtimeMs: number; size: number; snapshot: Snapshot }>()
  constructor(readonly profile: string, readonly defaultFolder: string) {
    this.libraryFile = path.join(profile, 'library.json')
    this.preferencesFile = path.join(profile, 'preferences.json')
    this.backupFolder = path.join(path.dirname(defaultFolder), '备份')
    fs.mkdirSync(profile, { recursive: true })
    fs.mkdirSync(defaultFolder, { recursive: true })
  }
  library(): LibraryItem[] {
    if (!fs.existsSync(this.libraryFile)) return []
    const items = readJson<LibraryItem[]>(this.libraryFile)
    if (!Array.isArray(items)) throw new Error('书架目录损坏，已保留原文件，请联系维护者恢复。')
    for (const item of items) { validId(item.id); text(item.folder, '作品目录', 32_768); if (!path.isAbsolute(item.folder)) throw new Error('作品路径无效。') }
    return items
  }
  preferences(patch?: Partial<Preferences>): Preferences {
    const stored = fs.existsSync(this.preferencesFile) ? readJson<Preferences>(this.preferencesFile) : defaultPreferences
    const value = { ...defaultPreferences, ...stored, ...patch, reader:{...defaultPreferences.reader,...stored.reader,...patch?.reader},shortcuts:validateShortcuts({...stored.shortcuts,...patch?.shortcuts}) }
    const r=value.reader
    for(const key of ['autoHide','spoilerSafe'] as const)if(r[key]!==undefined&&typeof r[key]!=='boolean')throw Error('阅读体验设置无效。')
    if(!['scroll','single','double'].includes(r.layout))throw Error('阅读翻页模式无效。')
    if(r.theme!=='follow'&&!Object.hasOwn(themes,r.theme))throw Error('阅读主题无效。')
    text(r.fontFamily,'阅读字体',100);integer(r.fontSize,10,96);integer(r.lineHeight,1.3,2.8);integer(r.paragraphGap,0,36)
    if(r.contentWidth!==0)integer(r.contentWidth,480,1280)
    if(typeof r.indent!=='boolean')throw Error('阅读缩进设置无效。')
    // One additive migration: retain all five legacy tab positions and append Reading.
    if (Array.isArray(value.navigationOrder) && value.navigationOrder.length === 5 && !value.navigationOrder.includes('read') && new Set(value.navigationOrder).size === 5 && value.navigationOrder.every(id => navigationTabs.includes(id))) value.navigationOrder = [...value.navigationOrder, 'read']
    text(value.uiFontFamily, '界面字体', 100); integer(value.uiZoom, .75, 1.75)
    if (value.theme !== 'system' && !Object.hasOwn(themes, value.theme)) throw new Error('主题无效。')
    if(value.writerTheme!==undefined&&value.writerTheme!=='follow'&&!Object.hasOwn(themes,value.writerTheme))throw Error('正文主题无效。');
    text(value.fontFamily, '字体', 100); integer(value.fontSize, 10, 96); integer(value.lineHeight, 1.3, 2.8)
    integer(value.contentWidth, 480, 1280); integer(value.paragraphGap, 0, 36); integer(value.dailyGoal, 100, 100_000); integer(value.backupMinutes, 5, 120)
    integer(typeof value.snapshotLimit === 'number' ? value.snapshotLimit : defaultPreferences.snapshotLimit, 0, 10_000)
    if (typeof value.indent !== 'boolean') throw new Error('缩进设置无效。')
    if (!['top','bottom','left','right'].includes(value.navigationPosition)) throw new Error('导航位置无效。')
    if (!Array.isArray(value.navigationOrder) || value.navigationOrder.length !== navigationTabs.length || new Set(value.navigationOrder).size !== navigationTabs.length || value.navigationOrder.some(id => !navigationTabs.includes(id))) throw new Error('导航顺序无效。')
    integer(value.leftPanelWidth, 180, 480); integer(value.rightPanelWidth, 200, 560)
    if (typeof value.leftPanelHidden !== 'boolean' || typeof value.rightPanelHidden !== 'boolean') throw new Error('侧栏设置无效。')
    if (patch) atomicJson(this.preferencesFile, value)
    return value
  }
  shelfCatalog(command?:ShelfCommand){return shelfCatalog(this.profile,this.library().flatMap(b=>b.shelf?[b.shelf]:[]),atomicJson,command)}
  private entry(id: string): LibraryItem { validId(id); const item = this.library().find(x => x.id === id); if (!item) throw new Error('书架中没有这部作品。'); return item }
  private chapterUndo=new Map<string,{token:string;before:{chapterIds:string[];chapters:Pick<Chapter,'id'|'volumeId'|'deletedAt'|'trashedWithVolume'>[]};after:{chapterIds:string[];chapters:Pick<Chapter,'id'|'revision'>[]};ids:string[];expires:number}>()
  private recoverChapters(folder:string){return recoverChapterTransaction(folder,atomicJson,validateBook,validateChapter)}
  open(id: string): Project {
    const entry = this.entry(id)
    const recovered=this.recoverChapters(entry.folder)
    const book = validateBook(readJson<Book>(path.join(entry.folder, 'book.json')))
    if (book.id !== id) throw new Error('作品目录与书架记录不匹配。')
    const volumes = new Set(book.volumes.map(v => v.id))
    const chapters = book.chapterIds.map(chapterId => validateChapter(readJson<Chapter>(path.join(entry.folder, 'chapters', chapterId + '.json')), volumes))
    if (chapters.some((c, i) => c.id !== book.chapterIds[i])) throw new Error('章节文件与目录不匹配。')
    const result={book,chapters,folder:entry.folder};if(recovered)try{this.updateLibrary(result)}catch{}return result
  }
  private updateLibrary(project: Project): void {
    const items = this.library()
    const previous = items.find(x => x.id === project.book.id)
    const updated: LibraryItem = {
      id: project.book.id, folder: project.folder, title: project.book.title, author: project.book.author, description: project.book.description,
      ...(project.book.cover ? { cover: project.book.cover } : {}),
      ...(project.book.shelf ? { shelf:project.book.shelf } : {}),
      updatedAt: project.chapters.reduce((latest, c) => c.updatedAt > latest ? c.updatedAt : latest, project.book.updatedAt),
      wordCount: projectWords(project), chapterCount: project.chapters.filter(c => !c.deletedAt).length,
      manuscriptSyncId: project.book.manuscriptSync?.id,
      ...(previous?.deletedAt ? { deletedAt: previous.deletedAt } : {}),
    }
    atomicJson(this.libraryFile, [updated, ...items.filter(x => x.id !== updated.id)])
  }
  private saveBook(project: Project): void {
    project.book.updatedAt = now()
    validateBook(project.book)
    atomicJson(path.join(project.folder, 'book.json'), project.book)
    this.updateLibrary(project)
  }
  create(input: { title: string; author: string; description: string; targetWords: number; folder?: string }, imported?: readonly ImportedChapter[]): Project {
    if (imported) validateImportedChapters(imported)
    const bookTitle = title(input.title), author = text(input.author, '笔名', 160), description = text(input.description, '简介', 100_000)
    integer(input.targetWords, 0, 100_000_000)
    const id = randomUUID(), volumeId = randomUUID(), chapterId = randomUUID(), timestamp = now()
    const folder = path.join(input.folder ?? this.defaultFolder, `${bookTitle.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[ .]+$/g, '').slice(0, 60) || '作品'}-${id.slice(0, 8)}`)
    fs.mkdirSync(folder, { recursive: true })
    const book: Book = { format: 'haijing-wenzhou', version: 1, id, title: bookTitle, author, description, targetWords: input.targetWords,
      createdAt: timestamp, updatedAt: timestamp, volumes: [{ id: volumeId, title: '第一卷' }], chapterIds: [chapterId], people: [], scenes: [], world: '', ideas: '',shelf:{groups:[],tags:[],form:'',usage:imported?'reading':'creation'} }
    const chapter: Chapter = { id: chapterId, volumeId, title: '未命名', body: '', notes: '', status: 'draft', revision: 0, createdAt: timestamp, updatedAt: timestamp }
    const chapters: Chapter[] = imported ? imported.map((entry, i) => ({ ...chapter, id: i ? randomUUID() : chapterId, title: entry.title, body: entry.content, ...(entry.role?{role:entry.role}:{}),...(entry.reading?{reading:entry.reading}:{}), status: 'final', wordCount: countWords(entry.content) })) : [chapter]
    book.chapterIds = chapters.map(c => c.id)
    for (const entry of chapters) atomicJson(this.chapterFile(folder, entry.id), entry)
    const project = { book, chapters, folder }
    this.saveBook(project)
    return project
  }
  private chapterFile(folder: string, id: string): string { validId(id); return path.join(folder, 'chapters', id + '.json') }
  private historyFolder(folder: string, id: string): string { validId(id); return path.join(folder, 'history', id) }
  private recordSnapshot(folder: string, chapter: Chapter, kind: Snapshot['kind']): Snapshot {
    const snapshot: Snapshot = { id: randomUUID(), chapterId: chapter.id, title: chapter.title, body: chapter.body, notes: chapter.notes,
      status: chapter.status, createdAt: now(), kind, revision: chapter.revision, ...(chapter.illustrations?{illustrations:chapter.illustrations}:{}) }
    atomicJson(path.join(this.historyFolder(folder, chapter.id), snapshot.id + '.json'), snapshot)
    this.snapshotTimes.set(folder + ':' + chapter.id, Date.parse(snapshot.createdAt))
    if (kind === 'auto') { try { this.pruneAutoSnapshots(folder, chapter.id, this.preferences().snapshotLimit) } catch { /* retention is best-effort; the recorded snapshot stays */ } }
    return snapshot
  }
  /** Automatic retention keeps the newest `limit` snapshots of a chapter; older manual and restore snapshots are never pruned. */
  private pruneAutoSnapshots(folder: string, chapterId: string, limit: number): void {
    const dir = this.historyFolder(folder, chapterId)
    if (!limit || !fs.existsSync(dir)) return
    const all: Snapshot[] = []
    for (const name of this.snapshotFiles(dir)) {
      // Parsed snapshots are cached by size and mtime, so the retention pass does not re-read the whole chapter history on every save.
      const file = path.join(dir, name), stat = fs.statSync(file), cached = this.snapshotCache.get(file)
      let snapshot: Snapshot
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) snapshot = cached.snapshot
      else {
        try { snapshot = readJson<Snapshot>(file); this.snapshotCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, snapshot }) }
        catch { /* an unreadable file is left alone and does not count toward the cap */ continue }
      }
      if (snapshot.chapterId === chapterId && snapshot.kind === 'auto') all.push(snapshot)
    }
    for (const snapshot of all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(limit)) this.removeSnapshotFile(dir, snapshot.id)
  }
  /** Snapshot files are named by their identity, so the name is the only trusted source for a deletion path. */
  private snapshotFiles(dir: string): string[] { return fs.readdirSync(dir).filter(name => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.json$/i.test(name)) }
  private removeSnapshotFile(dir: string, id: string): void {
    validId(id)
    const file = path.join(dir, id + '.json')
    fs.rmSync(file, { force: true }); fs.rmSync(file + '.previous', { force: true })
    this.snapshotCache.delete(file)
  }
  saveChapter(bookId: string, input: ChapterInput, expectedRevision: number, countForStats = true): SaveReceipt {
    validId(input.id)
    const entry = this.entry(bookId)
    this.recoverChapters(entry.folder)
    const book = validateBook(readJson<Book>(path.join(entry.folder, 'book.json')))
    if (!book.chapterIds.includes(input.id)) throw new Error('这部作品中没有该章节。')
    const file = this.chapterFile(entry.folder, input.id)
    const current = validateChapter(readJson<Chapter>(file), new Set(book.volumes.map(v => v.id)))
    if (current.deletedAt) throw new Error('章节已在回收站，请先恢复后编辑。')
    if (current.revision !== expectedRevision) throw new Error('章节版本已变化。你的编辑仍在窗口内，请复制保留后重新打开章节。')
    const saved = validateChapter({ ...current, ...(current.illustrations?{illustrations:remapIllustrations(current.illustrations,current.body,input.body)}:{}), title: title(text(input.title, '章节标题', 160).trim() || '未命名'), body: text(input.body, '正文'), notes: text(input.notes, '章节备忘', 100_000),
      status: input.status, volumeId: input.volumeId, revision: current.revision + 1, updatedAt: now() }, new Set(book.volumes.map(v => v.id)))
    const warnings: string[] = []
    const historyKey = entry.folder + ':' + current.id
    if (!this.snapshotTimes.has(historyKey)) {
      const dir = this.historyFolder(entry.folder, current.id)
      const last = fs.existsSync(dir) ? Math.max(0, ...fs.readdirSync(dir).filter(name => /^[a-f0-9-]{36}\.json$/i.test(name)).map(name => fs.statSync(path.join(dir, name)).mtimeMs)) : 0
      this.snapshotTimes.set(historyKey, last)
    }
    const lastSnapshot = this.snapshotTimes.get(historyKey) ?? 0
    if (current.body && (!lastSnapshot || Date.now() - lastSnapshot >= 5 * 60_000 || saved.status !== current.status)) {
      try { this.recordSnapshot(entry.folder, current, 'auto') } catch { warnings.push('历史快照未能保存') }
    }
    atomicJson(file, saved)
    // Everything below is a secondary projection: a failure must not misreport the saved chapter as lost.
    if (!lastSnapshot && saved.body) { try { this.recordSnapshot(entry.folder, saved, 'auto') } catch { warnings.push('历史快照未能保存') } }
    let todayWords = 0
    const delta = saved.wordCount! - current.wordCount!
    try { todayWords = this.recordWriting(countForStats ? Math.max(0, delta) : 0) } catch { warnings.push('码字统计未能更新') }
    try {
      const entries = this.library(), item = entries.find(value => value.id === bookId)!
      item.wordCount = Math.max(0, item.wordCount + delta); item.updatedAt = saved.updatedAt
      atomicJson(this.libraryFile, [item, ...entries.filter(value => value.id !== bookId)])
    } catch { warnings.push('书架统计暂未更新') }
    if (Date.now() - (this.lastBackups.get(bookId) ?? 0) >= this.preferences().backupMinutes * 60_000) {
      try { this.backup(bookId) } catch { warnings.push('自动备份未能完成，可稍后手动备份') }
    }
    return { chapter: saved, todayWords, ...(warnings.length ? { warning: '正文已保存；' + [...new Set(warnings)].join('；') + '。' } : {}) }
  }
  mutate(bookId: string, mutation: BookMutation): Project {
    const project = this.open(bookId), { book, chapters } = project
    if(mutation.kind==='chapter-batch'){
      const plan=planChapterBatch(project,mutation);validateBook(plan.project.book);for(const c of plan.changed)validateChapter(c,new Set(book.volumes.map(v=>v.id)))
      if(mutation.action==='trash')for(const c of chapters.filter(c=>mutation.chapterIds.includes(c.id)))this.recordSnapshot(project.folder,c,'manual')
      writeChapterTransaction(project.folder,plan.project.book,plan.changed,atomicJson,()=>this.recoverChapters(project.folder));this.updateLibrary(plan.project)
      if(mutation.action==='copy'){this.chapterUndo.delete(bookId);return this.open(bookId)}
      const token=randomUUID();this.chapterUndo.clear();this.chapterUndo.set(bookId,{token,before:{chapterIds:[...book.chapterIds],chapters:chapters.filter(c=>mutation.chapterIds.includes(c.id)).map(({id,volumeId,deletedAt,trashedWithVolume})=>({id,volumeId,deletedAt,trashedWithVolume}))},after:{chapterIds:[...plan.project.book.chapterIds],chapters:plan.changed.map(({id,revision})=>({id,revision}))},ids:mutation.chapterIds,expires:Date.now()+300000});return{...this.open(bookId),chapterUndo:token}
    }
    if(mutation.kind==='chapter-undo'){
      const old=this.chapterUndo.get(bookId);if(!old||old.token!==mutation.token||old.expires<Date.now()||JSON.stringify(book.chapterIds)!==JSON.stringify(old.after.chapterIds)||old.ids.some(id=>chapters.find(c=>c.id===id)?.revision!==old.after.chapters.find(c=>c.id===id)?.revision))throw Error('目录或章节已发生新修改，无法直接撤销；可在回收站或版本历史中恢复。')
      if(old.ids.some(id=>!book.volumes.some(v=>v.id===old.before.chapters.find(c=>c.id===id)!.volumeId&&!v.deletedAt)))throw Error('原分卷已移除，无法撤销。')
      const changed=old.ids.map(id=>{const prior=old.before.chapters.find(c=>c.id===id)!,current=chapters.find(c=>c.id===id)!,c={...current,volumeId:prior.volumeId,revision:current.revision+1,updatedAt:now()};if(prior.deletedAt)c.deletedAt=prior.deletedAt;else delete c.deletedAt;if(prior.trashedWithVolume)c.trashedWithVolume=prior.trashedWithVolume;else delete c.trashedWithVolume;return c})
      book.chapterIds=old.before.chapterIds;book.updatedAt=now();writeChapterTransaction(project.folder,book,changed,atomicJson,()=>this.recoverChapters(project.folder));this.chapterUndo.delete(bookId);const next=this.open(bookId);this.updateLibrary(next);return next
    }

    if(mutation.kind==='illustration'){
      const chapter=chapters.find(c=>c.id===mutation.chapterId&&!c.deletedAt)
      if(!chapter||chapter.body!==mutation.body)throw Error('正文已变化，请重新选择插图位置。')
      const list=[...(chapter.illustrations||[])],index=list.findIndex(i=>i.id===mutation.illustration.id)
      if(index<0)list.push(mutation.illustration);else list[index]=mutation.illustration
      validateIllustrations(list,chapter.body);this.recordSnapshot(project.folder,chapter,'manual');chapter.illustrations=list;chapter.revision++;chapter.updatedAt=now();atomicJson(this.chapterFile(project.folder,chapter.id),chapter)
    }else if(mutation.kind==='ink-stroke'){
      const stroke=mutation.stroke,chapter=chapters.find(c=>c.id===stroke.source?.chapterId&&!c.deletedAt),list=[...(book.inkStrokes||[])]
      if(list.some(s=>s.id===stroke.id))throw Error('这条笔迹已存在。')
      validateInk([stroke],book.chapterIds);const located=locateSource(stroke.source,chapter?.body);if(!('from'in located)||located.from!==stroke.source.from)throw Error('原文已变化，笔迹未保存，请重新圈画。')
      list.push(stroke);validateInk(list,book.chapterIds);book.inkStrokes=list
    }else if(mutation.kind==='trash-ink-stroke'||mutation.kind==='restore-ink-stroke'){
      const stroke=book.inkStrokes?.find(s=>s.id===mutation.id);if(!stroke)throw Error('笔迹不存在。');if(mutation.kind==='trash-ink-stroke')stroke.deletedAt=now();else delete stroke.deletedAt
    }else if(mutation.kind==='offline-accept'){acceptOffline(book,chapters,mutation.sources,mutation.candidates)
    }else if(mutation.kind==='book-shelf'){validateBookShelf(mutation.shelf);const groups=this.shelfCatalog();if(mutation.shelf.groups.some(g=>!groups.some(x=>x.id===g.id&&!x.deletedAt)))throw Error('所选分组已删除，请刷新后重试。');book.shelf={...mutation.shelf,groups:mutation.shelf.groups.map(g=>({id:g.id,name:groups.find(x=>x.id===g.id)!.name}))}
    } else if (mutation.kind === 'story-accept' || mutation.kind === 'story-remove' || mutation.kind === 'story-restore') {
      mutateStory(book, chapters, mutation)
    }else if(mutation.kind==='recognition-accept'){acceptRecognition(book,chapters,mutation.chapterId,mutation.body,mutation.candidates)
    }else if(mutation.kind==='chapter-role'){const chapter=chapters.find(c=>c.id===mutation.chapterId&&!c.deletedAt);if(!chapter||!['body','frontmatter','backmatter'].includes(mutation.role))throw Error('章节分类无效。');chapter.role=mutation.role;chapter.revision++;chapter.updatedAt=now();atomicJson(this.chapterFile(project.folder,chapter.id),chapter)
    }else if (mutation.kind === 'add-chapter') {
      if (!book.volumes.some(v => v.id === mutation.volumeId && !v.deletedAt)) throw new Error('请选择一个已存在的卷。')
      const stamp = now(), chapter: Chapter = { id: randomUUID(), volumeId: mutation.volumeId, title: title(mutation.title), body: '', notes: '', status: 'draft', revision: 0, createdAt: stamp, updatedAt: stamp }
      atomicJson(this.chapterFile(project.folder, chapter.id), chapter)
      // Insert after the last chapter in the chosen volume, preserving other volumes' order.
      const positions = book.chapterIds.map((id, i) => chapters.some(c => c.id === id && c.volumeId === chapter.volumeId) ? i : -1)
      const last = Math.max(-1, ...positions)
      book.chapterIds.splice(last < 0 ? book.chapterIds.length : last + 1, 0, chapter.id); chapters.push(chapter)
    } else if (mutation.kind === 'add-volume') book.volumes.push({ id: randomUUID(), title: title(mutation.title) })
    else if (mutation.kind === 'rename-volume') {
      const volume = book.volumes.find(v => v.id === mutation.volumeId && !v.deletedAt)
      if (!volume) throw new Error('分卷不存在。')
      volume.title = title(mutation.title)
    } else if (mutation.kind === 'trash-volume' || mutation.kind === 'restore-volume') {
      const volume = book.volumes.find(v => v.id === mutation.volumeId)
      if (!volume) throw new Error('分卷不存在。')
      if (mutation.kind === 'trash-volume' && book.volumes.filter(v => !v.deletedAt).length < 2) throw new Error('至少保留一个分卷。可先新建卷，再删除此卷。')
      if (mutation.kind === 'trash-volume') {
        volume.deletedAt = now()
        for (const c of chapters.filter(c => c.volumeId === volume.id && !c.deletedAt)) {
          this.recordSnapshot(project.folder, c, 'manual'); c.deletedAt = now(); c.trashedWithVolume = volume.id; c.revision++
          atomicJson(this.chapterFile(project.folder, c.id), c)
        }
      } else {
        delete volume.deletedAt
        for (const c of chapters.filter(c => c.trashedWithVolume === volume.id)) {
          delete c.deletedAt; delete c.trashedWithVolume; c.revision++; atomicJson(this.chapterFile(project.folder, c.id), c)
        }
      }
    }
    else if (mutation.kind === 'move-chapter') {
      validId(mutation.chapterId)
      if (mutation.direction !== -1 && mutation.direction !== 1) throw new Error('排序方向无效。')
      const chapter = chapters.find(c => c.id === mutation.chapterId && !c.deletedAt)
      if (!chapter) throw new Error('章节不存在。')
      const siblings = book.chapterIds.filter(id => chapters.some(c => c.id === id && c.volumeId === chapter.volumeId && !c.deletedAt))
      const position = siblings.indexOf(chapter.id), target = siblings[position + mutation.direction]
      if (target) { const a = book.chapterIds.indexOf(chapter.id), b = book.chapterIds.indexOf(target); [book.chapterIds[a], book.chapterIds[b]] = [book.chapterIds[b], book.chapterIds[a]] }
    } else if (mutation.kind === 'trash-chapter' || mutation.kind === 'restore-chapter') {
      const chapter = chapters.find(c => c.id === mutation.chapterId)
      if (!chapter) throw new Error('章节不存在。')
      if (mutation.kind === 'trash-chapter') { this.recordSnapshot(project.folder, chapter, 'manual'); chapter.deletedAt = now() }
      else { if (book.volumes.find(v => v.id === chapter.volumeId)?.deletedAt) throw new Error('请先恢复章节所属分卷。'); delete chapter.deletedAt; delete chapter.trashedWithVolume }
      chapter.revision++; chapter.updatedAt = now(); atomicJson(this.chapterFile(project.folder, chapter.id), chapter)
    } else if (mutation.kind === 'edit-cover') {
      book.cover = mutation.cover; book.title = title(mutation.title); book.author = text(mutation.author, '笔名', 160)
    } else if (mutation.kind === 'edit-book') {
      for (const key of ['title', 'author', 'description', 'world', 'ideas', 'targetWords'] as const) {
        const value = mutation.patch[key]
        if (value === undefined) continue
        if (key === 'targetWords') book[key] = integer(value, 0, 100_000_000)
        else book[key] = key === 'title' ? title(value) : text(value, '作品资料', key === 'author' ? 160 : 1_000_000)
      }
    } else if (mutation.kind === 'person') {
      validatePerson(mutation.person)
      const i = book.people.findIndex(p => p.id === mutation.person.id)
      if (i < 0) book.people.push(mutation.person); else book.people[i] = mutation.person
    } else if (mutation.kind === 'scene') {
      validateScene(mutation.scene, new Set(book.chapterIds))
      const i = book.scenes.findIndex(s => s.id === mutation.scene.id)
      if (i < 0) book.scenes.push(mutation.scene); else book.scenes[i] = mutation.scene
    } else if (['trash-person','restore-person','trash-scene','restore-scene','trash-relationship','restore-relationship'].includes(mutation.kind) && 'id' in mutation) {
      const collection = mutation.kind.endsWith('person') ? book.people : mutation.kind.endsWith('scene') ? book.scenes : book.relationships ?? []
      const item = collection.find(value => value.id === mutation.id)
      if (!item) throw new Error('资料不存在。')
      if (mutation.kind.startsWith('trash')) item.deletedAt = now(); else delete item.deletedAt
    } else if (mutation.kind === 'relationship') {
      book.relationships ??= []
      const index = book.relationships.findIndex(r => r.id === mutation.relationship.id)
      if (index < 0) book.relationships.push(mutation.relationship); else book.relationships[index] = mutation.relationship
    } else if (mutation.kind === 'move-person') {
      const person = book.people.find(p => p.id === mutation.id && !p.deletedAt)
      if (!person) throw new Error('人物不存在。')
      person.graphPosition = { x: integer(mutation.x, -10000, 10000), y: integer(mutation.y, -10000, 10000) }
    } else if (!mutateKnowledge(book, chapters, mutation as KnowledgeMutation)) throw new Error('不支持这项作品操作。')
    this.saveBook(project)
    return this.open(bookId)
  }
  trashBook(id: string, restore = false): LibraryItem[] {
    const entries = this.library(), item = entries.find(x => x.id === id)
    if (!item) throw new Error('作品不存在。')
    if (restore) delete item.deletedAt; else item.deletedAt = now()
    atomicJson(this.libraryFile, entries); return entries
  }
  describePurge(input: PurgeTarget[]): { targets: PurgeTarget[]; labels: string[] } {
    if (!Array.isArray(input) || input.length < 1 || input.length > 500) throw new Error('请选择1至500项回收站内容。')
    const seen = new Set<string>(), targets: PurgeTarget[] = [], labels: string[] = [], projects = new Map<string, { entry: LibraryItem; project: Project }>()
    for (const target of input) {
      validId(target.bookId); validId(target.id)
      if (!['book','volume','chapter','scene','person','relationship','annotation','knowledge'].includes(target.kind)) throw new Error('删除类型无效。')
      const key = `${target.bookId}:${target.kind}:${target.id}`
      if (seen.has(key)) continue
      if (!projects.has(target.bookId)) projects.set(target.bookId, { entry: this.entry(target.bookId), project: this.open(target.bookId) })
      const { entry, project } = projects.get(target.bookId)!
      let label = ''
      if (target.kind === 'book') { if (target.id !== target.bookId || !entry.deletedAt) throw new Error('只能彻底删除回收站中的作品。'); label = project.book.title }
      else {
        const collection = target.kind === 'volume' ? project.book.volumes : target.kind === 'chapter' ? project.chapters : target.kind === 'person' ? project.book.people : target.kind === 'scene' ? project.book.scenes : target.kind === 'annotation' ? project.book.annotations ?? [] : target.kind === 'knowledge' ? project.book.knowledge ?? [] : project.book.relationships ?? []
        const item = collection.find(item => item.id === target.id)
        if (!item?.deletedAt) throw new Error('内容已恢复或不存在，不能彻底删除。')
        label = 'title' in item ? item.title : 'name' in item ? item.name : 'label' in item ? item.label : 'source' in item ? item.source.quote.slice(0,60) : ''
      }
      seen.add(key); targets.push({ kind: target.kind, bookId: target.bookId, id: target.id }); labels.push(label)
    }
    return { targets, labels }
  }
  /** Only trashed, registered identities can reach physical deletion. Native IPC asks twice first. */
  purge(input: PurgeTarget[]): void {
    const { targets } = this.describePurge(input)
    const bookIds = [...new Set(targets.map(t => t.bookId))]
    for (const bookId of bookIds) {
      const group = targets.filter(t => t.bookId === bookId), project = this.open(bookId), root = fs.realpathSync(project.folder)
      const remove = (target: string, allowRoot = false) => {
        if (!fs.existsSync(target)) return
        const actual = fs.realpathSync(target)
        if (!(actual.startsWith(root + path.sep) || (allowRoot && actual === root))) throw new Error('删除路径超出当前作品目录。')
        if (actual === path.parse(actual).root) throw new Error('拒绝删除磁盘根目录。')
        fs.rmSync(target, { recursive: fs.statSync(target).isDirectory(), force: true })
      }
      if (group.some(t => t.kind === 'book')) {
        const protectedRoots = [this.profile, this.defaultFolder, this.backupFolder].filter(p => fs.existsSync(p)).map(p => fs.realpathSync(p))
        if (protectedRoots.includes(root)) throw new Error('拒绝删除应用目录或书库根目录。')
        remove(project.folder, true)
        atomicJson(this.libraryFile, this.library().filter(b => b.id !== bookId))
        if (fs.existsSync(this.libraryFile + '.previous')) fs.unlinkSync(this.libraryFile + '.previous')
        this.lastBackups.delete(bookId)
        continue
      }
      const ids = (kind: PurgeTarget['kind']) => new Set(group.filter(t => t.kind === kind).map(t => t.id))
      const volumeIds = ids('volume'), chapterIds = ids('chapter'), personIds = ids('person'), sceneIds = ids('scene'), relationIds = ids('relationship')
      for (const chapter of project.chapters) if (volumeIds.has(chapter.volumeId)) { if (!chapter.deletedAt) throw new Error('分卷中有未回收的章节，停止删除。'); chapterIds.add(chapter.id) }
      project.book.volumes = project.book.volumes.filter(v => !volumeIds.has(v.id))
      if (!project.book.volumes.length) throw new Error('不能删除全部分卷。')
      project.book.chapterIds = project.book.chapterIds.filter(id => !chapterIds.has(id))
      project.chapters = project.chapters.filter(c => !chapterIds.has(c.id))
      project.book.people = project.book.people.filter(p => !personIds.has(p.id))
      project.book.scenes = project.book.scenes.filter(s => !sceneIds.has(s.id) && !chapterIds.has(s.chapterId))
      project.book.relationships = (project.book.relationships ?? []).filter(r => !relationIds.has(r.id) && !personIds.has(r.from) && !personIds.has(r.to))
      project.book.inkStrokes = project.book.inkStrokes?.filter(s=>!chapterIds.has(s.source.chapterId))
      project.book.annotations = (project.book.annotations ?? []).filter(a => !ids('annotation').has(a.id))
      project.book.knowledge = (project.book.knowledge ?? []).filter(a => !ids('knowledge').has(a.id)).map(a=>({...a,personIds:a.personIds.filter(id=>!personIds.has(id))}))
      this.saveBook(project)
      for (const id of chapterIds) { remove(this.chapterFile(project.folder, id)); remove(this.chapterFile(project.folder, id) + '.previous'); remove(this.historyFolder(project.folder, id)) }
      // The metadata fallback must not retain material the user has just permanently removed.
      remove(path.join(project.folder, 'book.json.previous'))
    }
  }
  history(bookId: string, chapterId: string): Snapshot[] {
    const entry = this.entry(bookId); validId(chapterId)
    const dir = this.historyFolder(entry.folder, chapterId)
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir).filter(name => /^[a-f0-9-]{36}\.json$/i.test(name)).map(name => readJson<Snapshot>(path.join(dir, name)))
      .filter(item => item.chapterId === chapterId && typeof item.id === 'string' && ID.test(item.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  snapshot(bookId: string, chapterId: string): Snapshot[] {
    const project = this.open(bookId), chapter = project.chapters.find(c => c.id === chapterId)
    if (!chapter) throw new Error('章节不存在。')
    this.recordSnapshot(project.folder, chapter, 'manual'); return this.history(bookId, chapterId)
  }
  /** Permanent deletion of history files. There is no trash for snapshots, so callers confirm first. */
  deleteSnapshots(bookId: string, chapterId: string, command: { ids?: string[]; keep?: number }): Snapshot[] {
    const entry = this.entry(bookId); validId(chapterId)
    if (!command || typeof command !== 'object') throw new Error('请选择要删除的快照。')
    if (command.keep !== undefined && command.ids !== undefined) throw new Error('删除方式无效。')
    // Validate the command before looking at the disk, so the same input fails the same way with or without history.
    if (command.keep !== undefined) integer(command.keep, 0, Number.MAX_SAFE_INTEGER)
    else {
      if (!Array.isArray(command.ids) || !command.ids.length || command.ids.length > 10_000) throw new Error('请选择要删除的快照。')
      for (const id of command.ids) validId(id)
    }
    const dir = this.historyFolder(entry.folder, chapterId)
    if (!fs.existsSync(dir)) return []
    const all = this.history(bookId, chapterId)
    const doomed = command.keep !== undefined ? new Set(all.slice(command.keep).map(s => s.id)) : new Set(command.ids)
    for (const snapshot of all.filter(s => doomed.has(s.id))) this.removeSnapshotFile(dir, snapshot.id)
    return this.history(bookId, chapterId)
  }
  restoreSnapshot(bookId: string, chapterId: string, snapshotId: string): Project {
    validId(snapshotId)
    const project = this.open(bookId), chapter = project.chapters.find(c => c.id === chapterId)
    const old = this.history(bookId, chapterId).find(s => s.id === snapshotId)
    if (!chapter || !old || chapter.deletedAt) throw new Error('不能恢复该版本，请先恢复回收站中的章节。')
    validateIllustrations(old.illustrations,old.body)
    this.recordSnapshot(project.folder, chapter, 'restore')
    this.saveChapter(bookId, { ...chapter, body: old.body, notes: old.notes, title: old.title, status: 'draft' }, chapter.revision, false)
    const restored=this.open(bookId),entry=restored.chapters.find(c=>c.id===chapterId)!;validateIllustrations(old.illustrations,old.body);if(old.illustrations)entry.illustrations=old.illustrations;else delete entry.illustrations;atomicJson(this.chapterFile(restored.folder,chapterId),entry)
    return restored
  }
  async exportManuscriptSync(bookId: string) {
    const project = this.open(bookId)
    const { file, metadata } = await createManuscriptFile(project.book, project.chapters.filter(ch => !ch.deletedAt), manuscriptHash)
    if (Buffer.byteLength(JSON.stringify(file, null, 2)) > syncByteLimit) throw new Error('同步文件超过 100 MB。')
    if (JSON.stringify(project.book.manuscriptSync) !== JSON.stringify(metadata)) {
      project.book.manuscriptSync = metadata
      validateBook(project.book)
      atomicJson(path.join(project.folder, 'book.json'), project.book)
      this.updateLibrary(project)
    }
    return file
  }

  manuscriptSyncTarget(file: ManuscriptFile, preferred?: string): Project | undefined {
    const matching = this.library().filter(entry => entry.manuscriptSyncId === file.id || entry.id === file.id)
    if (matching.some(entry => entry.deletedAt)) throw new Error('配对作品在回收站，请先恢复作品。')
    if (matching.length > 1) throw new Error('有多部作品使用这个同步身份，请先整理书架。')
    const selected = matching[0]?.id ?? preferred
    if (!selected) return undefined
    if (preferred && matching.length && selected !== preferred) throw new Error('该同步文件属于书架上的另一部作品。请从书架接收。')
    const project = this.open(selected)
    if (project.book.manuscriptSync && project.book.manuscriptSync.id !== file.id) throw new Error('当前作品已和其他稿件配对。')
    if (!matching.length && !file.chapters.some(entry => project.chapters.some(ch => ch.id === entry.id))) {
      throw new Error('当前作品没有共同的章节记录。请从书架接收这部作品。')
    }
    return project
  }

  async importManuscriptSync(file: ManuscriptFile, preferred?: string) {
    const target = this.manuscriptSyncTarget(file, preferred)
    const current = target?.chapters ?? []
    const active = current.filter(ch => !ch.deletedAt)
    const activeIds = new Set(active.map(ch => ch.id))
    const removed = new Set([...current.filter(ch => ch.deletedAt).map(ch => ch.id),
      ...Object.keys(target?.book.manuscriptSync?.versions ?? {}).filter(id => !activeIds.has(id))])
    const plan = await mergeManuscript(active, removed, target?.book.manuscriptSync, file, manuscriptHash)
    const stamp = now()
    const id = target?.book.id ?? randomUUID()
    const volumeId = target?.book.volumes.filter(volume => !volume.deletedAt).at(-1)?.id ?? randomUUID()
    const book: Book = target ? { ...target.book } : {
      format: 'haijing-wenzhou', version: 1, id, title: file.title, author: file.author, description: '', targetWords: 0,
      createdAt: stamp, updatedAt: stamp, volumes: [{ id: volumeId, title: '第一卷' }], chapterIds: [], people: [], scenes: [],
      world: '', ideas: '', shelf: { groups: [], tags: [], form: '', usage: 'creation' },
    }
    if (!book.volumes.some(volume => volume.id === volumeId)) book.volumes = [...book.volumes, { id: volumeId, title: '同步章节' }]
    const existing = new Map(current.map(ch => [ch.id, ch]))
    const changed = plan.chapters.map(entry => {
      const previous = existing.get(entry.id)
      if (!previous) return {
        ...entry, volumeId, status: 'draft' as const, notes: '', revision: 0, createdAt: stamp, updatedAt: stamp,
      }
      return { ...previous, ...entry, revision: previous.revision + 1, updatedAt: stamp,
        ...(previous.illustrations ? { illustrations: remapIllustrations(previous.illustrations, previous.body, entry.body) } : {}) }
    })
    book.manuscriptSync = plan.metadata
    book.chapterIds = [...book.chapterIds, ...changed.filter(ch => !existing.has(ch.id)).map(ch => ch.id)]
    if (changed.length) book.updatedAt = stamp
    validateBook(book)
    const volumeIds = new Set(book.volumes.map(volume => volume.id))
    changed.forEach(chapter => validateChapter(chapter, volumeIds))
    const folder = target?.folder ?? path.join(this.defaultFolder, '同步-' + id)
    for (const changedChapter of changed) {
      const previous = existing.get(changedChapter.id)
      if (previous) this.recordSnapshot(folder, previous, 'auto')
    }
    if (!target) {
      for (const chapter of changed) atomicJson(this.chapterFile(folder, chapter.id), chapter)
      this.saveBook({ folder, book, chapters: changed })
    } else if (changed.length || JSON.stringify(target.book.manuscriptSync) !== JSON.stringify(book.manuscriptSync)) {
      writeChapterTransaction(folder, book, changed, atomicJson, () => this.recoverChapters(folder), 'sync')
      const replacements = new Map(changed.map(ch => [ch.id, ch]))
      this.updateLibrary({ folder, book, chapters: book.chapterIds.map(chId => (replacements.get(chId) ?? existing.get(chId))!) })
    }
    return { project: this.open(id), report: plan.report }
  }

  backup(bookId: string): string {
    const project = this.open(bookId)
    const histories = Object.fromEntries(project.chapters.map(c => [c.id, this.history(bookId, c.id)]))
    if(project.book.shelf)project.book.shelf={...project.book.shelf,groups:visibleBookGroups(project.book.shelf,this.shelfCatalog()).map(({id,name})=>({id,name}))}
    const payload = { format: 'haijing-wenzhou-backup', version: 1, createdAt: now(), book: project.book, chapters: project.chapters, histories }
    if (Buffer.byteLength(JSON.stringify(payload, null, 2), 'utf8') > 100 * 1024 * 1024) throw new Error('备份超过当前版本的 100 MB 上限。正文仍已保存，请分卷导出并联系维护者扩展备份容量。')
    const target = path.join(this.backupFolder, bookId, `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 6)}.wenzhou.json`)
    atomicJson(target, payload); this.lastBackups.set(bookId, Date.now()); return target
  }
  backups(bookId: string): BackupItem[] {
    this.entry(bookId)
    const dir = path.join(this.backupFolder, bookId)
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir).filter(name => name.endsWith('.wenzhou.json')).map(name => { const file = path.join(dir, name), info = fs.statSync(file); return { name, path: file, createdAt: info.mtime.toISOString(), size: info.size } }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  restoreBackup(file: string): Project {
    const data = readJson<{ format: string; version: number; book: Book; chapters: Chapter[]; histories?: Record<string, Snapshot[]> }>(file)
    if (data.format !== 'haijing-wenzhou-backup' || data.version !== 1) throw new Error('所选文件不是文舟备份。')
    const book = validateBook(data.book)
    if (!Array.isArray(data.chapters) || data.chapters.length !== book.chapterIds.length || new Set(data.chapters.map(c => c.id)).size !== data.chapters.length) throw new Error('备份章节目录不完整。')
    const volumes = new Set(book.volumes.map(v => v.id))
    data.chapters.forEach(c => validateChapter(c, volumes))
    if (book.chapterIds.some(id => !data.chapters.some(c => c.id === id))) throw new Error('备份缺少章节。')
    // A recovery always creates an independent book; an existing book is never overwritten.
    delete book.manuscriptSync
    book.id = randomUUID(); book.title = title(book.title + '（恢复副本）'); book.updatedAt = now()
    const folder = path.join(this.defaultFolder, '恢复-' + book.id)
    for (const chapter of data.chapters) atomicJson(this.chapterFile(folder, chapter.id), chapter)
    for (const [chapterId, snapshots] of Object.entries(data.histories ?? {})) {
      validId(chapterId)
      if (!book.chapterIds.includes(chapterId) || !Array.isArray(snapshots)) throw new Error('备份历史无效。')
      for (const snapshot of snapshots) {
        validId(snapshot.id)
        if (snapshot.chapterId !== chapterId) throw new Error('备份历史与章节不匹配。')
        validateIllustrations(snapshot.illustrations,snapshot.body);text(snapshot.body, '历史正文'); text(snapshot.title, '历史标题', 160); text(snapshot.notes, '历史备忘', 100_000)
        atomicJson(path.join(this.historyFolder(folder, chapterId), snapshot.id + '.json'), snapshot)
      }
    }
    const project = { book, chapters: data.chapters, folder }; this.saveBook(project); return project
  }
  importText(bookId: string, file: string): Project {
    if (fs.statSync(file).size > NOVEL_IMPORT_MAX_BYTES) throw new Error('单个小说文件最大支持100 MB。')
    const decoded = decodeNovelText(fs.readFileSync(file))
    return this.importChapters(bookId, splitNovelText(decoded.text, path.basename(file, path.extname(file))).chapters)
  }
  importChapters(bookId: string, sections: readonly ImportedChapter[]): Project {
    validateImportedChapters(sections)
    let project = this.open(bookId)
    const volumeId = project.book.volumes.filter(v => !v.deletedAt).at(-1)!.id
    for (const section of sections) {
      const previousIds = new Set(project.book.chapterIds)
      project = this.mutate(bookId, { kind: 'add-chapter', volumeId, title: section.title })
      const chapter = project.chapters.find(c => !previousIds.has(c.id))!
      this.saveChapter(bookId, { ...chapter, body: section.content }, chapter.revision, false)
      if(section.reading){const updated=this.open(bookId).chapters.find(c=>c.id===chapter.id)!;atomicJson(this.chapterFile(project.folder,chapter.id),{...updated,reading:section.reading})}
      if(section.role)this.mutate(bookId,{kind:'chapter-role',chapterId:chapter.id,role:section.role})
    }
    return this.open(bookId)
  }
  attachReadingEdition(bookId:string,sections:readonly ImportedChapter[]):Project{
    validateImportedChapters(sections)
    const p=this.open(bookId),current=p.chapters.filter(c=>!c.deletedAt),used=new Set<number>(),updates:Chapter[]=[]
    for(const chapter of current){const matches=sections.map((s,i)=>({s,i})).filter(({s,i})=>!used.has(i)&&s.content===chapter.body);const chosen=matches.length===1?matches[0]:matches.find(({s})=>s.title===chapter.title);if(!chosen)throw Error('所选EPUB与当前书稿内容不一致，未替换正文或批注。请选同一本原书。');used.add(chosen.i);if(chosen.s.reading)updates.push({...chapter,reading:chosen.s.reading})}
    if(!updates.length)throw Error('未识别到可补充的插图或脚注。')
    this.backup(bookId)
    for(const chapter of updates)atomicJson(this.chapterFile(p.folder,chapter.id),chapter)
    return this.open(bookId)
  }
  exportText(bookId: string, options: ExportOptions): string {
    const project = this.open(bookId)
    if (!['txt', 'md'].includes(options.format) || !['current', 'final'].includes(options.version) || !Array.isArray(options.chapterIds)) throw new Error('导出设置无效。')
    const selected = project.chapters.filter(c => !c.deletedAt && options.chapterIds.includes(c.id) && (options.version !== 'final' || c.status === 'final'))
    if (!selected.length) throw new Error('没有符合条件的章节，请调整选择或内容版本。')
    const parts: string[] = []
    if (options.titles) parts.push((options.format === 'md' ? '# ' : '') + project.book.title, project.book.author)
    if (options.description && project.book.description) parts.push(project.book.description)
    let previousVolume = ''
    for (const chapter of selected) {
      if (options.titles) {
        if (chapter.volumeId !== previousVolume) parts.push((options.format === 'md' ? '## ' : '') + project.book.volumes.find(v => v.id === chapter.volumeId)!.title)
        const index = project.chapters.filter(c => !c.deletedAt).findIndex(c => c.id === chapter.id) + 1
        parts.push((options.format === 'md' ? '### ' : '') + `第${index}章 ${chapter.title}`)
      }
      previousVolume = chapter.volumeId
      parts.push(options.indent ? chapter.body.split('\n').map(line => line.trim() ? '　　' + line.replace(/^[　 \t]+/, '') : '').join('\n') : chapter.body)
    }
    return parts.filter(Boolean).join('\n\n') + '\n'
  }
  private recordWriting(add: number): number {
    const file = path.join(this.profile, 'writing-stats.json')
    const stats = fs.existsSync(file) ? readJson<Record<string, number>>(file) : {}
    const date = new Date(), key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
    if (add) { stats[key] = (stats[key] ?? 0) + add; atomicJson(file, stats) }
    return stats[key] ?? 0
  }
  todayWords(): number { return this.recordWriting(0) }
}
