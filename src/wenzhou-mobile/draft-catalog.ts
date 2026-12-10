import type { DraftHeader } from './drafts'
import type { DraftVolume, MobileBook } from './storage'

export type CatalogCommand =
  | { kind: 'new-volume'; title: string }
  | { kind: 'rename-volume'; volumeId: string; title: string }
  | { kind: 'move'; id: string; volumeId: string }
  | { kind: 'reorder'; id: string; direction: -1 | 1 }
  | { kind: 'trash' | 'restore'; id: string }

export function writingVolumes(book: Pick<MobileBook, 'id' | 'writingVolumes'>) {
  return book.writingVolumes?.length ? book.writingVolumes : [{ id: book.id, title: '第一卷' }]
}
export function chapterVolume(row: DraftHeader, volumes: DraftVolume[]) {
  return volumes.find(volume => volume.id === row.volumeId)?.id ?? volumes[0].id
}
export function orderedDrafts(rows: DraftHeader[], volumes: DraftVolume[]) {
  const rank = new Map(volumes.map((volume, index) => [volume.id, index]))
  return [...rows].sort((a, b) =>
    rank.get(chapterVolume(a, volumes))! - rank.get(chapterVolume(b, volumes))! || a.order - b.order)
}
export function displayDraftTitle(row: Pick<DraftHeader, 'title' | 'order'>) {
  return row.title.trim() || '第 ' + (row.order + 1) + ' 章'
}

export function organizeDrafts(volumes: DraftVolume[], rows: DraftHeader[], command: CatalogCommand, newId: () => string, stamp: number) {
  if (command.kind === 'new-volume' || command.kind === 'rename-volume') {
    const value = command.title.trim().slice(0, 160)
    if (!value) throw new Error('请输入卷名。')
    if (command.kind === 'new-volume') {
      if (volumes.length >= 500) throw new Error('一部作品最多 500 卷。')
      return { volumes: [...volumes, { id: newId(), title: value }], rows: [] }
    }
    if (!volumes.some(volume => volume.id === command.volumeId)) throw new Error('找不到这个分卷。')
    return { volumes: volumes.map(volume => volume.id === command.volumeId ? { ...volume, title: value } : volume), rows: [] }
  }

  const row = rows.find(chapter => chapter.id === command.id)
  if (!row || (command.kind === 'restore' ? !row.deletedAt : Boolean(row.deletedAt))) throw new Error('章节状态已变化，请重新打开目录。')
  if (command.kind === 'trash') {
    if (rows.filter(chapter => !chapter.deletedAt).length <= 1) throw new Error('请至少保留一章可编辑的正文。')
    return { volumes, rows: [{ ...row, deletedAt: stamp }] }
  }
  if (command.kind === 'restore') return { volumes, rows: [{ ...row, deletedAt: undefined }] }

  const currentVolume = chapterVolume(row, volumes)
  const ordered = orderedDrafts(rows, volumes)
  if (command.kind === 'move') {
    if (!volumes.some(volume => volume.id === command.volumeId)) throw new Error('目标分卷已变化。')
    if (command.volumeId === currentVolume) return { volumes, rows: [] }
    const last = ordered.filter(chapter => chapterVolume(chapter, volumes) === command.volumeId).at(-1)
    return { volumes, rows: [{ ...row, title: displayDraftTitle(row), volumeId: command.volumeId, order: last ? last.order + 1 : 0 }] }
  }

  if (command.kind !== 'reorder') return { volumes, rows: [] }
  const siblings = ordered.filter(chapter => !chapter.deletedAt && chapterVolume(chapter, volumes) === currentVolume)
  const other = siblings[siblings.findIndex(chapter => chapter.id === row.id) + command.direction]
  if (!other) return { volumes, rows: [] }
  return { volumes, rows: [
    { ...row, title: displayDraftTitle(row), order: other.order },
    { ...other, title: displayDraftTitle(other), order: row.order },
  ] }
}
