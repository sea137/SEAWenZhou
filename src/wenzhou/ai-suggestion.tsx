import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Check, Copy, Plus, X } from 'lucide-react'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view'
import DiffMatchPatch from 'diff-match-patch'
import { writingFingerprint, type AiJobRecord } from './ai-writing-model'
import { HistoryCompare } from './history-compare'
import { Button, Field, IconButton, Modal } from './ui'
import { explain } from './workspace'

type Diff = [number, string]
export type ApplyAiMode = 'replace' | 'append'

class InsertPreview extends WidgetType {
  constructor(readonly value: string) { super() }

  eq(other: InsertPreview) { return other.value === this.value }

  toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement('span')
    element.className = 'cm-ai-insert'
    element.textContent = this.value
    return element
  }
}

export function useAiSuggestion(job: AiJobRecord | undefined, body: string, proposal: string) {
  const [verification, setVerification] = useState<{ id: string; body: string; valid: boolean }>()
  useEffect(() => {
    if (!job) return
    let alive = true
    void writingFingerprint(body).then(hash => {
      if (alive) setVerification({
        id: job.id, body,
        valid: hash === job.source.fingerprint && body.slice(job.source.from, job.source.to) === job.source.text,
      })
    }).catch(() => {
      if (alive) setVerification({ id: job.id, body, valid: false })
    })
    return () => { alive = false }
  }, [job?.id])

  const verified = Boolean(job && verification?.id === job.id)
  const matches = verified && verification?.body === body && verification.valid
  const diffs = useMemo<Diff[] | null>(() => {
    if (!job || job.source.text.length + proposal.length > 50_000) return null
    const engine = new DiffMatchPatch()
    engine.Diff_Timeout = 0.12
    const result = engine.diff_main(job.source.text, proposal)
    engine.diff_cleanupSemantic(result)
    return result
  }, [job?.id, proposal])

  const inline = Boolean(job && matches && diffs && diffs.some(([change]) => change)
    && job.task !== '章节草稿' && job.task !== '构思' && job.task !== '续写'
    && job.source.text && job.source.text.length + proposal.length <= 1800 && proposal.split('\n').length <= 8)
  const extension = useMemo(() => {
    if (!inline || !job || !diffs) return []
    return ViewPlugin.define(view => {
      let decorations: DecorationSet = Decoration.none
      if (job.source.to <= view.state.doc.length && view.state.sliceDoc(job.source.from, job.source.to) === job.source.text) {
        let position = job.source.from
        const ranges = []
        for (const [change, value] of diffs) {
          if (change === 1 && value) ranges.push(Decoration.widget({ widget: new InsertPreview(value), side: -1 }).range(position))
          if (change === -1 && value) ranges.push(Decoration.mark({ class: 'cm-ai-remove' }).range(position, position + value.length))
          if (change !== 1) position += value.length
        }
        decorations = Decoration.set(ranges, true)
      }
      return {
        decorations,
        update(update) { if (update.docChanged) this.decorations = Decoration.none },
      }
    }, { decorations: plugin => plugin.decorations })
  }, [inline, job?.id, diffs])

  return { verified, matches: Boolean(matches), diffs, inline, extension }
}

