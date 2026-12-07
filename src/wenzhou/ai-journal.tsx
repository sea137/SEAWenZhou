import { useEffect, useId, useRef, useState } from 'react'
import { ArrowUpRight, Clock3, Copy, History, Square, Trash2, X } from 'lucide-react'
import { jobLabels, type AiJobRecord, type AiJobStart, type AiJobSummary } from './ai-writing-model'
import { Button, IconButton, dateLabel } from './ui'
import { StoryResult, jumpToStorySource } from './story-result'
import type { TextSource } from './knowledge-model'
import { desktop, explain, type Workspace } from './workspace'

interface JournalState {
  bookId: string
  jobs: AiJobSummary[]
  loading: boolean
  next?: string
  error?: string
}

function mergeJobs(previous: AiJobSummary[], additions: AiJobSummary[]) {
  const unique = new Map(previous.map(job => [job.id, job]))
  for (const job of additions) {
    const existing = unique.get(job.id)
    if (existing && (existing.updatedAt > job.updatedAt || (existing.status !== 'running' && job.status === 'running'))) continue
    unique.set(job.id, job)
  }
  return [...unique.values()].sort((left, right) => right.id.localeCompare(left.id))
}

export function useAiJournal(bookId: string) {
  const [state, setState] = useState<JournalState>({ bookId: '', jobs: [], loading: false })
  const [reload, setReload] = useState(0)
  const moreRequest = useRef<symbol | null>(null)
  const removedIds = useRef(new Set<string>())

  useEffect(() => {
    moreRequest.current = null
    setState({ bookId, jobs: [], loading: Boolean(bookId) })
    if (!bookId) return
    let alive = true
    const removed = new Set<string>()
    removedIds.current = removed
    const unsubscribe = desktop.aiJournal.onChange(change => {
      if (change.kind === 'remove') {
        if (change.bookId !== bookId) return
        removed.add(change.id)
        setState(value => value.bookId === bookId ? { ...value, jobs: value.jobs.filter(job => job.id !== change.id) } : value)
      } else if (change.job.bookId === bookId) {
        setState(value => value.bookId === bookId ? { ...value, jobs: mergeJobs(value.jobs, [change.job]) } : value)
      }
    })
    void desktop.aiJournal.list(bookId).then(page => {
      if (alive) setState(value => value.bookId === bookId
        ? { ...value, jobs: mergeJobs(page.jobs.filter(job => !removed.has(job.id)), value.jobs), next: page.next, loading: false }
        : value)
    }).catch(error => {
      if (alive) setState(value => value.bookId === bookId ? { ...value, loading: false, error: explain(error) } : value)
    })
    return () => { alive = false; unsubscribe() }
  }, [bookId, reload])

  const start = async (input: AiJobStart) => {
    const job = await desktop.aiJournal.start(input)
    setState(value => value.bookId === job.bookId ? { ...value, jobs: mergeJobs(value.jobs, [job]) } : value)
    return job
  }

  const loadMore = async () => {
    if (!state.next || state.bookId !== bookId || moreRequest.current) return
    const token = Symbol()
    moreRequest.current = token
    setState(value => ({ ...value, loading: true, error: undefined }))
    try {
      const page = await desktop.aiJournal.list(bookId, state.next)
      if (moreRequest.current === token) setState(value => value.bookId === bookId
        ? { ...value, jobs: mergeJobs(page.jobs.filter(job => !removedIds.current.has(job.id)), value.jobs), next: page.next, loading: false }
        : value)
    } catch (error) {
      if (moreRequest.current === token) setState(value => value.bookId === bookId ? { ...value, loading: false, error: explain(error) } : value)
    } finally {
      if (moreRequest.current === token) moreRequest.current = null
    }
  }

  return {
    ...(state.bookId === bookId ? state : { bookId, jobs: [], loading: Boolean(bookId) }),
    start, loadMore, refresh: () => setReload(value => value + 1),
  }
}

export type AiJournalView = ReturnType<typeof useAiJournal>
export type AiWritingRequest = { kind: 'review' | 'retry'; job: AiJobRecord }
  | { kind: 'revision'; job: AiJobRecord; source: TextSource; instruction: string }

