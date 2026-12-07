import { ManuscriptSyncDialog } from './manuscript-sync-dialog'
import {DropImporter} from './drop-import'
import { ChapterTree } from './chapter-tree'
import {RecoveryDialog} from './recovery'
const ComicsPage=lazy(()=>import('./comics').then(m=>({default:m.ComicsPage})))
import {ConfirmationHost} from './confirmation'
import {ShortcutProvider} from './shortcut-context'
import { useAppShortcuts } from './shortcuts'
import { shortcutLabel } from './shortcuts-model'
import {Shelf} from './library-shelf'
import { ReadingPage, ReadingContents } from './reader'
import { ImportNovelDialog } from './import-novel'
import type { NovelImportPreview } from './types'
import { SearchPalette } from './search'
import { Writing } from './writing'
import { AiJournalButton, AiJournalDrawer, useAiJournal, type AiWritingRequest } from './ai-journal'
import { CoverEditor } from './cover-editor'
import { SidePanel, BookNavigation } from './layout'
import { themeVariables } from './themes'
import { TrashPage } from './trash'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Plus, Search, Settings, Trash2, FolderOpen, CheckCircle2, Save, Maximize, X, Download, ArrowLeftRight } from 'lucide-react'
import { countWords, projectWords, chapterLabel, activeChapters, type Person, type Scene, type Volume, type Book } from './types'
import { useWorkspace, desktop, explain, type Workspace } from './workspace'
import { Button, IconButton, Modal, Field, Empty, Cover, Brand } from './ui'
import { OutlinePage, PeoplePage, NotesPage, HistoryPage, ExportPage, SettingsPage } from './pages'

const themesDark = ['night','graphite','plum']

type Dialog = { type: 'book' } | { type: 'chapter' } | { type: 'volume'; volume?: Volume } | { type: 'person'; person?: Person } | { type: 'scene'; scene?: Scene }

