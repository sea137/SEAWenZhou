import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Download, List, Maximize, Minimize, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { ComicView } from './comic-view'
import { exportNovel } from './export'
import { ReadingAppearance } from './text-appearance'
import type { Preferences } from './text-layout'
import { AddBookmark, NovelView } from './novel-view'
import { PagedView } from './paged-view'
import { readState, saveState, type BookContent, type BookState, type MobileBook, type MobileMark, type Place } from './storage'

type Panel = 'contents' | 'marks' | 'settings' | 'note'

export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return <dialog ref={dialog} className="mobile-sheet" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <section>
      <header><h2>{title}</h2><button aria-label="关闭面板" onClick={onClose}><X size={22} /></button></header>
      {children}
    </section>
  </dialog>
}

export function Reader({ book, data, prefs, setPrefs, close, notify }: {
  book: MobileBook
  data: BookContent
  prefs: Preferences
  setPrefs: (value: Preferences) => void
  close: () => void
  notify: (value: string) => void
}) {
  const persisted = useRef<BookState | null>(null)
  if (!persisted.current) persisted.current = readState(book.id)
  const latest = persisted as React.MutableRefObject<BookState>
  const [position, setPosition] = useState<Place>(() => {
    const place = latest.current.place
    return { ...place, index: Math.min(book.count - 1, place.index) }
  })
  const [visibleIndex, setVisibleIndex] = useState(position.index)
  const [novelProgress, setNovelProgress] = useState<number>()
  const [revision, bump] = useState(0)
  const [marks, setMarks] = useState(latest.current.marks)
  const [strip, setStrip] = useState(latest.current.layout === 'strip')
  const [rtl, setRtl] = useState(Boolean(latest.current.rtl))
  const [panel, setPanel] = useState<Panel>()
  const [immersive, setImmersive] = useState(false)
  const [note, setNote] = useState<MobileMark>()
  const [noteText, setNoteText] = useState('')
  const [query, setQuery] = useState('')
  const [pageEntry, setPageEntry] = useState('')
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const chapter = data.kind === 'novel' ? data.chapters[position.index] : undefined

  const persist = () => {
    clearTimeout(timeout.current)
    try { saveState(book.id, latest.current) } catch { notify('本机存储已满，阅读位置暂未保存。') }
  }
  useEffect(() => {
    latest.current.opened = Date.now()
    persist()
    const onHidden = () => { if (document.visibilityState === 'hidden') persist() }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', persist)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', persist)
      persist()
    }
  }, [book.id])
  useEffect(() => {
    window.wenzhouBack = () => {
      if (panel) setPanel(undefined)
      else if (immersive) setImmersive(false)
      else close()
      return true
    }
    return () => { delete window.wenzhouBack }
  }, [panel, immersive, close])

  const changed = (place: Place, progress?: number) => {
    latest.current.place = place
    if (book.kind === 'comic') setVisibleIndex(place.index)
    else if (progress !== undefined) setNovelProgress(progress)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(persist, 320)
  }
  const go = (index: number, offset = 0, fraction = 0) => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= book.count) return
    const place = { index, offset, fraction }
    latest.current.place = place
    setPosition(place)
    setVisibleIndex(index)
    setNovelProgress(undefined)
    bump(value => value + 1)
    setPanel(undefined)
    persist()
  }
  const addMark = () => {
    const place = latest.current.place
    const label = chapter?.title ?? '第 ' + (place.index + 1) + ' 页'
    if (marks.some(mark => !mark.source && mark.place.index === place.index && mark.place.offset === place.offset)) {
      notify('此处已有书签。')
      return
    }
    if (marks.length >= 1000) { notify('每部作品最多保存 1000 条书签与标注。'); return }
    const next = [{ id: crypto.randomUUID(), label, place: { ...place } }, ...marks]
    latest.current.marks = next
    setMarks(next)
    persist()
    notify('已添加书签。')
  }
  const saveNote = () => {
    if (!note || marks.length >= 1000) return
    const duplicate = marks.find(mark => mark.source && note.source && mark.source.chapterId === note.source.chapterId
      && mark.source.from === note.source.from && mark.source.to === note.source.to)
    const next = [{ ...note, note: noteText.trim() }, ...marks.filter(mark => mark.id !== duplicate?.id)]
    latest.current.marks = next
    setMarks(next)
    persist()
    setPanel(undefined)
    notify('已保存标注。')
  }

  const footer = <nav className="reader-bar" aria-label="阅读工具">
    <button aria-label="目录" onClick={() => { setQuery(''); setPageEntry(String(latest.current.place.index + 1)); setPanel('contents') }}><List size={22} /><span>{chapter ? '目录' : '页码'}</span></button>
    <button aria-label="书签与标注" onClick={() => setPanel('marks')}><Bookmark size={21} /><span>{marks.length ? String(marks.length) + ' 条标记' : '标记'}</span></button>
    <AddBookmark onClick={addMark} />
    <button aria-label="阅读设置" onClick={() => setPanel('settings')}><SlidersHorizontal size={20} /><span>{chapter ? '排版' : '设置'}</span></button>
    <button aria-label="进入沉浸" onClick={() => setImmersive(true)}><Maximize size={21} /><span>沉浸</span></button>
  </nav>

  const chapterRatio = chapter ? (novelProgress ?? Math.min(100, Math.round(100 * position.offset / Math.max(1, chapter.body.length)))) / 100 : 0
  return <div className={'mobile-reader' + (immersive ? ' immersive' : '') + (chapter ? ' novel-reader' : '')}>
    {!immersive && <header className="reader-title">
      <button aria-label="返回书架" onClick={close}><ArrowLeft size={23} /></button>
      <div><strong>{book.title}</strong><small>{chapter ? '第 ' + (position.index + 1) + ' / ' + book.count + ' 章 · ' + Math.round(chapterRatio * 100) + '%' : '第 ' + (visibleIndex + 1) + ' / ' + book.count + ' 页'}</small></div>
      {chapter && <div className="reader-steps">
        <button aria-label="上一章" disabled={position.index === 0} onClick={() => go(position.index - 1)}><ChevronLeft size={22} /></button>
        <button aria-label="下一章" disabled={position.index + 1 >= book.count} onClick={() => go(position.index + 1)}><ChevronRight size={22} /></button>
      </div>}
    </header>}
    {!immersive && <progress className="reader-progress" max={book.count} value={chapter ? position.index + chapterRatio : visibleIndex + 1} aria-label={chapter ? '章节位置' : '页码位置'} />}
    {chapter ? (prefs.flip ? <PagedView key={chapter.id + ':' + revision} chapter={chapter} index={position.index} place={position}
      hasNext={position.index + 1 < book.count} layout={prefs} immersive={immersive} marks={marks} onPlace={changed} onGo={go} onTap={() => setImmersive(value => !value)}
      onNote={mark => { setNote(mark); setNoteText(''); setPanel('note') }} /> : <NovelView key={chapter.id + ':' + revision} chapter={chapter} index={position.index} place={position}
      hasNext={position.index + 1 < book.count} layout={prefs} immersive={immersive} marks={marks} onPlace={changed} onGo={go} onTap={() => setImmersive(value => !value)}
      onNote={mark => { setNote(mark); setNoteText(''); setPanel('note') }} />)
      : data.kind !== 'novel' && <ComicView data={data} index={position.index} count={book.count} rtl={rtl} strip={strip} onGo={go} onPlace={changed} onTap={() => setImmersive(value => !value)} />}
    {immersive ? <button className="exit-immersion" aria-label="退出沉浸" onClick={() => setImmersive(false)}><Minimize size={18} /></button> : footer}

    {panel === 'contents' && <Sheet title={chapter ? '章节目录' : '跳转页码'} onClose={() => setPanel(undefined)}>
      {data.kind === 'novel' ? <>
        <input type="search" placeholder="搜索章节标题" aria-label="搜索章节标题" value={query} onChange={event => setQuery(event.target.value)} />
        <div className="sheet-list">{data.chapters.map((item, index) => ({ item, index })).filter(({ item }) => !query || item.title.includes(query))
          .slice(0, 3000).map(({ item, index }) => <button key={item.id} aria-current={index === position.index ? 'true' : undefined} onClick={() => go(index)}>
            <span>{item.title}</span><small>{index + 1}</small>
          </button>)}</div>
      </> : <form className="page-form" onSubmit={event => {
        event.preventDefault()
        go(Number(pageEntry) - 1)
      }}>
        <label>页码（共 {book.count} 页）<input type="number" value={pageEntry} min={1} max={book.count} required onChange={event => setPageEntry(event.target.value)} /></label>
        <button className="primary" type="submit">前往</button>
      </form>}
    </Sheet>}
    {panel === 'marks' && <Sheet title="书签与标注" onClose={() => setPanel(undefined)}>
      <div className="sheet-list">
        {!marks.length && <p className="sheet-empty">这里会保存你加的书签和选文标注。</p>}
        {marks.map(mark => <div className="mark-row" key={mark.id}>
          <button onClick={() => go(mark.place.index, mark.place.offset, mark.place.fraction)}><span>{mark.label}</span>{mark.note && <small>{mark.note}</small>}</button>
          <button aria-label={'移除 ' + mark.label} onClick={() => {
            const next = marks.filter(item => item.id !== mark.id)
            setMarks(next); latest.current.marks = next; persist()
          }}><Trash2 size={17} /></button>
        </div>)}
      </div>
    </Sheet>}
    {panel === 'settings' && <Sheet title="阅读设置" onClose={() => setPanel(undefined)}>
      <div className="reader-settings">
        <div><strong>阅读主题</strong><div className="choices">{(['paper', 'sepia', 'night'] as const).map((theme, index) => <button key={theme}
          aria-pressed={prefs.theme === theme} onClick={() => setPrefs({ ...prefs, theme })}>{['纸白', '暖纸', '夜读'][index]}</button>)}</div></div>
        {chapter ? <>
          <div><strong>翻页方式</strong><div className="choices">{[false, true].map((mode, index) => <button key={String(mode)}
            aria-pressed={prefs.flip === mode} onClick={() => setPrefs({ ...prefs, flip: mode })}>{['上下滚动', '左右翻页'][index]}</button>)}</div></div>
          <ReadingAppearance layout={prefs} onChange={layout => setPrefs({ ...prefs, ...layout })} />
          {data.kind === 'novel' && <button className="secondary" onClick={() => {
            try { exportNovel(book, data, latest.current) } catch (error) { notify(error instanceof Error ? error.message : '无法导出备份。') }
          }}><Download size={17} />导出手机版备份</button>}
        </> : <>
          <div><strong>漫画排版</strong><div className="choices">{[false, true].map((mode, index) => <button key={String(mode)} aria-pressed={strip === mode} onClick={() => {
            setStrip(mode); latest.current.layout = mode ? 'strip' : 'page'; setPosition({ ...latest.current.place }); persist()
          }}>{['单页翻阅', '长条滚动'][index]}</button>)}</div></div>
          <label className="checkbox-setting"><input type="checkbox" checked={rtl} onChange={event => {
            latest.current.rtl = event.target.checked; setRtl(event.target.checked); persist()
          }} />从右向左翻页</label>
        </>}
      </div>
    </Sheet>}
    {panel === 'note' && note && <Sheet title="选文标注" onClose={() => setPanel(undefined)}>
      <blockquote className="note-quote">{note.source?.quote}</blockquote>
      <textarea rows={4} maxLength={3000} aria-label="批注文字" placeholder="写下想法（可留空）" value={noteText} onChange={event => setNoteText(event.target.value)} />
      <button className="primary" disabled={marks.length >= 1000} onClick={saveNote}>保存标注</button>
    </Sheet>}
  </div>
}