function historyLabel(job: AiJobSummary) {
  if (job.task === '章节审稿' && (job.status === 'ready' || job.status === 'applied')) return job.status === 'ready' ? '待核对' : '已核对'
  if (job.task === '定稿整理' && (job.status === 'ready' || job.status === 'applied')) return job.status === 'ready' ? '待保存' : '已完成'
  return jobLabels[job.status]
}

export function AiJournalButton({ journal, open, onClick }: { journal: AiJournalView; open: boolean; onClick: () => void }) {
  const running = journal.jobs.filter(job => job.status === 'running').length
  const waiting = journal.jobs.filter(job => job.status === 'ready')
  const ready = waiting.length
  const readyLabel = waiting.some(job => job.task === '章节审稿' || job.task === '定稿整理') ? '待处理' : '待采纳'
  return <Button
    className={'ai-journal-button' + (running || ready || open ? ' has-ai-jobs' : '')}
    onClick={onClick}
    aria-label="AI 生成记录"
    aria-expanded={open}
    aria-controls={open ? 'ai-journal-drawer' : undefined}
  >
    {running ? <Clock3 size={15} /> : <History size={15} />}
    <span>{running ? `生成中 · ${running}` : ready ? `${readyLabel} · ${ready}` : '生成记录'}</span>
  </Button>
}

const filters = [
  ['all', '全部'],
  ['running', '进行中'],
  ['ready', '待处理'],
] as const
type JournalFilter = (typeof filters)[number][0]

