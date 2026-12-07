export const syncFormat = 'haijing-wenzhou-sync'
export const syncSuffix = '.wenzhou-sync.json'
export const syncByteLimit = 100 * 1024 * 1024
export const syncChapterLimit = 3000
export const syncTextLimit = 500_000
const historyLimit = 48
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const sha = /^[0-9a-f]{64}$/

type Hash = (value: string) => string | Promise<string>
interface Version { content: string; head: string; depth: number; previous: string[] }
export interface ManuscriptSync { id: string; versions: Record<string, Version> }
export interface SyncChapter { id: string; title: string; body: string }
interface TransferChapter extends SyncChapter { version: Version }
export interface ManuscriptFile {
  format: typeof syncFormat; version: 1; id: string; title: string; author: string; chapters: TransferChapter[]
}
export interface SyncReport { added: number; updated: number; conflicts: number; skipped: number }

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
function validVersion(value: unknown): value is Version {
  return object(value) && typeof value.content === 'string' && sha.test(value.content)
    && typeof value.head === 'string' && sha.test(value.head)
    && typeof value.depth === 'number' && Number.isSafeInteger(value.depth) && value.depth >= 0 && value.depth < 1_000_000_000
    && Array.isArray(value.previous) && value.previous.length <= historyLimit
    && value.previous.every(entry => typeof entry === 'string' && sha.test(entry) && entry !== value.head)
}
export function validateManuscriptSync(value: unknown): asserts value is ManuscriptSync | undefined {
  if (value === undefined) return
  if (!object(value) || typeof value.id !== 'string' || !uuid.test(value.id) || !object(value.versions)
    || Object.keys(value.versions).length > 10_000
    || Object.entries(value.versions).some(([key, version]) => !uuid.test(key) || !validVersion(version))) {
    throw new Error('本机稿件同步记录格式无效。')
  }
}
export function parseManuscriptFile(value: unknown): ManuscriptFile {
  if (!object(value) || value.format !== syncFormat || value.version !== 1
    || typeof value.id !== 'string' || !uuid.test(value.id)
    || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 160
    || typeof value.author !== 'string' || value.author.length > 160
    || !Array.isArray(value.chapters) || !value.chapters.length || value.chapters.length > syncChapterLimit) {
    throw new Error('同步文件格式无效，或章节数超过 3000。')
  }
  const ids = new Set<string>()
  for (const entry of value.chapters) {
    if (!object(entry) || typeof entry.id !== 'string' || !uuid.test(entry.id) || ids.has(entry.id)
      || typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 160
      || typeof entry.body !== 'string' || entry.body.length > syncTextLimit || !validVersion(entry.version)) {
      throw new Error('同步文件的章节数据无效，每章最多支持 50 万个字符。')
    }
    ids.add(entry.id)
  }
  return value as unknown as ManuscriptFile
}

const fingerprint = (chapter: SyncChapter, hash: Hash) => hash(JSON.stringify([chapter.title, chapter.body]))
const keepHistory = (head: string, history: string[]) => [...new Set(history)].filter(value => value !== head).slice(0, historyLimit)

async function currentChapter(chapter: SyncChapter, previous: Version | undefined, hash: Hash): Promise<TransferChapter> {
  const content = await fingerprint(chapter, hash)
  if (previous?.content === content) return { ...chapter, version: previous }
  const head = await hash(chapter.id + ':' + content + ':' + (previous?.head ?? ''))
  return { ...chapter, version: { content, head, depth: previous ? previous.depth + 1 : 0, previous: previous ? keepHistory(head, [previous.head, ...previous.previous]) : [] } }
}
export async function createManuscriptFile(book: { id: string; title: string; author: string; manuscriptSync?: ManuscriptSync }, chapters: SyncChapter[], hash: Hash) {
  if (!chapters.length || chapters.length > syncChapterLimit || chapters.some(ch => ch.body.length > syncTextLimit)) {
    throw new Error('请选择有章节的作品。同步支持最多 3000 章，每章不超过 50 万个字符。')
  }
  const versions = { ...book.manuscriptSync?.versions }
  const selected: TransferChapter[] = []
  for (const { id, title, body } of chapters) {
    const entry = await currentChapter({ id, title, body }, versions[id], hash)
    versions[id] = entry.version
    selected.push(entry)
  }
  const file = parseManuscriptFile({ format: syncFormat, version: 1, id: book.manuscriptSync?.id ?? book.id, title: book.title, author: book.author, chapters: selected })
  return { file, metadata: { id: file.id, versions } }
}