export default function App() {
  const w = useWorkspace()
  const journal = useAiJournal(w.project?.book.id ?? '')
  const [journalBook, setJournalBook] = useState('')
  const [writingRequest, setWritingRequest] = useState<AiWritingRequest | null>(null)
  const openWritingJob = async (request: AiWritingRequest) => {
    if (w.project?.book.id !== request.job.bookId || !w.project.chapters.some(chapter => chapter.id === request.job.chapterId && !chapter.deletedAt)) {
      w.notice('该章节暂不可用，可从生成记录复制建议。')
      return
    }
    if (!await w.chooseChapter(request.job.chapterId)) return
    setWritingRequest(request)
    setJournalBook('')
  }
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [importPreview,setImportPreview]=useState<NovelImportPreview|null>(null),[importing,setImporting]=useState(false)
  const importNovel=async()=>{if(importing||!await w.guard())return;setImporting(true);try{const preview=await desktop.previewNovelImport();if(preview)setImportPreview(preview)}catch(error){w.notice(explain(error))}finally{setImporting(false)}}
  const [searchOpen, setSearchOpen] = useState(false)
  const [syncOpen, setSyncOpen] = useState(false)
  useAppShortcuts(w,()=>setSearchOpen(true))
  const [coverBook, setCoverBook] = useState<Book | null>(null)
  const openCover = async (id: string) => { if (!await w.guard()) return; try { setCoverBook((await desktop.openBook(id)).book) } catch (error) { w.notice(explain(error)) } }
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => { const query = window.matchMedia('(prefers-color-scheme: dark)'); const update = () => setSystemDark(query.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update) }, [])
  const prefs = w.boot?.preferences
  const theme = prefs?.theme === 'system' ? (systemDark ? 'graphite' : 'pure') : prefs?.theme || 'paper'
  useEffect(() => { if (w.boot) void desktop.appearance(theme).catch(error => w.notice(explain(error))) }, [theme, Boolean(w.boot)])
  const chapter = w.project?.chapters.find(c => c.id === w.chapterId && !c.deletedAt)
  const openDialog = async (value: Dialog) => { if (await w.guard()) setDialog(value) }
  const closeDialog = async () => { if (!w.formDirty.current || await desktop.confirm('放弃这个表单中尚未保存的修改？')) { w.formDirty.current = false; setDialog(null) } }
  if (w.fatal) return <main className="wz-app"><Empty title="暂时无法打开书架">{w.fatal}</Empty></main>
  if (!w.boot || !prefs) return <main className="wz-app"><Empty title="正在打开文舟…">准备本地书架与写作空间。</Empty></main>
  const bookOpen = Boolean(w.project && !['shelf', 'trash', 'settings','comics'].includes(w.page))
  const journalAvailable = bookOpen && !w.focus && ['write', 'outline', 'ideas'].includes(w.page)
  const journalOpen = journalAvailable && Boolean(journalBook) && journalBook === journal.bookId
  return <ShortcutProvider bindings={prefs.shortcuts}><div className={`wz-app ${w.focus ? 'focus-mode' : ''}`} data-theme={theme} onPointerDownCapture={e => { e.currentTarget.dataset.input = 'pointer' }} onKeyDownCapture={e => { if (e.key === 'Tab') e.currentTarget.dataset.input = 'keyboard' }} style={{ ...themeVariables(theme), '--ui-font': JSON.stringify(prefs.uiFontFamily) + ',"Microsoft YaHei",sans-serif', '--prose-font': `"${prefs.fontFamily}","Songti SC",SimSun,serif`, '--prose-size': `${prefs.fontSize}px`, '--prose-line': String(prefs.lineHeight), '--prose-width': `${prefs.contentWidth}px`, '--paragraph-gap': `${prefs.paragraphGap}px` } as React.CSSProperties}>
    <DropImporter w={w}/><RecoveryDialog w={w}/><div className="wz-titlebar"><span>◬　海京·文舟</span>{w.page!=='comics'&&<span className="titlebar-document">{bookOpen ? w.project!.book.title : '本地写作工作室'}</span>}</div>
    <header className="wz-topbar">
      <button className="brand-link" onClick={() => void w.go('shelf')} aria-label="返回书架"><Brand /></button><span className="local-label"><FolderOpen size={16} /> 本地作品</span>
      <div className="book-heading">{w.project && bookOpen ? <><strong>{w.project.book.title}</strong><span>{w.project.book.author || '长篇小说'}</span></> : <span>从第一段，到最后一页。</span>}</div>
      <button className="global-search-trigger" onClick={() => setSearchOpen(true)} aria-label="搜索与跳转" title={'搜索与跳转（'+shortcutLabel(prefs.shortcuts.search)+'）'}><Search size={16} /><span>搜索作品、章节、人物…</span><kbd>{shortcutLabel(prefs.shortcuts.search)}</kbd></button>
      <div className="top-actions">{(w.page === 'shelf' || bookOpen) && <IconButton label="稿件同步" onClick={() => setSyncOpen(true)}><ArrowLeftRight size={19} /></IconButton>}{journalAvailable && <AiJournalButton journal={journal} open={journalOpen} onClick={() => setJournalBook(journalOpen ? '' : journal.bookId)} />}{w.project && bookOpen && <><IconButton label="作品回收站" onClick={() => void w.go('trash')}><Trash2 size={18} /></IconButton><IconButton label="打开导出" onClick={() => void w.go('export')}><Download size={19} /></IconButton><Button shortcut="focus" primary onClick={() => w.setFocus(!w.focus)}><Maximize size={16} />{w.page==='read'?'沉浸阅读':'专注写作'}</Button></>}<IconButton label="设置" onClick={() => void w.go('settings')}><Settings size={20} /></IconButton></div>
    </header>
    {w.focus && <div className="focus-exit"><Button title="退出专注（Esc）" onClick={() => w.setFocus(false)}><X size={16} />退出专注 · Esc</Button></div>}
    {w.focus&&w.page==='read'&&<div className="reader-hover-exit" aria-label="沉浸阅读退出区域"><Button title="退出沉浸阅读（Esc）" onClick={()=>w.setFocus(false)}><X size={16}/>退出沉浸阅读 <kbd>Esc</kbd></Button></div>}
    {w.message && <div className={`wz-notice ${w.status === 'error' ? 'error' : ''}`} role="status"><span>{w.message}</span>{w.noticeAction&&<Button disabled={w.noticeActionBusy} onClick={()=>void w.performNoticeAction()}>{w.noticeActionBusy?'正在撤销…':w.noticeAction.label}</Button>}{w.status === 'error' && <Button onClick={() => void w.flush()}>重试保存</Button>}<IconButton label="关闭提示" onClick={() => w.setMessage('')}><X size={16} /></IconButton></div>}
    <div className={`wz-workspace-frame nav-${prefs.navigationPosition}`} >{bookOpen && <BookNavigation w={w} />}<div className={'wz-body' + (journalOpen ? ' ai-journal-visible' : '')}>
      {w.page === 'shelf' && <Shelf w={w} importing={importing} onImport={()=>void importNovel()} onCover={id => void openCover(id)} onCreate={() => void openDialog({ type: 'book' })} />}
      {w.page === 'comics' && <Suspense fallback={<main className="wz-wide-page" role="status">正在打开漫画书库…</main>}><ComicsPage w={w}/></Suspense>}
      {w.page === 'trash' && <TrashPage w={w} />}
      {w.page === 'settings' && <SettingsPage w={w} />}
      {bookOpen && w.project && <>
        {['write', 'outline', 'ideas'].includes(w.page) && <SidePanel w={w} side="left" label="章节目录"><ChapterTree key={w.project.book.id} w={w} onCover={() => void openCover(w.project!.book.id)} onChapter={() => void openDialog({ type: 'chapter' })} onVolume={volume => void openDialog({ type: 'volume', volume })} /></SidePanel>}
        {w.page === 'read' && <><SidePanel w={w} side="left" label="阅读目录"><ReadingContents w={w}/></SidePanel><ReadingPage key={w.project.book.id} w={w}/></>}
        {w.page === 'write' && (chapter ? <Writing key={w.project.book.id+chapter.id} w={w} chapter={chapter} dark={themesDark.includes(theme)} journal={journal} journalOpen={journalOpen} onShowAssistant={() => setJournalBook('')} request={writingRequest} onShowJournal={() => setJournalBook(journal.bookId)} onHandled={() => setWritingRequest(null)} /> : <Empty title="还没有正文" action={<Button primary onClick={() => void openDialog({ type: 'chapter' })}><Plus size={17} />新建章节</Button>}>从一章空白文字开始，随时补充大纲。</Empty>)}
        {w.page === 'outline' && <OutlinePage w={w} journal={journal} onScene={scene => void openDialog({ type: 'scene', scene })} />}
        {w.page === 'people' && <PeoplePage w={w} onPerson={person => void openDialog({ type: 'person', person })} />}
        {w.page === 'ideas' && <NotesPage key={w.project.book.id} w={w} field="ideas" title="灵感札记" description="先记下来，让想法有个可以回来的地方。" />}
        {w.page === 'history' && <HistoryPage w={w} />}
        {w.page === 'export' && <ExportPage w={w} />}
      </>}
      {journalOpen && <AiJournalDrawer key={journal.bookId} w={w} journal={journal} chapterId={w.chapterId} onClose={() => setJournalBook('')} onOpen={openWritingJob} />}
    </div></div>
    <footer className="wz-status"><span className={w.status === 'error' ? 'status-error' : ''}>{w.status === 'saved' ? <CheckCircle2 size={15} /> : <Save size={15} />}{({ saved: '已保存到本机', dirty: '有修改，等待保存…', saving: '正在保存…', error: '保存失败，请重试' })[w.status]}</span>{chapter && bookOpen ? <span>本章 {(chapter.wordCount ?? countWords(chapter.body)).toLocaleString()} 字 <i /> 全书 {projectWords(w.project!).toLocaleString()} 字</span> : <span>本地写作 · 作品由你保管</span>}<span>文舟 {w.boot.version}</span></footer>
    {syncOpen && <ManuscriptSyncDialog w={w} bookId={bookOpen ? w.project?.book.id : undefined} onClose={() => setSyncOpen(false)} />}
    <ConfirmationHost/>
    {searchOpen && <SearchPalette w={w} onClose={() => setSearchOpen(false)} />}
    {importPreview&&<ImportNovelDialog preview={importPreview} w={w} onClose={()=>setImportPreview(null)}/>}
    {coverBook && <CoverEditor w={w} book={coverBook} onDone={() => { w.formDirty.current = false; setCoverBook(null) }} />}
    {dialog && <EditorDialog key={dialog.type === 'person' ? dialog.person?.id || 'new-person' : dialog.type === 'scene' ? dialog.scene?.id || 'new-scene' : dialog.type} dialog={dialog} w={w} onClose={() => void closeDialog()} onDone={() => { w.formDirty.current = false; setDialog(null) }} />}
  </div></ShortcutProvider>
}

