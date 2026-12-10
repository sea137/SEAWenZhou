import { draftHistoryStore, mobileDatabase, result } from './storage'

export type VersionKind = 'manual' | 'auto' | 'sync' | 'restore'
export interface DraftVersion {
  id: string; bookId: string; chapterId: string; title: string; body: string; captured: number; revision: number; kind: VersionKind
}

export const versionLimit = 12
const interval = 3 * 60_000

export async function listVersions(bookId: string, chapterId: string): Promise<DraftVersion[]> {
  const db = await mobileDatabase()
  return (await result<DraftVersion[]>(db.transaction(draftHistoryStore).objectStore(draftHistoryStore).index('chapter').getAll([bookId, chapterId]))).reverse()
}

export async function snapshotDraft(tx: IDBTransaction, draft: { bookId: string; id: string; title: string; body: string; revision: number }, kind: VersionKind) {
  if (kind === 'auto' && !draft.body.trim()) return
  const store = tx.objectStore(draftHistoryStore)
  const keys = await result(store.index('chapter').getAllKeys([draft.bookId, draft.id])) as [string, string, number, string][]
  const captured = Date.now()
  const last = keys.at(-1)
  if (last && kind === 'auto' && captured - last[2] < interval) return
  const newest: DraftVersion | undefined = last ? await result(store.get(last)) : undefined
  if (newest?.revision === draft.revision && newest.title === draft.title && newest.body === draft.body) {
    if (kind === 'manual' && newest.kind === 'auto') store.put({ ...newest, kind })
    return
  }
  store.put({ id: crypto.randomUUID(), bookId: draft.bookId, chapterId: draft.id, title: draft.title,
    body: draft.body, captured, revision: draft.revision, kind } satisfies DraftVersion)
  keys.slice(0, Math.max(0, keys.length + 1 - versionLimit)).forEach(key => store.delete(key))
}
