import { useState } from 'react'
import { ArrowUpRight, Check, ClipboardList } from 'lucide-react'
import type { AiJobRecord } from './ai-writing-model'
import type { AiWritingRequest } from './ai-journal'
import { locateSource, type TextSource } from './knowledge-model'
import { sameStoryRecord, type StoryKind, type StoryRecord } from './story-analysis'
import { earlierChapters } from './story-references'
import { Button, Modal } from './ui'
import { desktop, type Workspace } from './workspace'

const labels: Record<StoryKind, string> = { summary: '摘要', character: '人物变化', thread: '伏笔' }

export async function jumpToStorySource(w: Workspace, source: TextSource) {
  const chapter = w.project?.chapters.find(item => item.id === source.chapterId && !item.deletedAt)
  const location = locateSource(source, chapter?.body)
  if (!('from' in location)) {
    w.notice(location.status === 'ambiguous' ? '原文出现多处相同文字，请按引文查找。' : '这段原文已经变动或移除，请核对引文。')
    return false
  }
  if (!await w.chooseChapter(source.chapterId)) return false
  w.setSearchJump({ chapterId: source.chapterId, from: location.from, to: location.to })
  return true
}

function SourceQuote({ source, label, onJump }: { source: TextSource; label: string; onJump: () => void }) {
  return <figure className="story-source-quote">
    <button type="button" onClick={onJump}><ArrowUpRight size={13} />{label}</button>
    <blockquote>{source.quote}</blockquote>
  </figure>
}

function RecordTag({ entry }: { entry: StoryRecord }) {
  return <small>{entry.kind === 'thread' ? entry.state === 'open' ? '待回收伏笔' : '已回收伏笔' : labels[entry.kind]}</small>
}

export function StoryResult({ job, w, busy, action, onOpen, onJump }: {
  job: AiJobRecord
  w: Workspace
  busy: boolean
  action: (run: () => Promise<unknown>) => Promise<void>
  onOpen: (request: AiWritingRequest) => Promise<void>
  onJump: (source: TextSource) => Promise<void>
}) {
  const [selection, setSelection] = useState<string[]>([])
  const analysis = job.analysis
  if (!analysis) return null

  if (analysis.kind === 'review') return <div className="story-result">
    {analysis.issues.length === 0 && <p className="ai-journal-hint">模型在本次送审内容里未指出值得核对的问题。</p>}
    {analysis.issues.map(issue => <article className="story-result-card" key={issue.id}>
      <header><h4>{issue.title}</h4><small>{issue.decision === 'intentional' ? '有意安排' : issue.decision === 'done' ? '已核对' : issue.current && issue.reference ? '有原文可对照' : '待核实'}</small></header>
      <p>{issue.description}</p>
      {issue.current && <SourceQuote source={issue.current} label="查看当前章原文" onJump={() => void onJump(issue.current!)} />}
      {issue.reference && <SourceQuote source={issue.reference} label="查看较早章节原文" onJump={() => void onJump(issue.reference!)} />}
      {issue.suggestion && <div className="story-revision"><strong>可选改法</strong><p>{issue.suggestion}</p></div>}
      <div className="story-result-actions">
        {issue.current && issue.suggestion && <Button disabled={busy} onClick={() => void action(() => onOpen({
          kind: 'revision', job, source: issue.current!, instruction: '只处理这段文字。保持原意、视角和文风。按作者核对后的处理方向修订：' + issue.suggestion,
        }))}>对照改写</Button>}
        {issue.decision === 'pending' ? <>
          <Button disabled={busy} onClick={() => void action(() => desktop.aiJournal.decideReview(job.bookId, job.id, issue.id, 'intentional'))}>有意安排</Button>
          <Button disabled={busy} onClick={() => void action(() => desktop.aiJournal.decideReview(job.bookId, job.id, issue.id, 'done'))}>标为已核对</Button>
        </> : <Button disabled={busy} onClick={() => void action(() => desktop.aiJournal.decideReview(job.bookId, job.id, issue.id, 'pending'))}>重新核对</Button>}
      </div>
    </article>)}
  </div>

  const entries = analysis.entries.map(entry => ({
    entry, accepted: (w.project?.book.storyRecords ?? []).some(saved => !saved.deletedAt && sameStoryRecord(saved, entry)),
  }))
  const selected = entries.filter(({ entry, accepted }) => !accepted && selection.includes(entry.id)).map(({ entry }) => entry.id)
  const accept = () => action(async () => {
    if (!await w.flush()) return
    const project = await desktop.aiJournal.acceptStory(job.bookId, job.id, selected)
    w.updateStoryRecords(project)
    setSelection([])
  })
  return <div className="story-result">
    {analysis.unverified > 0 && <p className="ai-journal-hint">{analysis.unverified} 条候选缺少可用的原文出处或内容，已从可保存列表移除。</p>}
    {entries.length === 0 && <p className="ai-journal-hint">这次没有通过出处核对的定稿记录。</p>}
    {entries.map(({ entry, accepted }) => <article key={entry.id} className="story-result-card">
      <header>
        <label><input type="checkbox" disabled={accepted || busy} checked={accepted || selection.includes(entry.id)}
          onChange={event => setSelection(event.target.checked ? [...selection, entry.id] : selection.filter(id => id !== entry.id))} /><strong>{entry.subject}</strong></label>
        <RecordTag entry={entry} />
      </header>
      <p>{entry.detail}</p>
      <SourceQuote source={entry.source} label="查看定稿原文" onJump={() => void onJump(entry.source)} />
      {accepted && <small className="story-saved"><Check size={14} />已保存</small>}
    </article>)}
    {entries.some(({ accepted }) => !accepted) && <div className="story-result-actions">
      <Button primary disabled={!selected.length || busy} onClick={() => void accept()}>保存所选记录{selected.length ? ' · ' + selected.length : ''}</Button>
    </div>}
  </div>
}

