import { createHash } from 'node:crypto'
import { locateSource } from '../../src/wenzhou/knowledge-model'
import { sameStoryRecord, storyKinds } from '../../src/wenzhou/story-analysis'
import type { Book, BookMutation, Chapter } from '../../src/wenzhou/types'
import { validateSource } from './knowledge-storage'

type StoryMutation = Extract<BookMutation, { kind: 'story-accept' | 'story-remove' | 'story-restore' }>
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
export const chapterFingerprint = (body: string) => createHash('sha256').update(body).digest('hex')

export function validateStory(book: Book) {
  const entries = book.storyRecords
  if (entries === undefined) return
  if (!Array.isArray(entries) || entries.length > 5000) throw new Error('每部作品最多保存 5000 条定稿记录。')
  const ids = new Set<string>()
  for (const entry of entries) {
    if (!entry || typeof entry.id !== 'string' || !uuid.test(entry.id) || ids.has(entry.id)
      || !storyKinds.includes(entry.kind) || typeof entry.subject !== 'string' || !entry.subject.trim() || entry.subject.length > 100
      || typeof entry.detail !== 'string' || !entry.detail.trim() || entry.detail.length > 1400
      || (entry.kind === 'thread' ? entry.state !== 'open' && entry.state !== 'resolved' : entry.state !== undefined)
      || (entry.deletedAt !== undefined && (typeof entry.deletedAt !== 'string' || !Number.isFinite(Date.parse(entry.deletedAt))))) {
      throw new Error('作品中的定稿记录无效。')
    }
    validateSource(entry.source)
    if (entry.source.quote.length > 800) throw new Error('定稿记录的出处过长。')
    ids.add(entry.id)
  }
}

export function mutateStory(book: Book, chapters: Chapter[], mutation: StoryMutation) {
  const entries = book.storyRecords ?? []
  if (mutation.kind !== 'story-accept') {
    const entry = entries.find(item => item.id === mutation.id)
    if (!entry) throw new Error('找不到这条定稿记录。')
    if (mutation.kind === 'story-remove') entry.deletedAt = new Date().toISOString()
    else delete entry.deletedAt
    return
  }

  const chapter = chapters.find(item => item.id === mutation.chapterId && !item.deletedAt)
  if (!chapter || chapter.status !== 'final' || chapterFingerprint(chapter.body) !== mutation.fingerprint) {
    throw new Error('定稿正文已变化，请重新整理后再保存。')
  }
  if (!Array.isArray(mutation.entries) || !mutation.entries.length || mutation.entries.length > 24) throw new Error('请选择要保存的记录。')
  validateStory({ ...book, storyRecords: mutation.entries })
  const next = [...entries]
  for (const entry of mutation.entries) {
    if (entry.source.chapterId !== chapter.id || !('from' in locateSource(entry.source, chapter.body))) {
      throw new Error('其中一条记录的原文已无法定位。')
    }
    const at = next.findIndex(existing => sameStoryRecord(existing, entry))
    if (at < 0) next.push(entry)
    else if (next[at].deletedAt) next[at] = { ...entry, id: next[at].id, deletedAt: undefined }
  }
  book.storyRecords = next
}
