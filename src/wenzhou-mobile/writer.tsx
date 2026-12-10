import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, BookOpenText, Check, Download, History, List, MoreHorizontal, Save, Search, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { countWords } from '../wenzhou/types'
import { appendDraft, captureDraftVersion, changeCatalog, chapterLimit, clearRecovery, draftCatalog, getDraft, manuscriptBackup, recoverDraft,
  rememberDraft, saveDraft, saveWritingPosition, writingPosition, type Draft, type DraftCatalog, type DraftHeader, type DraftHit, type WritingPosition } from './drafts'
import { chapterVolume, displayDraftTitle, writingVolumes, type CatalogCommand } from './draft-catalog'
import type { DraftVersion } from './draft-versions'
import { WriterCatalog } from './writer-catalog'
import { TextAppearance } from './text-appearance'
import { textLayout, textStyle, writingDefaults, type TextLayout } from './text-layout'
import { WriterHistory, WriterSearch } from './writer-tools'
import { exportManuscript } from './export'
import { Sheet } from './reader'
import { MobileSyncPanel } from './sync-panel'
import type { MobileBook } from './storage'

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error'
const saveLabels: Record<SaveStatus, string> = { saved: '已保存到本机', dirty: '待保存', saving: '正在保存…', error: '保存失败' }
function placeVisible(input: HTMLTextAreaElement, offset: number) {
  const style = getComputedStyle(input)
  const shadow = document.createElement('div')
  Object.assign(shadow.style, {
    position: 'fixed', visibility: 'hidden', left: '-10000px', top: '0',
    width: input.clientWidth + 'px', boxSizing: 'border-box', padding: style.padding,
    font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  })
  const marker = document.createElement('span')
  marker.textContent = '·'
  shadow.append(input.value.slice(0, offset), marker)
  document.body.append(shadow)
  input.scrollTop = Math.max(0, marker.offsetTop - input.clientHeight * .3)
  shadow.remove()
}

function loadWritingLayout() {
  try { return textLayout(JSON.parse(localStorage.getItem('wz:writing-layout') ?? '{}'), writingDefaults) }
  catch { return { ...writingDefaults } }
}

const sameText = (left: Draft, right: Draft) => left.title === right.title && left.body === right.body