export function AiSuggestion({ job, body, proposal, preview, onProposal, onApply, onClose, inDialog }: {
  job: AiJobRecord
  body: string
  proposal: string
  preview: ReturnType<typeof useAiSuggestion>
  onProposal: (text: string) => void
  onApply: (mode: ApplyAiMode) => Promise<boolean>
  onClose: () => void
  inDialog?: boolean
}) {
  const [wide, setWide] = useState(false)
  const [applying, setApplying] = useState(false)
  const [message, setMessage] = useState('')
  const applyingRef = useRef(false)
  const atEnd = job.task === '章节草稿'
  const append = atEnd || job.task === '续写'
  const unchanged = Boolean(job.source.text && proposal === job.source.text) && !append
  const canApply = preview.matches && !!proposal.trim() && !unchanged && !applying && job.status === 'ready'
  const label = atEnd ? (body.trim() ? '采纳到章末' : '采纳草稿') : append ? '在选区后续写' : job.source.text ? '替换选文' : '插入建议'
  const apply = async (mode: ApplyAiMode) => {
    if (!canApply || applyingRef.current) return
    applyingRef.current = true
    setApplying(true)
    setMessage('')
    try {
      if (await onApply(mode)) onClose()
    } catch (failure) {
      setMessage(explain(failure))
    } finally {
      applyingRef.current = false
      setApplying(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(proposal)
      setMessage('建议已复制。')
    } catch {
      setMessage('复制失败，可展开「编辑建议」手动复制。')
    }
  }

  const original = atEnd ? body || '本章正文为空。' : (job.source.text || '请求从光标位置发起。')
  const left = preview.diffs && job.source.text
    ? preview.diffs.filter(([kind]) => kind !== 1).map(([kind, text], index) => <span key={index} className={kind === -1 ? 'removed' : undefined}>{text}</span>)
    : original
  const right = preview.diffs && job.source.text
    ? preview.diffs.filter(([kind]) => kind !== -1).map(([kind, text], index) => <span key={index} className={kind === 1 ? 'added' : undefined}>{text}</span>)
    : proposal
  const footer = <>
    <Button primary disabled={!canApply} onClick={() => void apply(append ? 'append' : 'replace')}><Check size={15} />{applying ? '正在保存…' : label}</Button>
    {!append && job.source.text && <Button disabled={!canApply} onClick={() => void apply('append')}><Plus size={14} />另插一段</Button>}
  </>

  const removed = preview.diffs?.filter(([kind]) => kind === -1).length || 0
  const added = preview.diffs?.filter(([kind]) => kind === 1).length || 0

  return (
    <section className={'ai-suggestion' + (inDialog ? ' ai-composer-dialog' : '')} aria-label="AI 建议">
      {!inDialog && <header className="ai-side-heading">
        <div><strong>{job.task === '章节草稿' ? '章节草稿' : job.task + '建议'}</strong><small>{job.chapterTitle} · {job.model}</small></div>
        <IconButton label="关闭 AI 建议" onClick={onClose} disabled={applying}><X size={17} /></IconButton>
      </header>}
      <div className="ai-review-head">
        <div className="ai-review-summary">
          <span className="ai-job-label status-ready">待采纳</span>
          {preview.inline && <span className="ai-inline-legend" aria-label="正文改动">
            {removed > 0 && <span className="cm-ai-remove">删去 {removed} 处</span>}
            {added > 0 && <span className="cm-ai-insert">新增 {added} 处</span>}
          </span>}
        </div>
        {job.truncated && <p className="ai-composer-message">模型已到达输出上限，请核对结尾。</p>}
        {job.storageError && <p className="ai-composer-message" role="alert">{job.storageError}</p>}
        {!preview.verified && <p className="ai-composer-message" role="status">正在核对正文…</p>}
        {preview.verified && !preview.matches && <p className="ai-composer-message" role="alert">正文自生成后已有改动。可以对照或复制建议。</p>}
        {unchanged && <p className="ai-composer-message">建议与选文相同。</p>}
        <div className="ai-review-actions">{footer}</div>
        <div className="ai-suggestion-tools">
          <Button onClick={() => setWide(true)}><ArrowLeftRight size={15} />宽屏对照</Button>
          <Button onClick={() => void copy()}><Copy size={14} />复制建议</Button>
        </div>
      </div>
      <div className="ai-composer-content">
        {!preview.inline && <div className="ai-suggestion-excerpt" aria-label="建议预览"><pre>{proposal}</pre></div>}
        <details className="ai-review-edit">
          <summary>编辑建议</summary>
          <Field label="建议稿"><textarea rows={7} value={proposal} maxLength={1_000_000} onChange={event => onProposal(event.target.value)} /></Field>
        </details>
        {message && <p className="ai-composer-message" role="status">{message}</p>}
      </div>
      {wide && <Modal wide title="AI 修改对照" onClose={() => setWide(false)}>
        <div className="ai-wide-compare">
          <HistoryCompare leftTitle={atEnd ? '当前正文' : '发起时的选文'} rightTitle="建议稿" left={left} right={right} />
          <div className="ai-wide-actions">{footer}</div>
          {!preview.matches && <p className="ai-composer-message">正文有改动，可复制这份建议。</p>}
          {message && <p className="ai-composer-message" role="status">{message}</p>}
        </div>
      </Modal>}
    </section>
  )
}
