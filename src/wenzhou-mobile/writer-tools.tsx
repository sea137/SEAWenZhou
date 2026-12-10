import { useEffect, useState } from 'react'
import { ArrowUpRight, History, Save, Search } from 'lucide-react'
import { displayDraftTitle } from './draft-catalog'
import { searchDrafts, type Draft, type DraftHit } from './drafts'
import { listVersions, versionLimit, type DraftVersion } from './draft-versions'
import { Sheet } from './reader'

export function WriterSearch({ bookId, disabled, onClose, onOpen }: {
  bookId: string
  disabled: boolean
  onClose: () => void
  onOpen: (hit: DraftHit) => void
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<DraftHit[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const term = query.trim()
  useEffect(() => {
    const request = new AbortController()
    setHits([])
    setError('')
    setLoading(Boolean(term))
    if (!term) return
    const timer = setTimeout(() => {
      void searchDrafts(bookId, term, request.signal).then(result => {
        if (!request.signal.aborted) setHits(result)
      }).catch(failure => { if (!request.signal.aborted) setError(failure.message) })
        .finally(() => { if (!request.signal.aborted) setLoading(false) })
    }, 220)
    return () => { request.abort(); clearTimeout(timer) }
  }, [bookId, term])
  return <Sheet title="搜索作品正文" onClose={onClose}>
    <label className="writer-search-input"><Search size={18} /><input autoFocus type="search" maxLength={120}
      value={query} onChange={event => setQuery(event.target.value)} aria-label="搜索章节和正文" placeholder="输入关键词" /></label>
    <p className="sheet-empty" role={error ? 'alert' : 'status'}>{error || (loading ? '正在本机搜索…'
      : term ? hits.length ? (hits.length === 60 ? '显示前 60 个匹配章节。' : '找到 ' + hits.length + ' 个匹配章节。') : '没有匹配的章节。'
        : '搜索本作品的章节标题与正文。')}</p>
    <section className="sheet-list writer-toc writer-search-results" aria-label="正文搜索结果">
      {hits.map(hit => <button key={hit.chapter.id} type="button" disabled={disabled} onClick={() => onOpen(hit)}>
        <span><strong>{displayDraftTitle(hit.chapter)}</strong><small>{hit.volume}</small><span>{hit.snippet}</span></span><ArrowUpRight size={17} />
      </button>)}
    </section>
  </Sheet>
}

const versionLabels: Record<DraftVersion['kind'], string> = { auto: '自动留档', manual: '手动快照', sync: '同步前', restore: '还原前' }
const versionDate = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

export function WriterHistory({ draft, disabled, onClose, onCapture, onRestore }: {
  draft: Draft
  disabled: boolean
  onClose: () => void
  onCapture: () => Promise<boolean>
  onRestore: (version: DraftVersion) => Promise<boolean>
}) {
  const [versions, setVersions] = useState<DraftVersion[]>([])
  const [ready, setReady] = useState(false)
  const [load, setLoad] = useState(0)
  const [selected, select] = useState('')
  const [side, setSide] = useState<'current' | 'old'>('old')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void listVersions(draft.bookId, draft.id).then(items => {
      if (active) { setVersions(items); setError('') }
    }).catch(failure => { if (active) setError(failure.message) }).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [draft.bookId, draft.id, load])
  const choice = versions.find(item => item.id === selected)
  return <Sheet title="章节版本历史" onClose={onClose}>
    <div className="catalog-toolbar">
      <button type="button" className="primary" disabled={disabled} onClick={() => {
        void onCapture().then(saved => { if (saved) setLoad(value => value + 1) })
      }}><Save size={16} />保存快照</button>
      <small>{displayDraftTitle(draft)} · 保留最近 {versionLimit} 份</small>
    </div>
    {error && <p role="alert">{error}</p>}
    {ready && !versions.length && <p className="sheet-empty">这一章还没有历史版本。</p>}
    <div className="sheet-list writer-history-list" aria-label="历史版本">
      {versions.map(item => <button key={item.id} type="button" aria-current={selected === item.id ? 'true' : undefined} onClick={() => {
        select(item.id); setSide('old'); setConfirm(false)
      }}><span><History size={15} />{versionLabels[item.kind]}</span><small>{versionDate.format(item.captured)}</small></button>)}
    </div>
    {choice && <>
      <div className="choices" aria-label="版本查看">
        <button type="button" aria-pressed={side === 'old'} onClick={() => setSide('old')}>所选版本</button>
        <button type="button" aria-pressed={side === 'current'} onClick={() => setSide('current')}>当前正文</button>
      </div>
      <section className="writer-version-preview" aria-label={side === 'old' ? '历史正文' : '当前正文'}>
        <strong>{side === 'old' ? choice.title : draft.title}</strong>
        <pre>{(side === 'old' ? choice.body : draft.body) || '本章正文为空。'}</pre>
      </section>
      {confirm ? <>
        <p className="writer-export-help">还原前会为当前正文保留一份快照。</p>
        <div className="catalog-toolbar">
          <button className="primary" type="button" disabled={disabled} onClick={() => void onRestore(choice)}>确认还原</button>
          <button className="secondary" type="button" onClick={() => setConfirm(false)}>取消</button>
        </div>
      </> : <button type="button" className="secondary" disabled={disabled} onClick={() => setConfirm(true)}>还原此版本</button>}
    </>}
  </Sheet>
}
