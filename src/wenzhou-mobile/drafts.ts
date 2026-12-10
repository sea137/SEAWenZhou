import { committed, draftHistoryStore, mobileDatabase, result, shelf, type DraftVolume, type MobileBook, type VolumeChapter } from './storage'
import { chapterVolume, displayDraftTitle, orderedDrafts, organizeDrafts, writingVolumes, type CatalogCommand } from './draft-catalog'
import { snapshotDraft, type DraftVersion } from './draft-versions'
import { createManuscriptFile, mergeManuscript, validateManuscriptSync, type ManuscriptFile, type ManuscriptSync, type SyncChapter } from '../wenzhou/manuscript-sync'
import { writingFingerprint } from '../wenzhou/ai-writing-model'

export interface DraftHeader {
  bookId: string
  id: string
  title: string
  order: number
  revision: number
  created: number
  updated: number
  volumeId?: string
  deletedAt?: number
}
export interface Draft extends DraftHeader { body: string }

export interface WritingPosition { chapterId: string; from: number; to: number; scroll: number; opened: number }

const chapterStore = 'draft-chapters'
const textStore = 'draft-text'
export const chapterLimit = 500_000
// Desktop recovery appends a six-character copy suffix to its 160-character title field.
export const manuscriptTitleLimit = 154
const chapterCountLimit = 3000
export interface DraftCatalog { volumes: DraftVolume[]; chapters: DraftHeader[]; trash: DraftHeader[] }
export interface DraftBackupCatalog { volumes?: DraftVolume[]; versions?: Omit<DraftVersion, 'bookId'>[] }

export function writingPosition(id: string): WritingPosition | undefined {
  try {
    const value = JSON.parse(localStorage.getItem('wz:writer:' + id) ?? 'null')
    return value && typeof value.chapterId === 'string' && Number.isSafeInteger(value.from) && Number.isSafeInteger(value.to)
      && Number.isFinite(value.scroll) && Number.isFinite(value.opened) ? value : undefined
  } catch { return undefined }
}

export function saveWritingPosition(id: string, value: WritingPosition) {
  try { localStorage.setItem('wz:writer:' + id, JSON.stringify(value)) } catch { /* The chapter save uses a separate storage transaction. */ }
}

export function cleanupWritingState(id: string) {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i)
    if (key === 'wz:writer:' + id || key?.startsWith('wz:recovery:' + id + ':')) localStorage.removeItem(key)
  }
}

const recoveryKey = (draft: Pick<Draft, 'bookId' | 'id'>) => 'wz:recovery:' + draft.bookId + ':' + draft.id

export function rememberDraft(draft: Draft) {
  try { localStorage.setItem(recoveryKey(draft), JSON.stringify({ revision: draft.revision, title: draft.title, body: draft.body })) }
  catch { /* IndexedDB remains the primary save location. */ }
}

export function recoverDraft(draft: Draft): Draft | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(recoveryKey(draft)) ?? 'null')
    if (!value || !Number.isSafeInteger(value.revision) || typeof value.title !== 'string' || typeof value.body !== 'string') return undefined
    if (value.body === draft.body && value.title === draft.title) {
      localStorage.removeItem(recoveryKey(draft))
      return undefined
    }
    return { ...draft, title: value.title.slice(0, 160), body: value.body.slice(0, chapterLimit), revision: value.revision }
  } catch { return undefined }
}

export function clearRecovery(draft: Draft) {
  // Reading a recovery entry cleans it up only when the persisted body and title match.
  recoverDraft(draft)
}

function makeHeader(bookId: string, title: string, order: number, id: string = crypto.randomUUID()): DraftHeader {
  const now = Date.now()
  return { bookId, id, title: title.trim().slice(0, 160) || '第 ' + (order + 1) + ' 章', order, revision: 0, created: now, updated: now }
}

function putDraft(tx: IDBTransaction, header: DraftHeader, body: string) {
  tx.objectStore(chapterStore).put(header)
  tx.objectStore(textStore).put(body, [header.bookId, header.id])
}

