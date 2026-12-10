import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowUpRight, BookOpen, ChevronRight, CircleHelp, FilePlus2, Files, LibraryBig, MoreHorizontal, PenLine, Search, Trash2, X } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { importBook } from './import'
import { Reader, Sheet } from './reader'
import { readingPreferences, type Preferences } from './text-layout'
import { content, readState, saveState, shelf, updateBook, type BookContent, type MobileBook } from './storage'
import { cleanupWritingState, createManuscript, manuscriptTitleLimit, writingPosition } from './drafts'
import { MobileSyncPanel } from './sync-panel'
import { Writer } from './writer'
import './tokens.css'
import './style.css'
import './writer.css'

type OpenWork = { mode: 'read'; book: MobileBook; data: BookContent } | { mode: 'write'; book: MobileBook }

const bookExample = {
  title: '潮声停在石阶上',
  text: '第一章 石阶\n\n清晨的潮退到桥脚下，石阶露出两道盐痕。许见沿着岸边走，竹篮里搁着一只用旧报纸包起来的灯。\n\n他答应今天把灯还给看桥人。老人昨晚等在水边，说桥那头有一块新补的石板，雨停后才能踩。\n\n走到桥中间，许见听见身后有人咳了一声。他回头时，岸上只有一双湿鞋，鞋尖朝着河。\n\n第二章 灯罩\n\n维修铺里，师傅把灯罩拧下来。夹在铜圈里的纸条没有湿，上面只写了两个字，回潮。\n\n许见合上竹篮，问师傅今天还有没有船。师傅看了眼窗外，说水涨上来前，桥上总还有路。',
}

function loadPreferences(): Preferences {
  try { return readingPreferences(JSON.parse(localStorage.getItem('wz:prefs') ?? '{}')) }
  catch { return readingPreferences(undefined) }
}

function Cover({ book, small = false }: { book: MobileBook; small?: boolean }) {
  return <span className={'book-cover cover-' + book.tone + (small ? ' small-cover' : '')}>
    <span>{book.title}</span>
    {!small && book.author && <small>{book.author}</small>}
  </span>
}

