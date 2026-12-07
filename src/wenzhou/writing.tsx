import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { isolateHistory, redo, undo } from '@codemirror/commands'
import { openSearchPanel } from '@codemirror/search'
import { Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { ArrowDown, ArrowUp, CheckCircle2, ClipboardList, FileCheck2, History, LayoutGrid, MoreHorizontal, Save, Sparkles, Trash2, Users } from 'lucide-react'
import { AiPanel, preferredWritingConnection, writingJobInput, type AiIntent } from './ai-panel'
import type { AiJournalView, AiWritingRequest } from './ai-journal'
import { AiSuggestion, useAiSuggestion, type ApplyAiMode } from './ai-suggestion'
import { taskInstructions, writingFingerprint, type AiJobRecord, type WritingSelection } from './ai-writing-model'
import { useIllustrations } from './illustrations'
import { useInk } from './ink'
import { SidePanel } from './layout'
import { locateSource } from './knowledge-model'
import { isStoryTask, type StoryTask } from './story-analysis'
import { StoryRecordsDialog } from './story-result'
import { ReadingControls } from './reading-controls'
import { defaultShortcuts, editorKey } from './shortcuts-model'
import { useShortcutCommand } from './shortcuts'
import { themeVariables } from './themes'
import { chapterLabel, chapterRole, type Chapter } from './types'
import { Button, IconButton, Modal } from './ui'
import { desktop, explain, type Workspace } from './workspace'
import { useWritingAnnotations } from './writing-annotations'
import { useWritingResume } from './writing-resume'

type Assistant = { kind: 'compose'; key: string; intent: AiIntent } | { kind: 'review'; job: AiJobRecord }

function writingSelection(chapter: Chapter, view?: EditorView | null): WritingSelection {
  const range = view?.state.selection.main
  return { chapterId: chapter.id, from: range?.from ?? 0, to: range?.to ?? 0, body: view?.state.doc.toString() ?? chapter.body }
}

export function Writing({ w, chapter, dark, journal, journalOpen, onShowAssistant, onShowJournal, request, onHandled }: {
  w: Workspace
  chapter: Chapter
  dark: boolean
  journal: AiJournalView
  journalOpen: boolean
  onShowAssistant: () => void
  onShowJournal: () => void
  request: AiWritingRequest | null
  onHandled: () => void
}) {
  const [referenceTab, setReferenceTab] = useState('notes')
  const [menu, setMenu] = useState(false)
  const [storyRecords, setStoryRecords] = useState(false)
  const [assistant, setAssistant] = useState<Assistant | null>(null)
  const [proposal, setProposal] = useState('')
  const project = w.project!
  const prefs = w.boot!.preferences
  const writerTheme = prefs.writerTheme && prefs.writerTheme !== 'follow' ? prefs.writerTheme : null
  const editorDark = writerTheme ? ['night', 'graphite', 'plum'].includes(writerTheme) : dark
  const editor = useRef<EditorView | null>(null)
  const quickStarting = useRef(false)
  const resume = useWritingResume(w, chapter, editor)
  const pictures = useIllustrations(w, chapter, editor)
  const ink = useInk(w, chapter, resume.viewport, undefined, editor)
  const review = assistant?.kind === 'review' ? assistant.job : undefined
  const reviewVisible = !journalOpen && (w.focus || !prefs.rightPanelHidden)
  const preview = useAiSuggestion(reviewVisible ? review : undefined, chapter.body, proposal)
  const revealPanel = () => {
    onShowAssistant()
    if (!w.focus && prefs.rightPanelHidden) w.updatePreferences({ rightPanelHidden: false })
  }
  const openComposer = (intent: AiIntent) => {
    revealPanel()
    setAssistant({ kind: 'compose', key: crypto.randomUUID(), intent })
  }
  const openStoryTask = (task: StoryTask) => {
    const selection = writingSelection(chapter, editor.current)
    annotations.dismiss()
    openComposer({ task, selection: selection.from === selection.to ? { ...selection, from: 0, to: selection.body.length } : selection })
  }
  const closeAssistant = () => setAssistant(current => current === assistant ? null : current)

  const quickAi = async (task: '润色' | '校对' | '更多', view: EditorView) => {
    const selection = writingSelection(chapter, view)
    if (task === '更多') {
      openComposer({ task: '润色', selection })
      return
    }
    if (quickStarting.current) return
    if (journal.jobs.some(job => job.chapterId === chapter.id && job.status === 'running')) {
      w.notice('本章已有生成任务，可在顶栏「生成记录」中查看。')
      return
    }
    quickStarting.current = true
    try {
      const connection = preferredWritingConnection(await desktop.aiConnections())
      if (!connection) {
        if (view.dom.isConnected) openComposer({ task, selection })
        return
      }
      await journal.start(await writingJobInput(project, chapter, selection, {
        task, connectionId: connection.id, instruction: taskInstructions[task], context: '',
      }))
    } catch (failure) {
      w.notice(explain(failure))
    } finally {
      quickStarting.current = false
    }
  }
  const annotations = useWritingAnnotations(w, chapter, (task, view) => void quickAi(task, view))
  useEffect(() => { if (journalOpen) annotations.dismiss() }, [journalOpen])

  const toggleAssistant = () => {
    if (assistant && journalOpen) { revealPanel(); return }
    if (assistant && reviewVisible) { closeAssistant(); return }
    const selection = writingSelection(chapter, editor.current)
    annotations.dismiss()
    openComposer({ task: selection.from === selection.to ? '续写' : '润色', selection })
  }
  useShortcutCommand(['writeAi'], toggleAssistant)

  useEffect(() => {
    if (!request || request.job.chapterId !== chapter.id || request.job.bookId !== project.book.id) return
    const { job } = request
    let alive = true
    const open = async () => {
      if (request.kind === 'review') {
        revealPanel()
        annotations.dismiss()
        setProposal(job.result ?? '')
        setAssistant({ kind: 'review', job })
      } else if (request.kind === 'revision') {
        const selection = writingSelection(chapter, editor.current)
        const location = locateSource(request.source, selection.body)
        if (!('from' in location)) {
          w.notice('这段原文已变化，请核对审稿记录后重新选文。')
          onHandled()
          return
        }
        annotations.dismiss()
        openComposer({ task: '润色', selection: { ...selection, from: location.from, to: location.to }, instruction: request.instruction, connectionId: job.connectionId })
        editor.current?.dispatch({ selection: { anchor: location.from, head: location.to }, effects: EditorView.scrollIntoView(location.from, { y: 'center' }) })
      } else {
        const selection = writingSelection(chapter, editor.current)
        const exact = (await writingFingerprint(selection.body)) === job.source.fingerprint
        if (!alive) return
        if (job.task === '章节草稿') {
          selection.from = selection.to = selection.body.length
        } else if (exact) {
          selection.from = job.source.from
          selection.to = job.source.to
        } else if (isStoryTask(job.task)) {
          selection.from = 0
          selection.to = selection.body.length
          w.notice('此前正文已变动，请重新核对发送范围和引用。')
        } else if (job.source.text) {
          selection.from = selection.to
          w.notice('此前的选文已变动，请重新选择要处理的正文。')
        }
        annotations.dismiss()
        openComposer({ selection, task: job.task, instruction: job.instruction, connectionId: job.connectionId })
      }
      onHandled()
    }
    void open().catch(failure => {
      if (alive) { w.notice(explain(failure)); onHandled() }
    })
    return () => { alive = false }
  }, [request])

  useEffect(() => {
    const jump = w.searchJump
    const view = editor.current
    if (jump?.chapterId !== chapter.id || jump.from === undefined || !view) return
    const from = Math.min(jump.from, view.state.doc.length)
    const to = Math.min(jump.to ?? from, view.state.doc.length)
    view.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) })
    view.focus()
    w.setSearchJump(null)
  }, [w.searchJump, chapter.id])

  useEffect(() => {
    if (!review || !preview.inline || !editor.current) return
    editor.current.dispatch({ effects: EditorView.scrollIntoView(review.source.from, { y: 'center' }) })
  }, [review?.id, preview.inline])

  const applySuggestion = async (mode: ApplyAiMode) => {
    const view = editor.current
    if (!review || !view || review.chapterId !== chapter.id || review.bookId !== project.book.id) return false
    const basis = view.state.doc.toString()
    const matches = () => editor.current === view && view.dom.isConnected && view.state.doc.toString() === basis
    if (await writingFingerprint(basis) !== review.source.fingerprint || !matches()) {
      w.notice('正文已有变化，可在生成记录中复制建议。')
      return false
    }
    if (!await w.flush() || !matches()) return false
    await desktop.snapshot(project.book.id, chapter.id)
    if (!matches()) {
      w.notice('保存期间正文发生变化，可重新发起任务。')
      return false
    }
    const { from, to, text } = review.source
    if (basis.slice(from, to) !== text) return false
    const start = mode === 'append' ? to : from
    const before = basis.slice(0, start)
    const separator = mode === 'append' && before.trim() ? (before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') : ''
    const insertion = separator + proposal
    view.dispatch({
      changes: { from: start, to, insert: insertion },
      selection: { anchor: start + insertion.length },
      annotations: [isolateHistory.of('full')],
      userEvent: 'input.ai',
    })
    if (!await w.flush()) return false
    try {
      const applied = await desktop.aiJournal.markApplied(review.bookId, review.id)
      w.notice(applied.storageError || '建议已写入正文，采纳前的版本已保留。')
    } catch (failure) {
      w.notice('正文已保存，记录状态暂未更新。' + explain(failure))
    }
    requestAnimationFrame(() => { if (view.dom.isConnected) view.focus() })
    return true
  }

  const keys = prefs.shortcuts
  const editorBindings = useMemo(() => {
    const commands = {
      editorFind: openSearchPanel,
      editorReplace: (view: EditorView) => { openSearchPanel(view); view.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')?.focus(); return true },
      editorUndo: undo,
      editorRedo: redo,
      editorIndent: (view: EditorView) => { view.dispatch(view.state.replaceSelection(prefs.indent ? '　　' : '\t')); return true },
    }
    const commandIds = Object.keys(commands) as (keyof typeof commands)[]
    return Prec.highest(keymap.of([
      ...commandIds.flatMap(id => keys[id] ? [{ key: editorKey(keys[id]), run: commands[id] }] : []),
      ...commandIds.filter(id => id !== 'editorIndent' && keys[id] !== defaultShortcuts[id]).map(id => ({
        key: editorKey(defaultShortcuts[id]), run: () => true, preventDefault: true,
      })),
    ]))
  }, [keys, prefs.indent])
  const extensions = useMemo(() => [
    pictures.extension, ...annotations.extension, preview.extension, EditorView.editable.of(!ink.active), markdown(), EditorView.lineWrapping,
    editorBindings, EditorView.theme({
      '&': { backgroundColor: 'var(--paper)', color: 'var(--ink)' },
      '.cm-content': { fontFamily: 'var(--prose-font)', fontSize: 'var(--prose-size)', lineHeight: 'var(--prose-line)', caretColor: 'var(--accent)' },
      '.cm-line': { padding: `0 0 ${prefs.paragraphGap}px`, ...(prefs.indent ? { textIndent: '2em' } : {}) },
      '&.cm-focused': { outline: 'none' },
      '.cm-scroller': { overflow: 'visible', fontFamily: 'inherit' },
      '.cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
      '.cm-cursor': { borderLeftColor: 'var(--accent)' },
      '.cm-panels, .cm-tooltip': { backgroundColor: 'var(--panel)', color: 'var(--ink)', borderColor: 'var(--line)' },
      '.cm-button, .cm-textfield': { backgroundColor: 'var(--input)', backgroundImage: 'none', color: 'var(--ink)', border: '1px solid var(--line)' },
      '.cm-searchMatch': { backgroundColor: 'var(--selection)', outline: '1px solid var(--accent)' },
    }, { dark: editorDark }),
  ], [prefs.indent, prefs.paragraphGap, editorDark, annotations.extension, editorBindings, pictures.extension, ink.active, preview.extension])

  const assistantContent = assistant?.kind === 'compose'
    ? <AiPanel key={assistant.key} w={w} chapter={chapter} journal={journal} intent={assistant.intent} onUseSelection={() => writingSelection(chapter, editor.current)} onClose={closeAssistant} inDialog={w.focus} onStoryStarted={() => {
      if (w.focus) w.notice('已开始生成。退出专注后可在顶栏查看结果。')
      else onShowJournal()
    }} />
    : review && <AiSuggestion key={review.id} job={review} body={chapter.body} proposal={proposal} preview={preview} onProposal={setProposal} onApply={applySuggestion} onClose={closeAssistant} inDialog={w.focus} />

  return <>
    {storyRecords && <StoryRecordsDialog w={w} onClose={() => setStoryRecords(false)} />}
    {annotations.tools}
    {pictures.dialog}
    {ink.layer}
    <main className="wz-writing" style={(writerTheme ? themeVariables(writerTheme) : {}) as CSSProperties}>
      <div className="writing-toolbar">
        <span>{project.book.volumes.find(volume => volume.id === chapter.volumeId)?.title} / {chapterLabel(project, chapter)} <b className="badge">{chapter.status === 'final' ? '定稿' : '草稿'}</b></span>
        <div>
          <Button shortcut="writeAi" className={assistant && reviewVisible ? 'ai-toggle active' : 'ai-toggle'} onClick={toggleAssistant}><Sparkles size={15} />写作助手</Button>
          <Button onClick={() => openStoryTask('章节审稿')}><FileCheck2 size={15} />章节审稿</Button>
          {pictures.button}
          {ink.button}
          <ReadingControls w={w} mode="write" />
          <Button shortcut="save" onClick={() => void w.flush().then(saved => { if (saved) w.notice('正文已保存。') })}><Save size={15} />保存</Button>
          <IconButton label="章节操作" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={19} /></IconButton>
        </div>
        {menu && <div className="chapter-menu">
          <button onClick={() => {
            setMenu(false)
            void (async () => {
              if (await w.flush()) {
                await desktop.snapshot(project.book.id, chapter.id)
                w.notice('已创建当前章节的手动快照。')
              }
            })().catch(error => w.notice(explain(error)))
          }}><History size={16} />创建快照</button>
          <button onClick={() => {
            setMenu(false)
            w.editChapter(chapter.id, { status: chapter.status === 'draft' ? 'final' : 'draft' })
            if (chapter.status === 'draft') w.notice('已标记为定稿。可在章节操作中整理摘要、人物变化和伏笔。')
          }}><CheckCircle2 size={16} />{chapter.status === 'draft' ? '标记为定稿' : '转回草稿'}</button>
          {chapter.status === 'final' && <button onClick={() => { setMenu(false); openStoryTask('定稿整理') }}><FileCheck2 size={16} />整理定稿</button>}
          <button onClick={() => { setMenu(false); setStoryRecords(true) }}><ClipboardList size={16} />人物与伏笔</button>
          <button onClick={() => { setMenu(false); void w.mutate({ kind: 'move-chapter', chapterId: chapter.id, direction: -1 }) }}><ArrowUp size={16} />上移一章</button>
          <button onClick={() => { setMenu(false); void w.mutate({ kind: 'move-chapter', chapterId: chapter.id, direction: 1 }) }}><ArrowDown size={16} />下移一章</button>
          {(['body', 'frontmatter', 'backmatter'] as const).map(role => <button key={role} onClick={() => {
            setMenu(false)
            void w.mutate({ kind: 'chapter-role', chapterId: chapter.id, role })
          }}>设为{role === 'body' ? '正文章节' : role === 'frontmatter' ? '前言 / 扉页' : '后记 / 附录'}</button>)}
          <button className="danger-text" onClick={() => {
            setMenu(false)
            void (async () => {
              if (await desktop.confirm('将本章移入回收站？正文和历史版本会保留。')) await w.mutate({ kind: 'trash-chapter', chapterId: chapter.id })
            })().catch(error => w.notice(explain(error)))
          }}><Trash2 size={16} />移入回收站</button>
        </div>}
      </div>
      <div ref={resume.viewport} onScroll={() => { resume.changed(); annotations.onScroll() }} className="manuscript-scroll">
        <article className="manuscript">
          <div className="chapter-title-line">
            <span>{chapterRole(project, chapter) === 'body' ? '正文' : chapterRole(project, chapter) === 'frontmatter' ? '卷首' : '附属内容'}</span>
            <input aria-label="章节标题" value={chapter.title} onChange={event => w.editChapter(chapter.id, { title: event.target.value })} />
          </div>
          <CodeMirror
            indentWithTab={false} onCreateEditor={resume.create}
            onUpdate={update => {
              if (update.selectionSet || update.docChanged) {
                annotations.capture(update.view)
                resume.changed()
              }
            }}
            key={chapter.id} theme="none" value={chapter.body} extensions={extensions}
            basicSetup={{ lineNumbers: false, highlightActiveLine: false, highlightActiveLineGutter: false, foldGutter: false, autocompletion: false, bracketMatching: false, closeBrackets: false, searchKeymap: false, historyKeymap: false }}
            onChange={value => w.editChapter(chapter.id, { body: value })}
            placeholder="从这里写下故事的第一段……" aria-label="章节正文"
          />
        </article>
      </div>
    </main>
    {w.focus && assistantContent && <Modal title={review ? 'AI 建议' : '写作助手'} onClose={closeAssistant}>{assistantContent}</Modal>}
    <SidePanel reveal={Boolean(assistant)} w={w} side="right" label={assistant ? '写作助手' : '本章资料'}>
      {assistant ? (!w.focus && assistantContent) : <aside className="wz-reference">
        <h2>本章资料</h2>
        <nav className="subtabs">
          {[['notes', '备忘'], ['outline', '大纲'], ['people', '人物']].map(([key, label]) => <button key={key} className={referenceTab === key ? 'active' : ''} onClick={() => setReferenceTab(key)}>{label}</button>)}
        </nav>
        {referenceTab === 'notes' && <>
          <h3>本章备忘</h3>
          <textarea aria-label="本章备忘" className="chapter-notes" placeholder="记下这一章想做到的事，或暂时没想好的细节……" value={chapter.notes} onChange={event => w.editChapter(chapter.id, { notes: event.target.value })} />
          <p className="muted">备忘与正文一同自动保存。</p>
        </>}
        {referenceTab === 'outline' && <>
          {project.book.scenes.filter(scene => !scene.deletedAt && scene.chapterId === chapter.id).map(scene => <div className="reference-card" key={scene.id}><h3>{scene.title}</h3><p>{scene.summary}</p>{scene.conflict && <small>{scene.conflict}</small>}</div>)}
          <Button onClick={() => void w.go('outline')}><LayoutGrid size={16} />整理本章场景</Button>
        </>}
        {referenceTab === 'people' && <>
          {project.book.people.some(person => !person.deletedAt)
            ? project.book.people.filter(person => !person.deletedAt).map(person => <div className="reference-card" key={person.id}><h3>{person.name}<small>{person.role}</small></h3><p>{person.identity}</p><small>{person.goal}</small></div>)
            : <p className="muted">还没有人物档案，可以写着再补。</p>}
          <Button onClick={() => void w.go('people')}><Users size={16} />查看人物档案</Button>
        </>}
      </aside>}
    </SidePanel>
  </>
}