export async function createManuscript(title: string, author: string, initial?: VolumeChapter[], preferred?: WritingPosition, manuscriptSync?: ManuscriptSync, catalog?: DraftBackupCatalog): Promise<MobileBook> {
  const name = title.trim().slice(0, manuscriptTitleLimit)
  if (!name) throw new Error('请填写作品名称。')
  const id = crypto.randomUUID()
  const entries = initial?.length ? initial : [{ id: crypto.randomUUID(), title: '第 1 章', body: '' }]
  if (entries.length > chapterCountLimit || entries.some(entry => entry.body.length > chapterLimit)) {
    throw new Error('写作备份最多含 3000 章，每章不超过 50 万个字符。')
  }
  const writingVolumes = catalog?.volumes?.length ? catalog.volumes : [{ id, title: '第一卷' }]
  const volumeIds = new Set(writingVolumes.map(volume => volume.id))
  if (entries.every(entry => entry.deletedAt)) throw new Error('备份中没有可编辑的章节。')
  const book: MobileBook = { id, title: name, author: author.trim().slice(0, 80), format: '写作', kind: 'novel', usage: 'writing',
    manuscriptSync, writingVolumes, count: entries.filter(entry => !entry.deletedAt).length, added: Date.now(), tone: parseInt(id[0], 16) % 5 }
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore, draftHistoryStore], 'readwrite')
  const done = committed(tx)
  const store = tx.objectStore('shelf')
  if (manuscriptSync) {
    const current: MobileBook[] = await result(store.getAll())
    if (current.some(entry => entry.usage === 'writing' && (entry.manuscriptSync?.id ?? entry.id) === manuscriptSync.id)) {
      await done
      throw new Error('这部作品刚已接收。请重新发起同步。')
    }
  }
  store.add(book)
  const chapterIds = new Map<string, string>()
  entries.forEach((entry, index) => {
    const keepId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.id) && !chapterIds.has(entry.id)
    const header = makeHeader(id, entry.title, index, keepId ? entry.id : undefined)
    chapterIds.set(entry.id, header.id)
    const volumeId = entry.volumeId && volumeIds.has(entry.volumeId) ? entry.volumeId : writingVolumes[0].id
    putDraft(tx, { ...header, volumeId, deletedAt: entry.deletedAt }, entry.body)
  })
  const history = tx.objectStore(draftHistoryStore)
  for (const snapshot of catalog?.versions ?? []) {
    const chapterId = chapterIds.get(snapshot.chapterId)
    if (chapterId) history.put({ ...snapshot, chapterId, bookId: id })
  }
  await done
  if (preferred && chapterIds.has(preferred.chapterId)) saveWritingPosition(id, { ...preferred, chapterId: chapterIds.get(preferred.chapterId)! })
  return book
}

async function readCatalog(tx: IDBTransaction, bookId: string): Promise<{ book: MobileBook; rows: DraftHeader[] }> {
  const [book, rows] = await Promise.all([
    result<MobileBook | undefined>(tx.objectStore('shelf').get(bookId)),
    result<DraftHeader[]>(tx.objectStore(chapterStore).index('bookId').getAll(bookId)),
  ])
  if (book?.usage !== 'writing') throw new Error('找不到这部本地作品。')
  return { book, rows }
}

function visibleCatalog(book: MobileBook, rows: DraftHeader[]): DraftCatalog {
  const volumes = writingVolumes(book)
  return { volumes, chapters: orderedDrafts(rows.filter(row => !row.deletedAt), volumes),
    trash: rows.filter(row => row.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!) }
}

export async function draftCatalog(bookId: string) {
  const db = await mobileDatabase()
  const { book, rows } = await readCatalog(db.transaction(['shelf', chapterStore]), bookId)
  return visibleCatalog(book, rows)
}
export async function listDrafts(bookId: string) {
  return (await draftCatalog(bookId)).chapters
}

export async function changeCatalog(bookId: string, command: CatalogCommand) {
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore], 'readwrite', { durability: 'strict' })
  const done = committed(tx)
  const { book, rows } = await readCatalog(tx, bookId)
  const update = organizeDrafts(writingVolumes(book), rows, command, () => crypto.randomUUID(), Date.now())
  const original = new Map(rows.map(row => [row.id, row]))
  const store = tx.objectStore(chapterStore)
  for (const row of update.rows) {
    const old = original.get(row.id)!
    const textChanged = old.title !== row.title
    const saved = textChanged ? { ...row, updated: Date.now(), revision: old.revision + 1 } : row
    store.put(saved)
    original.set(row.id, saved)
  }
  const result = { ...book, writingVolumes: update.volumes, count: [...original.values()].filter(row => !row.deletedAt).length }
  tx.objectStore('shelf').put(result)
  await done
  return visibleCatalog(result, [...original.values()])
}

export async function getDraft(bookId: string, id: string): Promise<Draft> {
  const db = await mobileDatabase()
  const tx = db.transaction([chapterStore, textStore])
  const key = [bookId, id]
  const [header, body] = await Promise.all([result(tx.objectStore(chapterStore).get(key)), result(tx.objectStore(textStore).get(key))])
  if (!header || typeof body !== 'string') throw new Error('找不到这个章节。')
  return { ...header, body }
}

