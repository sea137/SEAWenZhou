import { useEffect, useState, type ReactNode } from 'react'
import { BookOpen, ChevronDown, Cpu, Eye, PenLine, Settings, Sparkles, TextCursorInput, X } from 'lucide-react'
import { Button, Field, IconButton } from './ui'
import { chapterOutlineContext, taskInstructions, writingFingerprint, writingTasks, type AiJobStart, type WritingSelection, type WritingTask } from './ai-writing-model'
import { formatStoryContext, isStoryTask, type StoryExcerpt } from './story-analysis'
import { formatStoryMaterials, type StoryMaterial } from './story-references'
import { StoryContext } from './story-context'
import type { AiJournalView } from './ai-journal'
import { chapterLabel, countWords, type AiConnection, type Chapter, type Project } from './types'
import { desktop, explain, type Workspace } from './workspace'

export interface AiIntent {
  selection: WritingSelection
  task: WritingTask
  instruction?: string
  connectionId?: string
}

export function preferredWritingConnection(connections: AiConnection[], preferred?: string) {
  const id = preferred || localStorage.getItem('wenzhou-ai-connection')
  return connections.find(connection => connection.id === id && connection.model)
    ?? connections.find(connection => connection.model)
}

export async function writingJobInput(
  project: Project,
  chapter: Chapter,
  selection: WritingSelection,
  options: Pick<AiJobStart, 'task' | 'connectionId' | 'context' | 'instruction' | 'references'>,
): Promise<AiJobStart> {
  const { from, to, body } = selection
  return {
    ...options,
    bookId: project.book.id,
    chapterId: chapter.id,
    chapterTitle: chapterLabel(project, chapter),
    source: { from, to, text: body.slice(from, to), fingerprint: await writingFingerprint(body) },
  }
}

const presets = [
  ['压缩赘句', '润色', '删减重复、空泛和可省略的表达。保留事件、人物关系、叙述视角和原有语气。'],
  ['只改病句', '校对', '只修正有语法错误或歧义的句子。保留其他句子、节奏、用词和标点。'],
  ['对白更口语化', '润色', '让对白符合人物身份和说话习惯，删去生硬的书面表达。保留叙述、人物立场和情节。'],
] as const

interface AiPanelProps {
  w: Workspace
  chapter: Chapter
  intent: AiIntent
  journal: AiJournalView
  onClose: () => void
  inDialog?: boolean
  onStoryStarted?: () => void
  onUseSelection?: () => WritingSelection
}