async function joinVersions(local: TransferChapter, incoming: TransferChapter, chosen: TransferChapter, hash: Hash): Promise<Version> {
  const parents = [local.version.head, incoming.version.head].sort()
  const head = await hash(chosen.id + ':' + chosen.version.content + ':' + parents.join(':'))
  return { content: chosen.version.content, head, depth: Math.max(local.version.depth, incoming.version.depth) + 1, previous: keepHistory(head, [...parents, ...local.version.previous, ...incoming.version.previous]) }
}

function copyId(value: string) {
  return value.slice(0, 8) + '-' + value.slice(8, 12) + '-4' + value.slice(13, 16)
    + '-a' + value.slice(17, 20) + '-' + value.slice(20, 32)
}

export async function mergeManuscript(local: SyncChapter[], deleted: Set<string>, metadata: ManuscriptSync | undefined, incoming: ManuscriptFile, hash: Hash) {
  if (metadata && metadata.id !== incoming.id) throw new Error('该文件属于另一部已配对的作品。')
  const bookSync: ManuscriptSync = { id: incoming.id, versions: { ...metadata?.versions } }
  const byId = new Map(local.map(ch => [ch.id, ch]))
  const knownRemote = new Set(incoming.chapters.map(ch => ch.id))
  const changed = new Map<string, SyncChapter>()
  const report: SyncReport = { added: 0, updated: 0, conflicts: 0, skipped: 0 }
  for (const remote of incoming.chapters) {
    if (await fingerprint(remote, hash) !== remote.version.content) throw new Error('同步文件的章节校验失败，文件可能不完整。')
    if (deleted.has(remote.id)) { report.skipped++; continue }
    const entry = byId.get(remote.id)
    const canonical = { id: remote.id, title: remote.title, body: remote.body }
    if (!entry) {
      changed.set(remote.id, canonical)
      bookSync.versions[remote.id] = remote.version
      report.added++
      continue
    }

    const local = await currentChapter(entry, bookSync.versions[remote.id], hash)
    const ours = local.version
    const theirs = remote.version
    if (ours.head === theirs.head) {
      if (ours.content !== theirs.content) throw new Error('同步文件的版本编号与正文不一致。')
      bookSync.versions[remote.id] = { ...ours, previous: keepHistory(ours.head, [...ours.previous, ...theirs.previous]) }
    } else if (ours.previous.includes(theirs.head)) {
      bookSync.versions[remote.id] = ours
    } else if (theirs.previous.includes(ours.head)) {
      bookSync.versions[remote.id] = theirs
      if (ours.content !== theirs.content) { changed.set(remote.id, canonical); report.updated++ }
    } else if (ours.content === theirs.content) {
      bookSync.versions[remote.id] = await joinVersions(local, remote, local, hash)
    } else {
      const keepLocal = ours.depth === theirs.depth ? ours.head < theirs.head : ours.depth > theirs.depth
      const chosen = keepLocal ? local : remote
      const other = chosen === local ? remote : local
      const id = copyId(await hash('sync-conflict:' + remote.id + ':' + other.version.head))
      if (!byId.has(id) && !deleted.has(id) && !changed.has(id) && !knownRemote.has(id)) {
        changed.set(id, { id, title: ('同步冲突 · ' + other.title).slice(0, 160), body: other.body })
        report.conflicts++
      }
      if (chosen === remote) { changed.set(remote.id, canonical); report.updated++ }
      bookSync.versions[remote.id] = await joinVersions(local, remote, chosen, hash)
    }
  }
  return { metadata: bookSync, chapters: [...changed.values()], report }
}

export function syncResultMessage(report: SyncReport) {
  const messages = [
    report.added && '新增 ' + report.added + ' 章',
    report.updated && '更新 ' + report.updated + ' 章',
    report.conflicts && '保留 ' + report.conflicts + ' 份冲突副本',
    report.skipped && '跳过 ' + report.skipped + ' 个已回收章节',
  ].filter(Boolean)
  return messages.length ? messages.join('，') + '。' : '同步文件已核对，本机正文无需更新。'
}