export async function appendDraft(bookId: string, title = '', body = '', targetVolume?: string): Promise<Draft> {
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore], 'readwrite')
  const done = committed(tx)
  const { book, rows } = await readCatalog(tx, bookId)
  const volumes = writingVolumes(book)
  if (rows.length >= chapterCountLimit || body.length > chapterLimit) {
    await done
    throw new Error('这部作品已达到手机书库的章节容量。')
  }
  const volumeId = targetVolume ?? volumes.at(-1)!.id
  if (!volumes.some(volume => volume.id === volumeId)) throw new Error('目标分卷已变化。')
  const order = Math.max(-1, ...rows.filter(row => chapterVolume(row, volumes) === volumeId).map(row => row.order)) + 1
  const header = { ...makeHeader(bookId, title || '第 ' + (rows.length + 1) + ' 章', order), volumeId }
  putDraft(tx, header, body)
  tx.objectStore('shelf').put({ ...book, count: rows.filter(row => !row.deletedAt).length + 1 })
  await done
  return { ...header, body }
}

export async function saveDraft(draft: Draft, restore = false): Promise<DraftHeader> {
  if (draft.body.length > chapterLimit) throw new Error('这一章已达到 50 万个字符，请另开一章。')
  const db = await mobileDatabase()
  const tx = db.transaction([chapterStore, textStore, draftHistoryStore], 'readwrite', { durability: 'strict' })
  const done = committed(tx)
  const before: DraftHeader | undefined = await result(tx.objectStore(chapterStore).get([draft.bookId, draft.id]))
  if (!before || before.deletedAt || before.revision !== draft.revision) {
    await done
    throw new Error(before && !before.deletedAt ? '另一个窗口已保存了更新的版本。可将当前文字另存为恢复章节。' : '当前章节已移除。')
  }
  const header = { ...before, title: draft.title.slice(0, 160), revision: before.revision + 1, updated: Date.now() }
  if (restore) {
    const body = await result<string>(tx.objectStore(textStore).get([before.bookId, before.id]))
    await snapshotDraft(tx, { ...before, body }, 'restore')
  } else await snapshotDraft(tx, { ...header, body: draft.body }, 'auto')
  putDraft(tx, header, draft.body)
  await done
  return header
}

export async function captureDraftVersion(bookId: string, id: string) {
  const db = await mobileDatabase()
  const tx = db.transaction([chapterStore, textStore, draftHistoryStore], 'readwrite')
  const done = committed(tx)
  const key = [bookId, id]
  const [header, body] = await Promise.all([result<DraftHeader>(tx.objectStore(chapterStore).get(key)), result<string>(tx.objectStore(textStore).get(key))])
  if (!header || header.deletedAt || typeof body !== 'string') throw new Error('当前章节已移除。')
  await snapshotDraft(tx, { ...header, body }, 'manual')
  await done
}

async function syncSnapshot(bookId: string): Promise<Draft[]> {
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore])
  const { book, rows } = await readCatalog(tx, bookId)
  const text = tx.objectStore(textStore)
  const headers = orderedDrafts(rows, writingVolumes(book))
  return Promise.all(headers.map(async header => {
    if (header.deletedAt) return { ...header, body: '' }
    const body = await result(text.get([bookId, header.id]))
    if (typeof body !== 'string') throw new Error('备份缺少章节正文。')
    return { ...header, body }
  }))
}

export async function manuscriptBackup(bookId: string) {
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore, draftHistoryStore])
  const { book, rows } = await readCatalog(tx, bookId)
  const text = tx.objectStore(textStore)
  const [drafts, versions] = await Promise.all([
    Promise.all(orderedDrafts(rows, writingVolumes(book)).map(async header => ({ ...header, body: await result<string>(text.get([bookId, header.id])) }))),
    result<DraftVersion[]>(tx.objectStore(draftHistoryStore).index('bookId').getAll(bookId)),
  ])
  if (drafts.some(draft => typeof draft.body !== 'string')) throw new Error('备份缺少章节正文。')
  return { book, drafts, versions }
}

function portableDraft({ id, title, body, order }: Draft): SyncChapter {
  return { id, title: title.trim() || '第 ' + (order + 1) + ' 章', body }
}