export function StoryRecordsDialog({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const [kind, setKind] = useState<StoryKind | 'all'>('all')
  const [showRemoved, setShowRemoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [onlyEarlier, setOnlyEarlier] = useState(true)
  const project = w.project!
  const earlier = new Set(earlierChapters(project, w.chapterId).map(item => item.id))
  const order = new Map(project.chapters.map((item, index) => [item.id, index]))
  const records = (project.book.storyRecords ?? []).filter(entry => (kind === 'all' || entry.kind === kind)
    && (Boolean(entry.deletedAt) === showRemoved) && (!onlyEarlier || earlier.has(entry.source.chapterId) || entry.source.chapterId === w.chapterId))
    .reverse().sort((a, b) => (order.get(b.source.chapterId) ?? -1) - (order.get(a.source.chapterId) ?? -1))

  const move = async (entry: StoryRecord) => {
    setBusy(true)
    try { await w.mutate({ kind: entry.deletedAt ? 'story-restore' : 'story-remove', id: entry.id }) }
    finally { setBusy(false) }
  }
  return <Modal wide title="人物与伏笔" onClose={onClose}>
    <section className="story-records">
      <div className="story-record-controls">
        <div className="story-presets" role="group" aria-label="筛选定稿记录">
          <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>全部</button>
          {(Object.keys(labels) as StoryKind[]).map(key => <button type="button" key={key} aria-pressed={kind === key} onClick={() => setKind(key)}>{labels[key]}</button>)}
        </div>
        <label><input type="checkbox" checked={onlyEarlier} onChange={event => setOnlyEarlier(event.target.checked)} />截至当前章</label>
        <label><input type="checkbox" checked={showRemoved} onChange={event => setShowRemoved(event.target.checked)} />已移除</label>
      </div>
      {records.length === 0 && <div className="story-record-empty"><ClipboardList size={23} aria-hidden="true" /><p>{showRemoved ? '没有已移除的记录。' : '这里会显示已确认的定稿摘要、人物变化和伏笔。'}</p></div>}
      {records.map(entry => {
        const chapter = project.chapters.find(item => item.id === entry.source.chapterId)
        const active = chapter?.status === 'final' && !chapter.deletedAt && 'from' in locateSource(entry.source, chapter.body)
        return <article className="story-result-card" key={entry.id}>
          <header><h4>{entry.subject}</h4><RecordTag entry={entry} /></header>
          <p>{entry.detail}</p>
          <SourceQuote source={entry.source} label={chapter?.title || '查看原文'} onJump={() => { void jumpToStorySource(w, entry.source).then(jumped => { if (jumped) onClose() }) }} />
          <div className="story-result-actions">
            {!active && <small>需核对当前定稿</small>}
            <Button disabled={busy} onClick={() => void move(entry)}>{showRemoved ? '恢复记录' : '移除记录'}</Button>
          </div>
        </article>
      })}
    </section>
  </Modal>
}