export function AiPanel({ w, chapter, intent, journal, onClose, inDialog, onUseSelection, onStoryStarted }: AiPanelProps) {
  const project = w.project!
  const [connections, setConnections] = useState<AiConnection[]>([])
  const [connectionId, setConnectionId] = useState('')
  const [loading, setLoading] = useState(true)
  const [task, setTask] = useState(intent.task)
  const [instruction, setInstruction] = useState(intent.instruction ?? taskInstructions[intent.task])
  const [extra, setExtra] = useState({ neighbors: intent.task === '续写', people: false, world: false, outline: false })
  const [material, setMaterial] = useState<StoryMaterial[]>([])
  const [excerpts, setExcerpts] = useState<StoryExcerpt[]>([])
  const [showRecommendations, setShowRecommendations] = useState(false)
  const [preset, setPreset] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [selection, setSelection] = useState(intent.selection)
  const draft = task === '章节草稿'
  const story = isStoryTask(task)
  const review = task === '章节审稿'
  const whole = selection.from === 0 && selection.to === selection.body.length
  const selected = selection.body.slice(selection.from, selection.to)
  const needsText = task !== '续写' && task !== '构思' && !draft
  const current = connections.find(connection => connection.id === connectionId)
  const clause = chapterOutlineContext(project, chapter)
  const fullContext: string[] = []
  if ((draft || extra.outline) && clause) fullContext.push('本章大纲\n' + clause)
  if (extra.neighbors) {
    const before = selection.body.slice(Math.max(0, selection.from - 1500), selection.from)
    const after = selection.body.slice(selection.to, selection.to + 1500)
    if (before || after) fullContext.push('选区前后文\n' + [before, after].filter(Boolean).join('\n\n'))
  }
  if (extra.people) {
    const people = project.book.people.filter(person => !person.deletedAt)
      .map(person => [person.name, person.role, person.identity, person.goal, person.confirmed].filter(Boolean).join(' · ')).join('\n')
    if (people) fullContext.push('人物档案\n' + people.slice(0, 12_000))
  }
  if (extra.world && project.book.world.trim()) fullContext.push('世界设定\n' + project.book.world.slice(0, 12_000))
  fullContext.push(...formatStoryMaterials(material))
  if (!review) fullContext.push(...excerpts.map(entry => '早期原文 · ' + entry.title + '\n' + entry.text))
  const context = fullContext.join('\n\n')
  const wireContext = review ? formatStoryContext(context, excerpts) : context
  const running = journal.jobs.some(job => job.chapterId === chapter.id && job.status === 'running')

  useEffect(() => {
    let alive = true
    desktop.aiConnections().then(items => {
      if (!alive) return
      setConnections(items)
      setConnectionId(preferredWritingConnection(items, intent.connectionId)?.id ?? '')
    }).catch(failure => {
      if (alive) setError(explain(failure))
    }).finally(() => {
      if (alive) setLoading(false)
    })
    return () => { alive = false }
  }, [intent.connectionId])

  const configure = async () => {
    if (await w.guard()) {
      w.setSettingsSection('ai')
      w.setPage('settings')
      w.setFocus(false)
      onClose()
    }
  }

  const generate = async () => {
    if (sending || !current?.model || running) return
    setSending(true)
    setError('')
    try {
      if (story && !await w.flush()) throw new Error('请先保存当前正文。')
      const input = await writingJobInput(project, chapter, selection, {
        task, connectionId: current.id, instruction, context, references: review ? excerpts : undefined,
      })
      await journal.start(input)
      onClose()
      if (story) onStoryStarted?.()
    } catch (failure) {
      setError(explain(failure))
    } finally {
      setSending(false)
    }
  }

  const sentContent = ['任务 · ' + task, instruction && ('作者要求\n' + instruction), selected && ('当前选文\n' + selected), wireContext].filter(Boolean).join('\n\n')
  const sendCount = selected.length + wireContext.length
  const attached = fullContext.length + (review ? excerpts.length : 0)
  const outlineContent = clause.includes('\n\n') ? clause.slice(clause.indexOf('\n\n') + 2) : clause
  const materialControls = [
    ['neighbors', '选区前后文'], ['outline', '本章大纲'], ['people', '人物档案'], ['world', '世界设定'],
  ] as const

  return (
    <section className={'ai-composer' + (inDialog ? ' ai-composer-dialog' : '') + (draft ? ' ai-draft-composer' : '')} aria-label={story ? task : draft ? '草稿生成设置' : '写作助手'}>
      {!inDialog && <header className="ai-side-heading">
        <div><strong>{story ? task : draft ? '写本章草稿' : '写作任务'}</strong><small>{chapterLabel(project, chapter)}</small></div>
        <IconButton label="关闭写作助手" onClick={onClose}><X size={17} /></IconButton>
      </header>}
      <div className="ai-composer-content">
        <div className={'ai-compose-flow' + (draft ? ' with-outline' : '')}>
          {draft && <section className="ai-outline-source" aria-label="本章大纲预览">
            <header><BookOpen size={16} aria-hidden="true" /><h3>本章大纲</h3></header>
            <strong>{chapterLabel(project, chapter)}</strong>
            <pre>{outlineContent || '先添加一个场景或填写本章备忘。'}</pre>
            <p>{selection.body.trim() ? '采纳位置 · 章末' : '采纳位置 · 本章正文'}</p>
          </section>}
          <div className="ai-compose-settings">
            {!draft && <>
              {!story && <div className="ai-intent-buttons" role="group" aria-label="写作任务">
                {writingTasks.map(value => <button
                  type="button" key={value} aria-pressed={value === task} disabled={sending}
                  onClick={() => { setPreset(''); setTask(value); setInstruction(taskInstructions[value]); setExtra(previous => ({ ...previous, neighbors: value === '续写' })) }}
                >{value}</button>)}
              </div>}
              <section className="ai-composer-scope" aria-label="处理范围">
                <div className="ai-composer-scope-head">
                  <strong><TextCursorInput size={14} aria-hidden="true" />{selected ? `${story && whole ? '整章' : '选文'} · ${countWords(selected).toLocaleString()} 字` : '光标处'}</strong>
                  {onUseSelection && !inDialog && <button type="button" disabled={sending} onClick={() => {
                    const latest = onUseSelection()
                    setSelection(story && latest.from === latest.to ? { ...latest, from: 0, to: latest.body.length } : latest)
                  }}>更新选区</button>}
                </div>
                {selected ? <blockquote>{selected.slice(0, 240)}{selected.length > 240 && '…'}</blockquote>
                  : needsText && <p>{inDialog ? '关闭助手后，在正文中选择要处理的文字。' : '选择要处理的正文后，点击「更新选区」。'}</p>}
              </section>
              {!story && selected.trim() && <div className="story-presets" role="group" aria-label="选文快捷预设">
                {presets.map(([label, value, rule]) => <button key={label} type="button" aria-pressed={preset === label} disabled={sending}
                  onClick={() => { setTask(value); setInstruction(rule); setPreset(label); setExtra(previous => ({ ...previous, neighbors: false })) }}>{label}</button>)}
              </div>}
              {review && <p className="ai-composer-message">引用较早章节的原文可用于核对前后矛盾。缺少可定位出处的问题会标为「待核实」。</p>}
              {task === '定稿整理' && <p className="ai-composer-message">生成摘要、人物变化和伏笔候选。你可以在生成记录中逐条勾选保存。</p>}
            </>}
            {!loading && !current && <div className="ai-composer-alert">
              <p>配置文本模型后即可开始生成。</p>
              <Button onClick={() => void configure()}><Settings size={15} />配置 AI 连接</Button>
            </div>}
            <div className="ai-compose-options">
              <ComposeOption icon={<PenLine size={15} />} title="作者要求" value={instruction === taskInstructions[task] ? '默认' : '已调整'}>
                <Field label="作者要求"><textarea rows={3} value={instruction} maxLength={4000} disabled={sending} onChange={event => { setPreset(''); setInstruction(event.target.value) }} /></Field>
                {instruction !== taskInstructions[task] && <Button disabled={sending} onClick={() => { setPreset(''); setInstruction(taskInstructions[task]) }}>恢复默认要求</Button>}
              </ComposeOption>
              {!story && <ComposeOption icon={<BookOpen size={15} />} title="引用资料" value={attached ? `${attached} 项` : '未附加'}>
                {draft && <p className="ai-composer-message">本章大纲随本次草稿任务发送。</p>}
                {materialControls.filter(([key]) => !draft || key !== 'outline').map(([key, label]) => (
                  <label className="ai-material-choice" key={key}>
                    <input type="checkbox" checked={extra[key]} disabled={sending} onChange={event => setExtra(previous => ({ ...previous, [key]: event.target.checked }))} />
                    {label}
                  </label>
                ))}
              </ComposeOption>}
              <details className="ai-composer-options" onToggle={event => { if (event.currentTarget.open) setShowRecommendations(true) }}>
                <summary><span><BookOpen size={15} />本章参考推荐</span><small>{material.length + excerpts.length ? '已选 ' + (material.length + excerpts.length) + ' 项' : '按需选择'}</small><ChevronDown size={14} aria-hidden="true" /></summary>
                <div className="ai-compose-disclosure">{showRecommendations && <StoryContext project={project} chapter={chapter} focus={selected || clause || selection.body.slice(0, 20000)} review={review} disabled={sending} material={material} excerpts={excerpts} setMaterial={setMaterial} setExcerpts={setExcerpts} />}</div>
              </details>
              <ComposeOption icon={<Cpu size={15} />} title="模型" value={current?.model || (loading ? '读取中' : '未配置')}>
                {connections.length > 0 && <Field label="辅助模型">
                  <select value={connectionId} disabled={sending} onChange={event => {
                    setConnectionId(event.target.value)
                    localStorage.setItem('wenzhou-ai-connection', event.target.value)
                  }}>
                    {!current && <option value="">选择可用连接</option>}
                    {connections.map(connection => <option key={connection.id} value={connection.id} disabled={!connection.model}>{connection.name} · {connection.model || '未选模型'}</option>)}
                  </select>
                </Field>}
                <Button onClick={() => void configure()}><Settings size={14} />AI 连接设置</Button>
              </ComposeOption>
              <ComposeOption icon={<Eye size={15} />} title="预览发送内容" value={sendCount ? `素材 ${sendCount.toLocaleString()} 字符` : '仅任务要求'}>
                <pre>{sentContent}</pre>
              </ComposeOption>
            </div>
            {running && <p className="ai-composer-message">本章已有任务，可在顶栏查看进度。</p>}
            {selected.length > 20_000 && <p className="ai-composer-message" role="alert">一次最多处理 20,000 个字符，请缩小选区。</p>}
            {wireContext.length > 40_000 && <p className="ai-composer-message" role="alert">附带资料超过 40,000 个字符，请减少引用。</p>}
            {error && <p className="ai-composer-message" role="alert">{error}</p>}
          </div>
        </div>
      </div>
      <footer className="ai-composer-footer">
        {current && <small title={new URL(current.baseUrl).host}>发送给 {new URL(current.baseUrl).host}</small>}
        <Button primary disabled={loading || sending || !current?.model || running || (needsText && !selected.trim()) || selected.length > 20_000 || (draft && !clause) || (task === '定稿整理' && chapter.status !== 'final') || wireContext.length > 40_000} onClick={() => void generate()}>
          <Sparkles size={15} />{sending ? '正在发起…' : draft ? '生成本章草稿' : review ? '开始审稿' : task === '定稿整理' ? '整理定稿' : '生成' + task + '建议'}
        </Button>
      </footer>
    </section>
  )
}

function ComposeOption({ icon, title, value, children }: { icon: ReactNode; title: string; value: string; children: ReactNode }) {
  return <details className="ai-composer-options">
    <summary><span>{icon}{title}</span><small title={value}>{value}</small><ChevronDown size={14} aria-hidden="true" /></summary>
    <div className="ai-compose-disclosure">{children}</div>
  </details>
}
