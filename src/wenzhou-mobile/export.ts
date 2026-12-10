import { syncSuffix, type ManuscriptFile } from '../wenzhou/manuscript-sync'
import type { Draft, WritingPosition } from './drafts'
import { chapterVolume, displayDraftTitle, writingVolumes } from './draft-catalog'
import type { DraftVersion } from './draft-versions'
import type { Book, Chapter, Snapshot } from '../wenzhou/types'
import type { BookContent, BookState, MobileBook } from './storage'

interface AndroidFileBridge {
  prepare(name: string): boolean
  append(chunk: string): boolean
  chooseDestination(): void
  discard(): void
}
declare global {
  interface Window {
    WenzhouFiles?: AndroidFileBridge
    wenzhouBack?: () => boolean
  }
}
export function exportNovel(book: MobileBook, data: Extract<BookContent, { kind: 'novel' }>, state: BookState) {
  const payload = JSON.stringify({
    format: 'haijing-wenzhou-mobile', version: 1,
    book: { title: book.title, author: book.author }, chapters: data.chapters, state,
  })
  saveFile(book.title, '.wenzhou-mobile.json', payload)
}

export function exportManuscript(book: MobileBook, drafts: Draft[], position?: WritingPosition, versions: DraftVersion[] = []) {
  const volumes = writingVolumes(book)
  const stamp = new Date().toISOString()
  const chapters: Chapter[] = drafts.map(draft => ({
    id: draft.id, volumeId: chapterVolume(draft, volumes), title: displayDraftTitle(draft), body: draft.body,
    deletedAt: draft.deletedAt ? new Date(draft.deletedAt).toISOString() : undefined,
    notes: '', status: 'draft', revision: draft.revision, createdAt: new Date(draft.created).toISOString(),
    updatedAt: new Date(draft.updated).toISOString(), role: 'body',
  }))
  const desktopBook: Book = {
    format: 'haijing-wenzhou', version: 1, id: book.id, title: book.title, author: book.author, description: '',
    targetWords: 0, createdAt: new Date(book.added).toISOString(), updatedAt: stamp,
    volumes, chapterIds: chapters.map(chapter => chapter.id),
    people: [], scenes: [], world: '', ideas: '', shelf: { groups: [], tags: [], form: '', usage: 'creation' },
  }
  const histories: Record<string, Snapshot[]> = {}
  const titles = new Map(chapters.map(chapter => [chapter.id, chapter.title]))
  for (const version of versions) {
    const title = titles.get(version.chapterId)
    if (!title) continue
    const entry: Snapshot = {
      id: version.id, chapterId: version.chapterId, title: version.title.trim() || title, body: version.body, notes: '',
      status: 'draft', revision: version.revision, createdAt: new Date(version.captured).toISOString(),
      kind: version.kind === 'sync' ? 'auto' : version.kind,
    }
    ;(histories[version.chapterId] ??= []).push(entry)
  }
  const payload = JSON.stringify({
    format: 'haijing-wenzhou-backup', version: 1, createdAt: stamp, book: desktopBook,
    chapters, histories, mobileWriting: { position },
  })
  saveFile(book.title, '.wenzhou.json', payload)
}

export function exportMobileSync(file: ManuscriptFile) {
  saveFile(file.title, syncSuffix, JSON.stringify(file))
}

function saveFile(title: string, suffix: string, payload: string) {
  const name = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 90) + suffix
  const blob = new Blob([payload], { type: 'application/json' })
  if (blob.size > 100 * 1024 * 1024) throw new Error('备份超过 100 MB，请缩小作品体积后再导出。')
  const native = window.WenzhouFiles
  if (native) {
    if (!native.prepare(name)) throw new Error('暂时无法准备备份文件。')
    try {
      // Avoid splitting a surrogate pair across native calls.
      let at = 0
      while (at < payload.length) {
        let end = Math.min(at + 32768, payload.length)
        if (end < payload.length && /[\uD800-\uDBFF]/.test(payload.charAt(end - 1))) end--
        if (!native.append(payload.slice(at, end))) throw new Error('备份超过容量，或手机没有足够空间。')
        at = end
      }
      native.chooseDestination()
    } catch (error) {
      native.discard()
      throw error
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