export function AiJournalDrawer({ w, journal, chapterId, onClose, onOpen }: {
  w: Workspace
  journal: AiJournalView
  chapterId: string
  onClose: () => void
  onOpen: (request: AiWritingRequest) => Promise<void>
}) {
  const [filter, setFilter] = useState<JournalFilter>('all')
  const [currentChapterOnly, setCurrentChapterOnly] = useState(false)
  const [selected, setSelected] = useState('')
  const [detail, setDetail] = useState<AiJobRecord | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [stopping, setStopping] = useState('')
  const drawer = useRef<HTMLElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const scoped = currentChapterOnly ? journal.jobs.filter(job => job.chapterId === chapterId) : journal.jobs
  const counts = { running: scoped.filter(job => job.status === 'running').length, ready: scoped.filter(job => job.status === 'ready').length }
  const jobs = filter === 'all' ? scoped : scoped.filter(job => job.status === filter)
  const current = jobs.find(job => job.id === selected) ?? jobs[0]

  useEffect(() => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && document.activeElement !== drawer.current) {
      origin.current = document.activeElement
    }
    drawer.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!current) return
    let alive = true
    void desktop.aiJournal.get(current.bookId, current.id).then(value => {
      if (alive) setDetail(value)
    }).catch(error => {
      if (alive) setMessage(explain(error))
    })
    return () => { alive = false }
  }, [current?.bookId, current?.id, current?.status, current?.updatedAt, current?.storageError])

  const close = () => {
    if (drawer.current?.contains(document.activeElement) && origin.current?.isConnected) origin.current.focus({ preventScroll: true })
    onClose()
  }

  const record = detail?.id === current?.id && detail?.status === current?.status ? detail : null
  const action = async (run: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setMessage('')
    try { await run() } catch (error) { setMessage(explain(error)) } finally { setBusy(false) }
  }

  const remove = () => action(async () => {
    if (!current || !await desktop.confirm('删除这条本机生成记录？已采纳的正文和已保存的定稿记录会保留。')) return
    await desktop.aiJournal.remove(current.bookId, current.id)
    setSelected('')
  })

  const stop = () => action(async () => {
    if (!current) return
    setStopping(current.id)
    try {
      await desktop.aiJournal.stop(current.bookId, current.id)
    } catch (error) {
      setStopping('')
      throw error
    }
  })

  const copy = () => action(async () => {
    if (!record?.result) return
    await navigator.clipboard.writeText(record.result)
    setMessage('建议已复制。')
  })

  const empty = filter === 'running' ? '暂无进行中的任务' : filter === 'ready' ? '暂无待处理的结果' : '还没有生成记录'

  return (
    <section id="ai-journal-drawer" ref={drawer} tabIndex={-1} className="ai-journal-drawer" role="dialog" aria-modal="false" aria-labelledby={titleId} onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }}>
      <header className="ai-journal-header">
        <div><History size={17} aria-hidden="true" /><h2 id={titleId}>AI 生成记录</h2></div>
        <IconButton label="关闭生成记录" onClick={close}><X size={17} /></IconButton>
      </header>
      <div className="ai-history-controls">
        <div className="ai-history-filters" role="group" aria-label="筛选生成状态">
          {filters.map(([value, label]) => <button
            type="button" key={value} aria-pressed={filter === value}
            onClick={() => { setFilter(value); setMessage('') }}
          >{label}{value !== 'all' && counts[value] > 0 && <small>{counts[value]}</small>}</button>)}
        </div>
        {chapterId && <Button className="ai-pinned-chapter" aria-pressed={currentChapterOnly} onClick={() => {
          setCurrentChapterOnly(value => !value)
          setMessage('')
        }}>仅本章</Button>}
      </div>
      <nav className="ai-journal-list" aria-label="本书生成记录">
        {jobs.map(job => (
          <button
            type="button" key={job.id} className="ai-journal-row"
            aria-current={current?.id === job.id ? 'true' : undefined}
            onClick={() => { setSelected(job.id); setMessage('') }}
          >
            <strong title={job.chapterTitle}>{job.chapterTitle}</strong>
            <span>{job.task} · {dateLabel(job.createdAt)}</span>
            <small className={'ai-job-label status-' + job.status}>{historyLabel(job)}</small>
          </button>
        ))}
        {journal.next && <Button disabled={journal.loading} className="ai-journal-more" onClick={() => void journal.loadMore()}>更早的记录</Button>}
        {journal.loading && <small className="ai-journal-empty" role="status">正在读取…</small>}
      </nav>
      <section className="ai-journal-detail" aria-label="本次生成">
        {current ? <>
          <header>
            <div><h3>{current.task}</h3><p>{current.model || '本机记录'}</p></div>
            <span className={'ai-job-label status-' + current.status}>{historyLabel(current)}</span>
          </header>
          <div className="ai-journal-result">
            {current.status === 'running' && <p className="ai-journal-hint" role="status">
              {stopping === current.id ? '正在停止生成…' : '生成在后台进行，可以继续写作或切换章节。'}
            </p>}
            {current.error && <p className="ai-journal-hint">{current.error}</p>}
            {current.truncated && <p className="ai-journal-hint">模型已到达输出上限，建议核对结尾。</p>}
            {current.storageError && <p className="ai-journal-hint" role="alert">{current.storageError}</p>}
            {!record && ['applied', 'ready'].includes(current.status) && !message && <p className="ai-journal-hint" role="status">正在读取建议…</p>}
            {record?.analysis && <StoryResult key={record.id} job={record} w={w} busy={busy} action={action} onOpen={onOpen} onJump={async source => { await jumpToStorySource(w, source) }} />}
            {record?.result && <pre>{record.result}</pre>}
          </div>
          <footer>
            {current.status === 'running' ? <Button disabled={busy || stopping === current.id} onClick={() => void stop()}><Square size={14} />停止生成</Button> : <>
              {record?.result && <>
                {record.status === 'ready' && <Button primary disabled={busy} onClick={() => void action(() => onOpen({ kind: 'review', job: record }))}><ArrowUpRight size={15} />在正文中对照</Button>}
                <Button disabled={busy} onClick={() => void copy()}><Copy size={14} />复制建议</Button>
              </>}
              {record && ['failed', 'cancelled', 'interrupted'].includes(record.status) && <Button disabled={busy} onClick={() => void action(() => onOpen({ kind: 'retry', job: record }))}>重新发起</Button>}
              {current.storageError && <Button disabled={busy} onClick={() => void action(() => desktop.aiJournal.retrySave(current.bookId, current.id))}>重试保存</Button>}
              <IconButton label="删除生成记录" disabled={busy} onClick={() => void remove()}><Trash2 size={15} /></IconButton>
            </>}
          </footer>
        </> : <div className="ai-journal-placeholder"><h3>{empty}</h3>{filter === 'all' && !currentChapterOnly && !journal.loading && !journal.error && <p>在正文选一段文字，或从大纲生成本章草稿。</p>}</div>}
        {journal.error && <div className="ai-journal-hint" role="alert">{journal.error} <Button onClick={journal.refresh}>重试</Button></div>}
        {message && <p className="ai-journal-message" role="status">{message}</p>}
      </section>
    </section>
  )
}