function App() {
  const [books, setBooks] = useState<MobileBook[]>([])
  const [prefs, setPrefs] = useState(loadPreferences)
  const [filter, setFilter] = useState<'all' | MobileBook['kind'] | 'writing'>('all')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<OpenWork>()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [help, setHelp] = useState(false)
  const [sync, setSync] = useState(false)
  const [newBook, setNewBook] = useState(false)
  const [bookName, setBookName] = useState('')
  const [penName, setPenName] = useState('')
  const [creating, setCreating] = useState(false)
  const [manage, setManage] = useState<MobileBook>()
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const chooser = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function notify(value: string) {
    clearTimeout(toastTimer.current)
    setMessage(value)
    toastTimer.current = setTimeout(() => setMessage(''), 4500)
  }
  const failure = (error: unknown) => notify(error instanceof Error ? error.message : '本机文件操作失败。')
  const refresh = () => shelf().then(items => setBooks(items.sort((a, b) => b.added - a.added)))

  useEffect(() => {
    void refresh().catch(failure)
    const saved = localStorage.getItem('wz:last')
    if (saved) void shelf().then(items => {
      const book = items.find(item => item.id === saved)
      if (book) return open(book)
    }).catch(failure)
    return () => clearTimeout(toastTimer.current)
  }, [])
  useEffect(() => {
    if (active) return
    window.wenzhouBack = () => {
      if (manage) { setManage(undefined); setDeleteConfirm(false); return true }
      if (newBook) { if (!creating) setNewBook(false); return true }
      if (sync) { setSync(false); return true }
      if (help) { setHelp(false); return true }
      return false
    }
    return () => { if (!active) delete window.wenzhouBack }
  }, [active, manage, help, newBook, creating, sync])

  async function open(book: MobileBook) {
    try {
      if (book.usage === 'writing') {
        localStorage.setItem('wz:last', book.id)
        setActive({ mode: 'write', book })
        return
      }
      const data = await content(book.id)
      if (!data) throw new Error('这部作品的本机文件无法读取。')
      localStorage.setItem('wz:last', book.id)
      setActive({ mode: 'read', book, data })
    } catch (error) { failure(error) }
  }

  async function add(files: File[]) {
    if (!files.length || busy) return
    let complete = 0
    const errors: string[] = []
    try {
      for (const file of files) {
        setBusy('正在导入 ' + file.name)
        try {
          const { book, data, state, manuscript } = await importBook(file)
          if (manuscript && data.kind === 'novel') {
            await createManuscript(book.title, book.author, data.chapters, manuscript.position, undefined, manuscript)
          } else {
            await updateBook(book, data)
            if (state) saveState(book.id, state)
          }
          complete++
        } catch (error) {
          errors.push(file.name + ' · ' + (error instanceof Error ? error.message : '无法导入'))
        }
      }
      await refresh()
      if (complete) { setQuery(''); setFilter('all') }
      notify([complete ? '已加入 ' + complete + ' 部作品。' : '', ...errors].filter(Boolean).join(' '))
    } catch (error) { failure(error) }
    finally { setBusy('') }
  }

  const cards = books.filter(book => (filter === 'all' || filter === (book.usage === 'writing' ? 'writing' : book.kind))
    && (!query.trim() || (book.title + book.author).toLowerCase().includes(query.trim().toLowerCase())))
  const recent = books.map(book => {
    if (book.usage === 'writing') return { book, opened: writingPosition(book.id)?.opened ?? 0, detail: book.count + ' 章 · 本地作品' }
    const state = readState(book.id)
    return { book, opened: state.opened, detail: '第 ' + (state.place.index + 1) + ' / ' + book.count + (book.kind === 'novel' ? ' 章' : ' 页') }
  }).filter(entry => entry.opened).sort((a, b) => b.opened - a.opened)[0]
  const closeWork = () => { localStorage.removeItem('wz:last'); setActive(undefined); void refresh().catch(failure) }
  return <div className="mobile-app" data-theme={prefs.theme}>
    {active?.mode === 'write' ? <Writer key={active.book.id} book={active.book} onClose={closeWork} notify={notify} />
    : active?.mode === 'read' ? <Reader key={active.book.id} book={active.book} data={active.data} prefs={prefs} setPrefs={value => {
      setPrefs(value)
      try { localStorage.setItem('wz:prefs', JSON.stringify(value)) } catch (error) { failure(error) }
    }} close={closeWork} notify={notify} /> : <>
      <header className="shelf-header">
        <div className="mobile-wordmark">
          <svg aria-hidden="true" viewBox="0 0 36 36" width="31" height="31"><path fill="currentColor" d="M17 4v22L5 28 17 4Zm3 6v16l10 1L20 10ZM5 30c7 2 18 1 26-2-4 4-10 5-15 5-4 0-8-1-11-3Z" /></svg>
          <span>海京<strong>文舟</strong></span>
        </div>
        <div className="library-actions">
          <button aria-label="稿件同步" onClick={() => setSync(true)}><ArrowLeftRight size={21} /></button>
          <button aria-label="导入与备份说明" onClick={() => setHelp(true)}><CircleHelp size={22} /></button>
        </div>
      </header>
      <main className="shelf-scroll">
        <div className="library-heading">
          <h1>书架</h1>
          <div className="library-actions">
            <button className="secondary" onClick={() => chooser.current?.click()} disabled={Boolean(busy)}><FilePlus2 size={17} />导入</button>
            <button className="primary" onClick={() => { setBookName(''); setPenName(''); setNewBook(true) }}><PenLine size={16} />新建作品</button>
          </div>
          <input type="file" multiple hidden aria-label="导入本机作品" accept=".txt,.text,.md,.epub,.pdf,.cbz,.zip,.json"
            ref={chooser} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void add(files) }} />
        </div>
        {busy && <p className="import-progress" role="status"><span />{busy}</p>}
        {recent && !query.trim() && <button className="resume-book" onClick={() => void open(recent.book)}>
          <Cover book={recent.book} small />
          <span className="resume-info"><small>{recent.book.usage === 'writing' ? '继续写作' : '继续阅读'}</small><strong>{recent.book.title}</strong>
            <span>{recent.detail}</span></span>
          <ArrowUpRight size={19} />
        </button>}
        <div className="library-controls">
          <nav className="library-filters" aria-label="作品类型">
            {(['all', 'writing', 'novel', 'comic'] as const).map((entry, index) => <button type="button" aria-pressed={entry === filter} key={entry} onClick={() => setFilter(entry)}>
              {['全部', '创作', '小说', '漫画'][index]}
            </button>)}
          </nav>
          <label className="library-search"><Search size={17} /><input type="search" aria-label="搜索书架" placeholder="搜书名" value={query} onChange={event => setQuery(event.target.value)} /></label>
        </div>
        {!cards.length && <section className="empty-shelf">
          {books.length ? <><Search size={34} /><h2>没有匹配的作品</h2><button className="secondary" onClick={() => { setFilter('all'); setQuery('') }}>查看全部</button></>
            : <><BookOpen size={38} /><h2>书架还是空的</h2><p>新建一部作品开始写，或导入手机里的小说和漫画。</p><button className="secondary" disabled={Boolean(busy)}
              onClick={() => void add([new File([bookExample.text], bookExample.title + '.txt', { type: 'text/plain' })])}>添加试读样章</button></>}
        </section>}
        <div className="library-grid">{cards.map(book => <article className="library-card" key={book.id}>
          <button className="cover-button" aria-label={'打开 ' + book.title} onClick={() => void open(book)}><Cover book={book} /></button>
          <div className="book-meta"><div><strong>{book.title}</strong><small>{book.format} · {book.count} {book.kind === 'novel' ? '章' : '页'}</small></div>
            <button aria-label={'管理 ' + book.title} onClick={() => { setManage(book); setDeleteConfirm(false) }}><MoreHorizontal size={19} /></button></div>
        </article>)}</div>
      </main>
      {newBook && <Sheet title="新建本地作品" onClose={() => { if (!creating) setNewBook(false) }}>
        <form className="new-manuscript" onSubmit={event => {
          event.preventDefault()
          if (creating || !bookName.trim()) return
          setCreating(true)
          void createManuscript(bookName, penName).then(async book => {
            await refresh()
            setNewBook(false)
            setFilter('writing')
            setQuery('')
            await open(book)
          }).catch(failure).finally(() => setCreating(false))
        }}>
          <label>作品名称<input autoFocus required maxLength={manuscriptTitleLimit} value={bookName} onChange={event => setBookName(event.target.value)} placeholder="给故事起个名字" /></label>
          <label>作者 / 笔名<input maxLength={80} value={penName} onChange={event => setPenName(event.target.value)} placeholder="可留空" /></label>
          <button className="primary" type="submit" disabled={creating || !bookName.trim()}><PenLine size={17} />开始写作</button>
        </form>
      </Sheet>}
      {sync && <MobileSyncPanel onClose={() => setSync(false)} onApplied={async (book, message) => {
        await refresh()
        setSync(false)
        await open(book)
        notify(message)
      }} />}
      {help && <Sheet title="导入与备份" onClose={() => setHelp(false)}>
        <div className="help-content">
          <p><BookOpen size={19} /><span><strong>小说</strong>TXT、Markdown 和文字 EPUB。EPUB 按原阅读顺序导入正文。</span></p>
          <p><Files size={19} /><span><strong>漫画</strong>PDF、CBZ、ZIP 和图片 EPUB。可切换单页或长条滚动。</span></p>
          <p><LibraryBig size={19} /><span><strong>带回电脑</strong>在手机写作页导出 .wenzhou.json，再用电脑文舟的「恢复备份」打开。阅读中的书签、进度和标注可通过手机版阅读备份带走。</span></p>
        </div>
      </Sheet>}
      {manage && <Sheet title={manage.title} onClose={() => setManage(undefined)}>
        {!deleteConfirm ? <div className="sheet-list">
          <button onClick={() => { void open(manage); setManage(undefined) }}><span>{manage.usage === 'writing' ? '继续写作' : '打开作品'}</span><ChevronRight size={17} /></button>
          <button onClick={() => setDeleteConfirm(true)}><span>从书架移除</span><Trash2 size={17} /></button>
        </div> : <div className="delete-confirm"><p>{manage.usage === 'writing' ? '移除后，本机的章节正文和恢复稿都会清除。请先导出需要保留的内容。' : '手机书架中的副本和阅读记录将被移除。系统文件选择器里的原文件会保留。'}</p>
          <button className="secondary" onClick={() => setDeleteConfirm(false)}>取消</button>
          <button className="primary" onClick={() => {
            void updateBook(manage).then(async () => {
              if (manage.usage === 'writing') cleanupWritingState(manage.id)
              await refresh()
              setManage(undefined)
            }).catch(failure)
          }}>移除手机副本</button></div>}
      </Sheet>}
    </>}
    {message && <div className="mobile-toast" role="status"><span>{message}</span><button aria-label="关闭提示" onClick={() => setMessage('')}><X size={17} /></button></div>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