function EditorDialog({ dialog, w, onClose, onDone }: { dialog: Dialog; w: Workspace; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(dialog.type === 'volume' ? dialog.volume?.title || '' : ''), [author, setAuthor] = useState(''), [description, setDescription] = useState(''), [target, setTarget] = useState(200000), [folder, setFolder] = useState(w.boot!.defaultFolder)
  const [volumeId, setVolumeId] = useState(w.project?.chapters.find(c => c.id === w.chapterId)?.volumeId || w.project?.book.volumes.find(v => !v.deletedAt)?.id || '')
  const [person, setPerson] = useState<Person>(dialog.type === 'person' && dialog.person || { id: crypto.randomUUID(), name: '', role: '', age: '', identity: '', goal: '', conflict: '', habits: '', confirmed: '', tentative: '', relations: '' })
  const [scene, setScene] = useState<Scene>(dialog.type === 'scene' && dialog.scene || { id: crypto.randomUUID(), chapterId: w.chapterId, title: '', summary: '', pov: '', place: '', time: '', conflict: '' })
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  const dirty = () => { w.formDirty.current = true }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError('')
    try {
      if (dialog.type === 'book') {
        const value = await desktop.createBook({ title: name, author, description, targetWords: target, folder })
        try{localStorage.setItem('wenzhou-shelf-purpose','creation')}catch{}
        w.applyProject(value); await w.refreshLibrary(); w.setPage('write')
      } else if (dialog.type === 'chapter') {
        const ids = new Set(w.project!.book.chapterIds), value = await w.mutate({ kind: 'add-chapter', volumeId, title: name || '未命名' })
        if (!value) return; w.setChapterId(value.chapters.find(c => !ids.has(c.id))!.id); w.setPage('write')
      } else if (dialog.type === 'volume') { if (!await w.mutate(dialog.volume ? { kind: 'rename-volume', volumeId: dialog.volume.id, title: name } : { kind: 'add-volume', title: name })) return }
      else if (dialog.type === 'person') { if (!await w.mutate({ kind: 'person', person })) return }
      else if (dialog.type === 'scene') { if (!await w.mutate({ kind: 'scene', scene })) return }
      onDone()
    } catch (failure) { setError(explain(failure)) } finally { setSaving(false) }
  }
  const label = dialog.type === 'book' ? '新建作品' : dialog.type === 'chapter' ? '新建章节' : dialog.type === 'volume' ? (dialog.volume ? '编辑分卷' : '新建卷') : dialog.type === 'person' ? (dialog.person ? '编辑人物档案' : '新建人物') : (dialog.scene ? '编辑场景' : '新建场景')
  return <Modal title={label} onClose={onClose} wide={dialog.type === 'book' || dialog.type === 'person' || dialog.type === 'scene'}><form className={dialog.type === 'scene' || dialog.type === 'person' ? 'reference-form' : ''} onSubmit={event => void submit(event)} onChange={dirty}>
    {dialog.type === 'book' ? <><p className="dialog-lede">起一个名字，就可以开始写。</p><div className="new-book-form"><Cover title={name || '你的新作品'} author={author || '作者 / 笔名'} /><div className="form-stack"><Field label="作品名称"><input autoFocus required maxLength={160} value={name} onChange={e => setName(e.target.value)} placeholder="为故事起一个名字" /></Field><Field label="作者 / 笔名"><input value={author} maxLength={160} onChange={e => setAuthor(e.target.value)} placeholder="可以之后再填" /></Field><Field label="作品简介（可选）"><textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} /></Field><Field label="保存位置"><div className="folder-input"><input readOnly value={folder} /><Button type="button" onClick={() => void desktop.chooseFolder().then(value => { if (value) { setFolder(value); dirty() } }).catch(failure => setError(explain(failure)))}><FolderOpen size={17} />选择文件夹</Button></div></Field><Field label="目标字数（0 表示不设目标）"><input type="number" min={0} max={100000000} value={target} onChange={e => setTarget(Number(e.target.value))} /></Field><p className="muted">创建后直接进入第一章。大纲、人物和设定可以随时补充。</p></div></div></>
    : dialog.type === 'chapter' || dialog.type === 'volume' ? <div className="form-stack"><Field label={dialog.type === 'volume' ? '卷名' : '章节标题'}><input autoFocus required={dialog.type === 'volume'} maxLength={160} placeholder={dialog.type === 'volume' ? '例如：第二卷 钟楼往事' : '未命名'} value={name} onChange={e => setName(e.target.value)} /></Field>{dialog.type === 'chapter' && <Field label="所属卷"><select value={volumeId} onChange={e => setVolumeId(e.target.value)}>{w.project!.book.volumes.filter(v => !v.deletedAt).map(v => <option value={v.id} key={v.id}>{v.title}</option>)}</select></Field>}</div>
    : dialog.type === 'person' ? <><p className="dialog-lede">先留下姓名与定位，其他资料可以逐步补全。</p><section className="reference-form-section"><h3>基本信息</h3><div className="form-grid">{([['name','人物姓名'],['role','角色定位'],['age','年龄'],['identity','身份']] as const).map(([key, caption]) => <Field key={key} label={caption}><input required={key === 'name'} maxLength={160} autoFocus={key === 'name'} value={person[key]} onChange={e => setPerson(old => ({ ...old, [key]: e.target.value }))} /></Field>)}</div></section><section className="reference-form-section"><h3>动机与性格</h3><div className="form-grid">{([['goal','外在目标'],['conflict','内在矛盾'],['habits','性格与习惯'],['relations','人物关系（每行一条：人物名：关系）']] as const).map(([key, caption]) => <Field key={key} label={caption}><textarea rows={3} value={person[key]} onChange={e => setPerson(old => ({ ...old, [key]: e.target.value }))} /></Field>)}</div></section><section className="reference-form-section"><h3>设定笔记</h3><div className="form-grid">{([['confirmed','已确认设定'],['tentative','待定想法']] as const).map(([key, caption]) => <Field key={key} label={caption}><textarea rows={5} value={person[key]} onChange={e => setPerson(old => ({ ...old, [key]: e.target.value }))} /></Field>)}</div></section></>
    : <><p className="dialog-lede">先写清这一幕发生什么，再补充它在哪里、由谁看见。</p><div className="scene-form-layout"><section className="form-stack"><Field label="场景名称"><input autoFocus required maxLength={160} placeholder="用一句短语概括这一幕" value={scene.title} onChange={e => setScene(old => ({ ...old, title: e.target.value }))} /></Field><Field label="场景概要"><textarea value={scene.summary} rows={7} placeholder="这一幕的目标、经过与结果……" onChange={e => setScene(old => ({ ...old, summary: e.target.value }))} /></Field><Field label="冲突与转折"><textarea value={scene.conflict} rows={4} placeholder="什么阻碍了人物？结束时发生了什么变化？" onChange={e => setScene(old => ({ ...old, conflict: e.target.value }))} /></Field></section><aside className="scene-form-meta"><h3>场景信息</h3><Field label="关联章节"><select value={scene.chapterId} onChange={e => setScene(old => ({ ...old, chapterId: e.target.value }))}>{activeChapters(w.project!).map(c => <option key={c.id} value={c.id}>{chapterLabel(w.project!, c)}</option>)}</select></Field>{([['pov','叙述视角'],['place','地点'],['time','时间']] as const).map(([key, caption]) => <Field key={key} label={caption}><input value={scene[key]} onChange={e => setScene(old => ({ ...old, [key]: e.target.value }))} /></Field>)}<p className="muted">除了名称，其他字段均可留空。之后可随时编辑，或移入回收站。</p></aside></div></>}
    {error && <p className="form-error" role="alert">{error}</p>}<footer className="modal-actions"><Button type="button" disabled={saving} onClick={onClose}>取消</Button><Button primary type="submit" disabled={saving}>{saving ? '正在保存…' : dialog.type === 'book' ? '创建并开始写作' : '保存'}</Button></footer>
  </form></Modal>
}