export function Writer({ book, onClose, notify }: { book: MobileBook; onClose: () => void; notify: (message: string) => void }) {
  const [draft, setDraft] = useState<Draft>()
  const [loaded, setLoaded] = useState(0)
  const [appearance, setAppearance] = useState(loadWritingLayout)
  const [catalog, setCatalog] = useState<DraftCatalog>(() => ({ volumes: writingVolumes(book), chapters: [], trash: [] }))
  const [panel, setPanel] = useState<'chapters' | 'export' | 'sync' | 'search' | 'history' | 'appearance' | 'tools'>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState<Draft>()
  const current = useRef<Draft | undefined>(undefined)
  const saved = useRef<Draft | undefined>(undefined)
  const editor = useRef<HTMLTextAreaElement>(null)
  const resume = useRef<WritingPosition | undefined>(undefined)
  const revealHit = useRef(false)
  const layoutPosition = useRef<number | undefined>(undefined)
  const composing = useRef(false)
  const mounted = useRef(true)
  const blocked = useRef(false)
  const queue = useRef<Promise<boolean> | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const positionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const snapshotPending = () => {
    if (current.current && saved.current && !sameText(current.current, saved.current)) rememberDraft(current.current)
  }

  function persistPosition() {
    const entry = current.current
    if (!entry) return
    const text = editor.current
    saveWritingPosition(book.id, {
      chapterId: entry.id, from: text?.selectionStart ?? 0, to: text?.selectionEnd ?? 0, scroll: text?.scrollTop ?? 0, opened: Date.now(),
    })
  }

  function flush(): Promise<boolean> {
    clearTimeout(timer.current)
    timer.current = undefined
    if (queue.current) return queue.current
    if (!current.current || !saved.current || sameText(current.current, saved.current)) return Promise.resolve(true)
    const drain = async () => {
      try {
        if (mounted.current) { setStatus('saving'); setError('') }
        while (current.current && saved.current && !sameText(current.current, saved.current)) {
          const entry = current.current
          rememberDraft(entry)
          const header = await saveDraft(entry)
          const committed = { ...header, body: entry.body }
          saved.current = committed
          current.current = { ...current.current, revision: header.revision }
          clearRecovery(committed)
          if (mounted.current) setCatalog(data => ({ ...data, chapters: data.chapters.map(item => item.id === header.id ? header : item) }))
        }
        if (mounted.current) setStatus('saved')
        return true
      } catch (failure) {
        snapshotPending()
        if (mounted.current) {
          setStatus('error')
          setError(failure instanceof Error ? failure.message : '本机无法保存当前章节。')
        }
        return false
      }
    }
    queue.current = drain().finally(() => { queue.current = undefined })
    return queue.current
  }

  function schedule() {
    if (timer.current !== undefined) return
    timer.current = setTimeout(() => {
      timer.current = undefined
      if (composing.current) return
      void flush()
    }, 350)
  }

  function load(entry: Draft, position?: WritingPosition, jump = false) {
    const recovery = recoverDraft(entry)
    const restored = recovery?.revision === entry.revision ? recovery : undefined
    revealHit.current = jump
    resume.current = position?.chapterId === entry.id ? position : undefined
    current.current = restored ?? entry
    saved.current = entry
    setDraft(current.current)
    setLoaded(value => value + 1)
    setConflict(recovery && !restored ? recovery : undefined)
    setStatus(restored ? 'dirty' : 'saved')
    setError('')
    setPanel(undefined)
    saveWritingPosition(book.id, resume.current ? { ...resume.current, opened: Date.now() }
      : { chapterId: entry.id, from: 0, to: 0, scroll: 0, opened: Date.now() })
    if (restored) schedule()
  }

  useEffect(() => {
    mounted.current = true
    const start = async () => {
      try {
        const catalog = await draftCatalog(book.id)
        const position = writingPosition(book.id)
        const target = catalog.chapters.find(item => item.id === position?.chapterId) ?? catalog.chapters[0]
        if (!target) throw new Error('这部作品暂时没有可打开的章节。')
        const entry = await getDraft(book.id, target.id)
        if (!mounted.current) return
        setCatalog(catalog)
        load(entry, position)
      } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : '无法打开作品。') }
    }
    void start()
    const checkpoint = () => {
      snapshotPending()
      persistPosition()
      void flush()
    }
    const hidden = () => { if (document.visibilityState === 'hidden') checkpoint() }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', checkpoint)
    return () => {
      mounted.current = false
      clearTimeout(timer.current)
      clearTimeout(positionTimer.current)
      snapshotPending()
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', checkpoint)
    }
  }, [book.id])

  useLayoutEffect(() => {
    const input = editor.current
    if (!input || !draft) return
    const position = resume.current
    const last = input.value.length
    input.setSelectionRange(Math.max(0, Math.min(last, position?.from ?? 0)), Math.max(0, Math.min(last, position?.to ?? 0)))
    if (revealHit.current && position) { placeVisible(input, position.from); persistPosition() }
    else input.scrollTop = Math.max(0, position?.scroll ?? 0)
  }, [loaded])

  useLayoutEffect(() => {
    const input = editor.current
    if (input && layoutPosition.current !== undefined) {
      input.scrollTop = layoutPosition.current * Math.max(0, input.scrollHeight - input.clientHeight)
      layoutPosition.current = undefined
    }
  }, [appearance])

  function updateWritingLayout(next: TextLayout) {
    const input = editor.current
    if (input) layoutPosition.current = input.scrollTop / Math.max(1, input.scrollHeight - input.clientHeight)
    setAppearance(next)
    try { localStorage.setItem('wz:writing-layout', JSON.stringify(next)) }
    catch { notify('排版已应用，本机暂时无法记住这个设置。') }
  }

  function edit(value: Partial<Pick<Draft, 'body' | 'title'>>) {
    if (!current.current || blocked.current || conflict) return
    const next = { ...current.current, ...value }
    if (sameText(current.current, next)) return
    current.current = next
    setDraft(next)
    setStatus('dirty')
    if (!composing.current) schedule()
  }

  async function act(run: () => Promise<void>, { save = true }: { save?: boolean } = {}) {
    if (blocked.current) return false
    blocked.current = true
    setBusy(true)
    composing.current = false
    try {
      if (save && !await flush()) return false
      persistPosition()
      await run()
      return true
    } catch (failure) {
      notify(failure instanceof Error ? failure.message : '本机操作失败。')
      return false
    } finally {
      blocked.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const close = () => { void act(async () => onClose()) }
  useEffect(() => {
    window.wenzhouBack = () => {
      if (panel) setPanel(undefined)
      else close()
      return true
    }
    return () => { delete window.wenzhouBack }
  })

  const selectChapter = (entry: DraftHeader) => {
    if (entry.id === current.current?.id) { setPanel(undefined); return }
    void act(async () => load(await getDraft(book.id, entry.id)))
  }
  const newChapter = (volumeId: string) => { void act(async () => {
    const entry = await appendDraft(book.id, '', '', volumeId)
    setCatalog(await draftCatalog(book.id))
    load(entry)
  }) }

  const editCatalog = (command: CatalogCommand) => act(async () => {
    const next = await changeCatalog(book.id, command)
    setCatalog(next)
    const old = current.current
    if (old) {
      const header = next.chapters.find(chapter => chapter.id === old.id)
      if (!header || header.revision !== old.revision) {
        const target = header ?? next.chapters[0]
        load(await getDraft(book.id, target.id), writingPosition(book.id))
        setPanel('chapters')
      } else {
        current.current = { ...old, ...header }
        if (saved.current) saved.current = { ...saved.current, ...header }
        setDraft(current.current)
      }
    }
  })

  const openHit = (hit: DraftHit) => { void act(async () => {
    const entry = await getDraft(book.id, hit.chapter.id)
    if (entry.deletedAt || entry.revision !== hit.chapter.revision) throw new Error('章节已变化，请重新搜索。')
    load(entry, { chapterId: entry.id, from: hit.from, to: hit.to, scroll: 0, opened: Date.now() }, true)
  }) }

  const applyVersion = (version: DraftVersion) => act(async () => {
    const old = current.current
    if (!old || old.id !== version.chapterId) throw new Error('当前章节已变化。')
    const header = await saveDraft({ ...old, title: version.title, body: version.body }, true)
    setCatalog(await draftCatalog(book.id))
    load({ ...header, body: version.body })
    notify('已还原所选版本。')
  })

  function keepRecovery() {
    const toKeep = conflict ?? current.current
    if (!toKeep) return
    void act(async () => {
      const entry = await appendDraft(book.id, '恢复稿 · ' + displayDraftTitle(toKeep), toKeep.body, chapterVolume(toKeep, catalog.volumes))
      clearRecovery(toKeep)
      setCatalog(await draftCatalog(book.id))
      load(entry)
      notify('恢复稿已另存为新章节。')
    }, { save: false })
  }

  const deferredBody = useDeferredValue(draft?.body ?? '')
  const count = countWords(deferredBody)
  return <main className="mobile-writer" aria-label="本地写作">
    <header className="writer-top">
      <button type="button" aria-label="返回书架" disabled={busy} onClick={close}><ArrowLeft size={23} /></button>
      <div><strong>{book.title}</strong><small>{draft ? catalog.volumes.find(volume => volume.id === chapterVolume(draft, catalog.volumes))?.title : '本地写作'}</small></div>
      <button type="button" aria-label="章节目录" disabled={!draft || busy} onClick={() => setPanel('chapters')}><List size={21} /><span>目录</span></button>
      <button type="button" aria-label="更多写作工具" disabled={!draft || busy || Boolean(conflict)} onClick={() => setPanel('tools')}><MoreHorizontal size={22} /></button>
    </header>
    {!draft ? <div className="writer-loading">{error ? <p role="alert">{error}</p> : <p role="status">正在打开章节…</p>}</div> : <>
      {(conflict || status === 'error') && <aside className="writer-warning">
        <TriangleAlert size={17} /><div><strong>{conflict ? '发现较早版本的未保存稿件' : '本次修改尚未存入章节'}</strong>
        <p>{conflict ? '先将恢复内容保存为独立章节，可以和现有正文核对。' : error}</p>
        <div>{!conflict && <button className="secondary" disabled={busy} onClick={() => void act(async () => {})}>重试保存</button>}
        <button className="secondary" disabled={busy} onClick={keepRecovery}>另存恢复章节</button></div></div>
      </aside>}
      <div className="writer-paper" style={textStyle(appearance)}>
        <input aria-label="章节标题" className="writer-chapter-title" value={draft.title} placeholder={displayDraftTitle(draft)} maxLength={160}
          readOnly={busy || Boolean(conflict)} onChange={event => edit({ title: event.target.value })} />
        <textarea key={draft.id} ref={editor} aria-label="章节正文" className="writer-body" value={draft.body}
          placeholder="从这里写下故事的第一段……" maxLength={chapterLimit} spellCheck={false} readOnly={busy || Boolean(conflict)}
          onChange={event => edit({ body: event.target.value })}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={event => { composing.current = false; edit({ body: event.currentTarget.value }); schedule() }}
          onSelect={() => { clearTimeout(positionTimer.current); positionTimer.current = setTimeout(persistPosition, 160) }}
          onScroll={() => { clearTimeout(positionTimer.current); positionTimer.current = setTimeout(persistPosition, 160) }}
          onBlur={() => { composing.current = false; persistPosition(); void flush() }} />
      </div>
      <footer className="writer-status">
        <span>{count.toLocaleString('zh-CN')} 字</span>
        <button type="button" className="writer-save" aria-label="保存章节" disabled={busy || Boolean(conflict)} onClick={() => void act(async () => {})}>
          {status === 'saved' ? <Check size={15} /> : <Save size={15} />}
          <span role="status" data-state={status}>{status === 'saved' ? '已保存' : saveLabels[status]}</span>
        </button>
        <div className="writer-footer-actions">
          <button type="button" aria-label="搜索正文" disabled={busy || Boolean(conflict)} onClick={() => void act(async () => setPanel('search'))}><Search size={18} /></button>
          <button type="button" aria-label="章节版本历史" disabled={busy || Boolean(conflict)} onClick={() => void act(async () => setPanel('history'))}><History size={19} /></button>
          <button type="button" aria-label="写作排版" disabled={busy} onClick={() => setPanel('appearance')}><SlidersHorizontal size={19} /></button>
        </div>
      </footer>
    </>}
    {panel === 'appearance' && <Sheet title="写作排版" onClose={() => setPanel(undefined)}>
      <TextAppearance kind="write" layout={appearance} onChange={updateWritingLayout} />
    </Sheet>}
    {panel === 'tools' && <Sheet title="写作工具" onClose={() => setPanel(undefined)}>
      <div className="sheet-list writer-tool-list">
        <button type="button" onClick={() => setPanel('sync')}><ArrowLeftRight size={18} /><span>稿件同步</span></button>
        <button type="button" onClick={() => setPanel('export')}><Download size={18} /><span>导出作品</span></button>
      </div>
    </Sheet>}
    {panel === 'chapters' && <WriterCatalog catalog={catalog} current={draft} disabled={busy || Boolean(conflict)}
      onClose={() => setPanel(undefined)} onOpen={selectChapter} onNew={newChapter} onChange={editCatalog} />}
    {panel === 'search' && <WriterSearch bookId={book.id} disabled={busy} onClose={() => setPanel(undefined)} onOpen={openHit} />}
    {panel === 'history' && draft && <WriterHistory draft={draft} disabled={busy} onClose={() => setPanel(undefined)}
      onCapture={() => act(async () => { if (current.current) await captureDraftVersion(book.id, current.current.id) })}
      onRestore={applyVersion} />}
    {panel === 'sync' && <MobileSyncPanel bookId={book.id} before={flush} onClose={() => setPanel(undefined)} onApplied={async (_, message) => {
      const previous = current.current
      persistPosition()
      setCatalog(await draftCatalog(book.id))
      if (previous) load(await getDraft(book.id, previous.id), writingPosition(book.id))
      setPanel(undefined)
      notify(message)
    }} />}
    {panel === 'export' && <Sheet title="导出作品" onClose={() => setPanel(undefined)}>
      <p className="writer-export-help">备份包含分卷、正文、回收站和版本历史。在电脑文舟书架选择「恢复备份」，也可在手机重新导入。</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void act(async () => {
        const data = await manuscriptBackup(book.id)
        exportManuscript(data.book, data.drafts, writingPosition(book.id), data.versions)
        setPanel(undefined)
      })}><BookOpenText size={18} />导出文舟备份</button>
    </Sheet>}
  </main>
}