async function commitManuscriptSync(book: MobileBook, oldDrafts: Draft[], metadata: ManuscriptSync, chapters: SyncChapter[]) {
  validateManuscriptSync(metadata)
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore, draftHistoryStore], 'readwrite', { durability: 'strict' })
  const done = committed(tx)
  const books = tx.objectStore('shelf')
  const [actual, headers] = await Promise.all([result(books.get(book.id)), result(tx.objectStore(chapterStore).index('bookId').getAll(book.id))])
  const before = new Map(oldDrafts.map(draft => [draft.id, draft]))
  if (actual?.usage !== 'writing' || JSON.stringify(actual.manuscriptSync) !== JSON.stringify(book.manuscriptSync)
    || headers.length !== oldDrafts.length || headers.some(row => {
      const prior = before.get(row.id)
      return !prior || prior.revision !== row.revision || prior.deletedAt !== row.deletedAt
    })) {
    await done
    throw new Error('本机稿件刚有变化。请重新发起同步。')
  }
  const volumes = writingVolumes(actual)
  const volumeId = volumes.at(-1)!.id
  const latest = new Map(headers.map(row => [row.id, row]))
  let nextOrder = Math.max(-1, ...headers.filter(row => chapterVolume(row, volumes) === volumeId).map(row => row.order)) + 1
  const added = chapters.filter(chapter => !before.has(chapter.id)).length
  const total = oldDrafts.length + added
  if (total > chapterCountLimit) { await done; throw new Error('合并后超过 3000 章。') }
  for (const chapter of chapters) {
    const old = latest.get(chapter.id)
    if (old) await snapshotDraft(tx, { ...old, body: before.get(chapter.id)!.body }, 'sync')
    const header = old
      ? { ...old, title: chapter.title, revision: old.revision + 1, updated: Date.now() }
      : { ...makeHeader(book.id, chapter.title, nextOrder++, chapter.id), volumeId }
    putDraft(tx, header, chapter.body)
  }
  const next: MobileBook = { ...actual, manuscriptSync: metadata, count: headers.filter(row => !row.deletedAt).length + added }
  books.put(next)
  await done
  return next
}

export async function prepareMobileSync(bookId: string) {
  const book = (await shelf()).find(book => book.usage === 'writing' && book.id === bookId)
  if (!book) throw new Error('找不到该写作作品。')
  const drafts = await syncSnapshot(bookId)
  const packet = await createManuscriptFile(book, drafts.filter(draft => !draft.deletedAt).map(portableDraft), writingFingerprint)
  await commitManuscriptSync(book, drafts, packet.metadata, [])
  return packet.file
}

export async function mobileSyncTarget(file: ManuscriptFile, bookId?: string) {
  const books = (await shelf()).filter(book => book.usage === 'writing')
  const paired = books.filter(book => (book.manuscriptSync?.id ?? book.id) === file.id)
  if (paired.length > 1) throw new Error('书架有多部作品使用相同的同步身份。')
  if (paired[0] && bookId && paired[0].id !== bookId) throw new Error('该文件属于另一部作品。请回到书架接收。')
  const book = paired[0] ?? books.find(entry => entry.id === bookId)
  if (!book && bookId) throw new Error('当前作品已移除。')
  if (book?.manuscriptSync && book.manuscriptSync.id !== file.id) throw new Error('当前作品已和其他稿件配对。')
  if (book && !paired.length) {
    const ids = new Set((await listDrafts(book.id)).map(ch => ch.id))
    if (!file.chapters.some(ch => ids.has(ch.id))) throw new Error('当前作品没有共同的章节记录。请回到书架接收。')
  }
  return book
}

export async function receiveMobileSync(file: ManuscriptFile, bookId?: string) {
  const book = await mobileSyncTarget(file, bookId)
  const drafts = book ? await syncSnapshot(book.id) : []
  const removed = new Set(drafts.filter(draft => draft.deletedAt).map(draft => draft.id))
  const plan = await mergeManuscript(drafts.filter(draft => !draft.deletedAt).map(portableDraft), removed, book?.manuscriptSync, file, writingFingerprint)
  const saved = book ? await commitManuscriptSync(book, drafts, plan.metadata, plan.chapters)
    : await createManuscript(file.title, file.author, plan.chapters, undefined, plan.metadata)
  return { book: saved, report: plan.report }
}

export interface DraftHit { chapter: DraftHeader; volume: string; from: number; to: number; snippet: string }

export async function searchDrafts(bookId: string, query: string, signal: AbortSignal): Promise<DraftHit[]> {
  const needle = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu')
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', chapterStore, textStore])
  const { book, rows } = await readCatalog(tx, bookId)
  const { chapters, volumes } = visibleCatalog(book, rows)
  const text = tx.objectStore(textStore)
  const hits: DraftHit[] = []
  for (const chapter of chapters) {
    if (signal.aborted) return []
    const body = await result<string>(text.get([bookId, chapter.id]))
    if (typeof body !== 'string') continue
    const match = needle.exec(body)
    const volume = volumes.find(item => item.id === chapterVolume(chapter, volumes))!.title
    if (match) {
      const from = match.index, to = from + match[0].length
      hits.push({ chapter, volume, from, to, snippet: body.slice(Math.max(0, from - 46), to + 65) })
    } else if (needle.test(displayDraftTitle(chapter))) {
      hits.push({ chapter, volume, from: 0, to: 0, snippet: body.slice(0, 90) })
    }
    if (hits.length >= 60) break
  }
  return hits
}
