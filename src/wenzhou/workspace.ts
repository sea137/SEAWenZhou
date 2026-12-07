import {remapIllustrations} from './manuscript-media'
import type {ReadingScope} from './reading-safety'
import {clearDeletedAnnotationSelection} from './annotation-selection'
import type {ActivityCommand,WorkMode} from './activity-model'
import { useCallback, useEffect, useRef, useState } from 'react'
import { countWords, type BootData, type ChapterInput, type Project, type BookMutation, type Preferences } from './types'

export type Page = 'comics' | 'shelf' | 'read' | 'write' | 'outline' | 'people' | 'ideas' | 'settings' | 'history' | 'export' | 'trash'
export const desktop = window.wenzhou!
export const explain = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': Error: /, '')
export function useWorkspace() {
  const [boot, setBoot] = useState<BootData | null>(null)
  const [fatal, setFatal] = useState('')
  const [project, setProject] = useState<Project | null>(null)
  const projectRef = useRef<Project | null>(null)
  const [chapterId, setChapterId] = useState('')
  const [page, setPage] = useState<Page>('shelf')
  const [settingsSection, setSettingsSection] = useState('appearance')
  const [searchJump, setSearchJump] = useState<{ chapterId?: string; from?: number; to?: number; personId?: string; world?: boolean; query?: string; library?: boolean; materialId?: string;readingMaterials?:boolean;comicId?:string } | null>(null)
  const [status, setStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved')
  const [message, setMessage] = useState('')
  const [noticeAction,setNoticeAction]=useState<{label:string;run:()=>Promise<void>}|null>(null),[noticeActionBusy,setNoticeActionBusy]=useState(false),noticeVersion=useRef(0),noticeActionRef=useRef<typeof noticeAction>(null),noticeBusyRef=useRef(false)
  const [busy, setBusy] = useState(false)
  const [focus, setFocus] = useState(false)
  const readingScope=useRef<ReadingScope|null>(null)
  const formDirty = useRef(false)
  const flushView=useRef<(()=>Promise<boolean>)|null>(null)
  const pending = useRef(new Map<string, ChapterInput>())
  const revisions = useRef(new Map<string, number>())
  const inflight = useRef<Promise<boolean> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),draftTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const preferenceSequence = useRef(0)
  const notice = useCallback((text: string,action?:{label:string;run:()=>Promise<void>}) => {noticeVersion.current++;setMessage(text);noticeActionRef.current=action||null;setNoticeAction(action||null)}, [])
  const performNoticeAction=useCallback(async()=>{const action=noticeActionRef.current,version=noticeVersion.current;if(!action||noticeBusyRef.current)return;noticeBusyRef.current=true;setNoticeActionBusy(true);try{await action.run();if(version===noticeVersion.current)notice('已撤销。')}catch(error){if(version===noticeVersion.current)notice('撤销失败：'+explain(error))}finally{noticeBusyRef.current=false;setNoticeActionBusy(false)}},[notice])
  const updateProject = useCallback((value: Project) => { projectRef.current = value; setProject(value) }, [])
  useEffect(()=>()=>{clearTimeout(timer.current);clearTimeout(draftTimer.current)},[])
  const clearProject = useCallback(() => { projectRef.current = null; setProject(null); setChapterId(''); pending.current.clear(); revisions.current.clear(); setStatus('saved') }, [])
  const applyProject = useCallback((value: Project, select?: string) => {
    const previousBook = projectRef.current?.book.id
    let remembered = ''
    try { remembered = localStorage.getItem('haijing-wenzhou-chapter:' + value.book.id) || '' } catch {}
    revisions.current = new Map(value.chapters.map(c => [c.id, c.revision])); pending.current.clear()
    updateProject(value)
    setChapterId(previous => { const preferred = select || (previousBook === value.book.id ? previous : remembered); return value.chapters.some(c => c.id === preferred && !c.deletedAt) ? preferred : value.chapters.find(c => !c.deletedAt)?.id || '' })
    setStatus('saved')
  }, [updateProject])
  const updateStoryRecords = useCallback((value: Project) => {
    const current = projectRef.current
    if (current?.book.id === value.book.id) updateProject({ ...current, book: { ...current.book, storyRecords: value.book.storyRecords } })
  }, [updateProject])
  const refreshLibrary = useCallback(async () => {
    const data = await desktop.boot()
    setBoot(data)
    if(data.activityWarning)notice(data.activityWarning)
  }, [])

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);clearTimeout(draftTimer.current)
    if (inflight.current) return inflight.current
    const bookId = projectRef.current?.book.id
    if (!bookId || pending.current.size === 0) return Promise.resolve(true)
    const run = async (): Promise<boolean> => {
      do {
        setStatus('saving')
        while (pending.current.size) {
        const [id, input] = pending.current.entries().next().value!
        pending.current.delete(id)
        try {
          try{await desktop.saveDraft(bookId,input,revisions.current.get(id)??0)}catch(error){notice('恢复记录暂未写入，正在尝试保存正文：'+explain(error))}
          const result = await desktop.saveChapter(bookId, input, revisions.current.get(id) ?? 0)
          revisions.current.set(id, result.chapter.revision)
          const current = projectRef.current
          if (current?.book.id === bookId) updateProject({ ...current, chapters: current.chapters.map(c => c.id === id ? { ...c, ...(c.title === input.title ? { title: result.chapter.title } : {}), revision: result.chapter.revision, updatedAt: result.chapter.updatedAt } : c) })
          setBoot(previous => previous ? { ...previous, todayWords: result.todayWords } : previous)
          if (result.warning) notice(result.warning)
        } catch (error) {
          if (!pending.current.has(id)) pending.current.set(id, input)
          setStatus('error'); notice('保存失败：' + explain(error) + ' 请保留窗口，排除问题后点击“重试保存”。')
          return false
        }
        }
        try { await refreshLibrary() } catch (error) { notice('正文已保存；书架刷新失败：' + explain(error)) }
        // A new edit can arrive while the secondary shelf read is pending. Close/navigation await the entire drain.
      } while (pending.current.size)
      setStatus('saved')
      return true
    }
    inflight.current = run().finally(() => { inflight.current = null })
    return inflight.current
  }, [notice, refreshLibrary, updateProject])

  const editChapter = useCallback((id: string, patch: Partial<ChapterInput>) => {
    const current = projectRef.current
    if (!current) return
    const chapter = current.chapters.find(c => c.id === id)
    if (!chapter || chapter.deletedAt) return
    const next = { ...chapter, ...patch, ...(patch.body!==undefined&&chapter.illustrations?{illustrations:remapIllustrations(chapter.illustrations,chapter.body,patch.body)}:{}), ...(patch.body !== undefined ? { wordCount: countWords(patch.body) } : {}) }
    updateProject({ ...current, chapters: current.chapters.map(c => c.id === id ? next : c) })
    pending.current.set(id, { id: next.id, volumeId: next.volumeId, title: next.title, body: next.body, notes: next.notes, status: next.status })
    setStatus('dirty')
    clearTimeout(draftTimer.current);draftTimer.current=setTimeout(()=>{for(const [key,value]of pending.current)void desktop.saveDraft(current.book.id,value,revisions.current.get(key)??0).catch(error=>notice('恢复草稿暂未写入：'+explain(error)))},150)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, 700)
  }, [flush, updateProject,notice])

  const guard = useCallback(async () => {
    if (formDirty.current && !await desktop.confirm('当前表单有未保存的修改。确认放弃这些表单修改并继续？正文仍会正常保存。')) return false
    if (!await flush()) return false
    if(flushView.current&&!await flushView.current())return false
    formDirty.current = false
    return true
  }, [flush])
  const go = useCallback(async (next: Page,select?:string) => { if (await guard()) {const p=projectRef.current,preferred=select||(next==='write'&&p?boot?.activity?.[p.book.id]?.writing?.chapterId:undefined);if(preferred&&p?.chapters.some(c=>c.id===preferred&&!c.deletedAt))setChapterId(preferred);setPage(next); setFocus(false) } }, [guard,boot?.activity])
  const chooseChapter = useCallback(async (id: string) => {
    const bookId = projectRef.current?.book.id
    if (!bookId || !await guard() || projectRef.current?.book.id !== bookId) return false
    if (!projectRef.current.chapters.some(chapter => chapter.id === id && !chapter.deletedAt)) return false
    setChapterId(id)
    setPage(current => current === 'read' ? 'read' : 'write')
    return true
  }, [guard])
  const openBook = useCallback(async (id: string,mode?:WorkMode) => {
    if (!await guard()) return false
    setBusy(true)
    try {const value=await desktop.openBook(id),activity=boot?.activity?.[id],next=mode||activity?.mode||(value.book.shelf?.usage==='reading'?'read':'write'),remembered=next==='write'?activity?.writing?.chapterId:undefined;applyProject(value,remembered); setPage(next); setFocus(false); return true } catch (error) { notice(explain(error)); return false } finally { setBusy(false) }
  }, [applyProject, guard, notice,boot?.activity])
  const saveActivity=useCallback(async(id:string,command:ActivityCommand)=>{try{const value=await desktop.activity(id,command);setBoot(previous=>previous?{...previous,activity:{...previous.activity,[id]:value}}:previous);return true}catch(error){notice('使用位置保存失败：'+explain(error));return false}},[notice])
  useEffect(()=>{if(project&&['read','write'].includes(page))void saveActivity(project.book.id,{kind:'open',mode:page as WorkMode})},[project?.book.id,page,saveActivity])
  const mutate = useCallback(async (mutation: BookMutation): Promise<Project | null> => {
    if (!await flush() || !projectRef.current) return null
    setBusy(true)
    try {
      const value = await desktop.mutateBook(projectRef.current.book.id, mutation)
      applyProject(value); await refreshLibrary(); formDirty.current = false
      if(mutation.kind==='trash-annotation')clearDeletedAnnotationSelection(value.book.id)
      return value
    } catch (error) { notice(explain(error)); return null } finally { setBusy(false) }
  }, [applyProject, flush, notice, refreshLibrary])
  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    const sequence = ++preferenceSequence.current
    setBoot(previous => previous ? { ...previous, preferences: { ...previous.preferences, ...patch } } : previous)
    void desktop.preferences(patch).then(value => { if (sequence === preferenceSequence.current) setBoot(previous => previous ? { ...previous, preferences: value } : previous) }).catch(error => notice('设置保存失败：' + explain(error)))
  }, [notice])
  useEffect(() => {
    return desktop?.onPreferencesChanged(preferences => setBoot(previous => previous ? { ...previous, preferences } : previous))
  }, [])
  useEffect(() => {
    if (project && chapterId) { try { localStorage.setItem('haijing-wenzhou-chapter:' + project.book.id, chapterId) } catch {} }
  }, [project?.book.id, chapterId])
  useEffect(() => {
    if (!message || status === 'error') return
    const timeout = setTimeout(() => {setMessage('');setNoticeAction(null);noticeActionRef.current=null},noticeAction?10000:5000)
    return () => clearTimeout(timeout)
  }, [message, status,noticeAction])
  useEffect(() => {
    if (!desktop) { setFatal('请使用海京文舟桌面程序打开。网页预览不提供本地文件写入。'); return }
    void refreshLibrary().catch(error => setFatal(explain(error)))
    return desktop.onCloseRequest(() => { void (async () => { if (await guard()) desktop.closeReady() })() })
  }, [guard, refreshLibrary])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'F5' || (event.ctrlKey && event.key.toLowerCase() === 'r')) event.preventDefault()
      if (['F11','Escape'].includes(event.key)&&document.querySelector('dialog[open],.wz-select-menu')) return
      if (event.key === 'Escape'&&!document.querySelector('.cm-search')) setFocus(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [flush])
  return { readingScope,boot, fatal, project, chapterId, page, status, message, busy, focus, setFocus, setMessage, setBusy, formDirty,
    setPage, setChapterId, applyProject, updateStoryRecords, clearProject, refreshLibrary, editChapter, flush, guard, go, chooseChapter, openBook, mutate, updatePreferences, notice, settingsSection, setSettingsSection, searchJump, setSearchJump,flushView,saveActivity,noticeAction,noticeActionBusy,performNoticeAction }
}
export type Workspace = ReturnType<typeof useWorkspace>
