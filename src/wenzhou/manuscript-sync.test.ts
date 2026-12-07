import { createHash, randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createManuscriptFile, mergeManuscript, parseManuscriptFile, type SyncChapter } from './manuscript-sync'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const novel = { id: randomUUID(), title: '雾港', author: '' }
const chapter: SyncChapter = { id: randomUUID(), title: '海潮', body: '出航。' }
const build = (rows: SyncChapter[], sync?: Awaited<ReturnType<typeof createManuscriptFile>>['metadata']) =>
  createManuscriptFile({ ...novel, manuscriptSync: sync }, rows, hash)

it('advances a chapter in either direction and ignores a stale packet after a deliberate revert', async () => {
  const initial = await build([chapter])
  const phoneText = { ...chapter, body: '驶入港口。' }
  const phone = await build([phoneText], initial.metadata)
  const computer = await mergeManuscript([chapter], new Set(), initial.metadata, phone.file, hash)
  expect(computer.report.updated).toBe(1)
  expect(computer.chapters).toEqual([phoneText])
  const revert = await build([chapter], computer.metadata)
  const old = await mergeManuscript([chapter], new Set(), revert.metadata, phone.file, hash)
  expect(old.report.updated).toBe(0)
  expect(old.report.conflicts).toBe(0)
})

it('produces the same main and conflict chapters from independent edits and deduplicates repeated transfers', async () => {
  const initial = await build([chapter])
  const left = { ...chapter, body: '手机改稿。' }
  const right = { ...chapter, body: '电脑改稿。' }
  const [a, b] = await Promise.all([build([left], initial.metadata), build([right], initial.metadata)])
  const landed = await mergeManuscript([left], new Set(), a.metadata, b.file, hash)
  const other = await mergeManuscript([right], new Set(), b.metadata, a.file, hash)
  const rows = (original: SyncChapter, changes: SyncChapter[]) => [changes.find(ch => ch.id === original.id) ?? original, ...changes.filter(ch => ch.id !== original.id)]
  expect(rows(left, landed.chapters)).toEqual(rows(right, other.chapters))
  expect(rows(left, landed.chapters).map(entry => entry.body)).toEqual(expect.arrayContaining([left.body, right.body]))
  const current = await build(rows(left, landed.chapters), landed.metadata)
  const again = await mergeManuscript(rows(left, landed.chapters), new Set(), current.metadata, b.file, hash)
  expect(again.chapters).toEqual([])
})

it('checks scope, integrity and tombstones before a caller can commit', async () => {
  const initial = await build([chapter])
  const bad = parseManuscriptFile({ ...initial.file, chapters: [{ ...initial.file.chapters[0], body: '截断。' }] })
  await expect(mergeManuscript([], new Set(), undefined, bad, hash)).rejects.toThrow('校验失败')
  await expect(mergeManuscript([], new Set(), { ...initial.metadata, id: randomUUID() }, initial.file, hash)).rejects.toThrow('另一部')
  const deleted = await mergeManuscript([], new Set([chapter.id]), initial.metadata, initial.file, hash)
  expect(deleted.chapters).toEqual([])
  expect(deleted.report.skipped).toBe(1)
})
