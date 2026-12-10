import type { ManuscriptSync } from '../wenzhou/manuscript-sync'
import type { TextSource } from '../wenzhou/knowledge-model'
import type { ZipEntry } from './zip'

export interface DraftVolume { id: string; title: string }
export interface VolumeChapter { id: string; title: string; body: string; volumeId?: string; deletedAt?: number }
export const draftHistoryStore = 'draft-history'
export interface MobileBook {
  id: string
  title: string
  author: string
  format: string
  kind: 'novel' | 'comic'
  count: number
  added: number
  tone: number
  usage?: 'writing'
  manuscriptSync?: ManuscriptSync
  writingVolumes?: DraftVolume[]
}
export type BookContent =
  | { kind: 'novel'; chapters: VolumeChapter[] }
  | { kind: 'archive'; file: Blob; pages: ZipEntry[] }
  | { kind: 'pdf'; file: Blob }

export interface Place { index: number; offset: number; fraction: number }
export interface MobileMark { id: string; place: Place; label: string; note?: string; source?: TextSource }
export interface BookState { place: Place; marks: MobileMark[]; opened: number; rtl?: boolean; layout?: 'page' | 'strip' }
export const initialPlace: Place = { index: 0, offset: 0, fraction: 0 }

let opened: Promise<IDBDatabase> | undefined
export function mobileDatabase() {
  if (!opened) opened = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('wenzhou-mobile', 3)
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore('shelf', { keyPath: 'id' })
        request.result.createObjectStore('content')
      }
      if (event.oldVersion < 2) {
        request.result.createObjectStore('draft-chapters', { keyPath: ['bookId', 'id'] }).createIndex('bookId', 'bookId')
        request.result.createObjectStore('draft-text')
      }
      if (event.oldVersion < 3) {
        const history = request.result.createObjectStore(draftHistoryStore, { keyPath: ['bookId', 'chapterId', 'captured', 'id'] })
        history.createIndex('chapter', ['bookId', 'chapterId'])
        history.createIndex('bookId', 'bookId')
      }
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); opened = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('书库正在旧版本中打开。请关闭其它文舟页面，再重新打开。'))
  }).catch(error => { opened = undefined; throw error })
  return opened
}
export function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export function committed(tx: IDBTransaction) {
  const operation = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('本机书库写入中断。'))
  })
  // A request failure can be reported to the caller before the transaction aborts.
  void operation.catch(() => {})
  return operation
}
export async function shelf(): Promise<MobileBook[]> {
  const db = await mobileDatabase()
  return result(db.transaction('shelf').objectStore('shelf').getAll())
}
export async function content(id: string): Promise<BookContent | undefined> {
  const db = await mobileDatabase()
  return result(db.transaction('content').objectStore('content').get(id))
}
export async function updateBook(book: MobileBook, data?: BookContent) {
  const db = await mobileDatabase()
  const tx = db.transaction(['shelf', 'content', 'draft-chapters', 'draft-text', draftHistoryStore], 'readwrite')
  const finished = committed(tx)
  if (data) {
    tx.objectStore('shelf').put(book)
    tx.objectStore('content').put(data, book.id)
  } else {
    tx.objectStore('shelf').delete(book.id)
    tx.objectStore('content').delete(book.id)
    if (book.usage === 'writing') {
      const drafts = tx.objectStore('draft-chapters')
      const text = tx.objectStore('draft-text')
      const history = tx.objectStore(draftHistoryStore)
      const oldVersions = history.index('bookId').openKeyCursor(book.id)
      oldVersions.onsuccess = () => {
        const row = oldVersions.result
        if (row) { history.delete(row.primaryKey); row.continue() }
      }
      const keys = drafts.index('bookId').openKeyCursor(book.id)
      keys.onsuccess = () => {
        const cursor = keys.result
        if (!cursor) return
        drafts.delete(cursor.primaryKey)
        text.delete(cursor.primaryKey)
        cursor.continue()
      }
    }
  }
  await finished
  if (!data) localStorage.removeItem('wz:book:' + book.id)
}

export function sanitizeState(value: unknown): BookState {
  const input = value as Partial<BookState> | undefined
  function safePlace(p?: Place): Place {
    return { index: Number.isSafeInteger(p?.index) ? Math.max(0, p!.index) : 0,
      offset: Number.isSafeInteger(p?.offset) ? Math.max(0, p!.offset) : 0,
      fraction: typeof p?.fraction === 'number' && Number.isFinite(p.fraction) ? Math.min(1, Math.max(0, p.fraction)) : 0 }
  }
  const marks = Array.isArray(input?.marks) ? input.marks.slice(0, 1000).flatMap(mark =>
    mark && typeof mark.id === 'string' && typeof mark.label === 'string' ? [{
      id: mark.id.slice(0, 80), label: mark.label.slice(0, 200), place: safePlace(mark.place),
      note: typeof mark.note === 'string' ? mark.note.slice(0, 3000) : undefined,
      source: typeof mark.source?.quote === 'string' && typeof mark.source?.chapterId === 'string'
        && Number.isSafeInteger(mark.source.from) && Number.isSafeInteger(mark.source.to)
        && mark.source.from >= 0 && mark.source.to - mark.source.from === mark.source.quote.length
        && mark.source.quote.length <= 5000 && typeof mark.source.prefix === 'string' && typeof mark.source.suffix === 'string'
        ? { ...mark.source, prefix: mark.source.prefix.slice(-32), suffix: mark.source.suffix.slice(0, 32) }
        : undefined,
    }] : []) : []
  return { place: safePlace(input?.place), marks, opened: Number.isFinite(input?.opened) ? input!.opened! : 0,
    rtl: Boolean(input?.rtl), layout: input?.layout === 'strip' ? 'strip' : 'page' }
}
export function readState(id: string) {
  try { return sanitizeState(JSON.parse(localStorage.getItem('wz:book:' + id) ?? 'null') ?? undefined) }
  catch { return sanitizeState(undefined) }
}
export function saveState(id: string, state: BookState) {
  localStorage.setItem('wz:book:' + id, JSON.stringify(state))
}
