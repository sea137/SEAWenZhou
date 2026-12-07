import { useMemo, useState } from 'react'
import { ArrowLeft, Archive, Search, RotateCcw, Trash2, BookOpen, Layers, FileText, Film, Users, GitBranch } from 'lucide-react'
import { Button, Empty, dateLabel } from './ui'
import { desktop, explain, type Workspace } from './workspace'
import type { BookMutation, PurgeTarget } from './types'
import { countWords } from './types'
interface Row { key: string; title: string; subtitle: string; deletedAt: string; target: PurgeTarget; restore?: BookMutation }
const categories = { book: { name: '作品', icon: BookOpen }, volume: { name: '分卷', icon: Layers }, chapter: { name: '章节', icon: FileText }, scene: { name: '大纲场景', icon: Film }, person: { name: '人物', icon: Users }, relationship: { name: '人物关系', icon: GitBranch }, annotation: { name:'阅读批注',icon:FileText }, knowledge: { name:'资料条目',icon:Archive } }
export function TrashPage({ w }: { w: Workspace }) {
  const p = w.project, book = p?.book, [filter, setFilter] = useState('all'), [query, setQuery] = useState(''), [selected, setSelected] = useState(new Set<string>()), [busy, setBusy] = useState(false)
  const rows = useMemo(() => {
    const list: Row[] = w.boot!.library.filter(b => b.deletedAt).map(b => ({ key: 'book:' + b.id, title: b.title, subtitle: `${b.chapterCount} 章 · ${b.wordCount.toLocaleString()} 字`, deletedAt: b.deletedAt!, target: { kind: 'book', bookId: b.id, id: b.id } }))
    if (!p || !book) return list
    for (const v of book.volumes.filter(v => v.deletedAt)) list.push({ key: 'volume:' + v.id, title: v.title, subtitle: '恢复时包含随卷回收的章节', deletedAt: v.deletedAt!, target: { kind: 'volume', bookId: book.id, id: v.id }, restore: { kind: 'restore-volume', volumeId: v.id } })
    for (const c of p.chapters.filter(c => c.deletedAt && !book.volumes.find(v => v.id === c.volumeId)?.deletedAt)) list.push({ key: 'chapter:' + c.id, title: c.title, subtitle: `${countWords(c.body).toLocaleString()} 字 · 含本章备忘和历史快照`, deletedAt: c.deletedAt!, target: { kind: 'chapter', bookId: book.id, id: c.id }, restore: { kind: 'restore-chapter', chapterId: c.id } })
    for (const s of book.scenes.filter(s => s.deletedAt)) list.push({ key: 'scene:' + s.id, title: s.title, subtitle: s.summary.slice(0, 90) || '未填写场景概要', deletedAt: s.deletedAt!, target: { kind: 'scene', bookId: book.id, id: s.id }, restore: { kind: 'restore-scene', id: s.id } })
    for (const person of book.people.filter(p => p.deletedAt)) list.push({ key: 'person:' + person.id, title: person.name, subtitle: person.role || person.identity || '人物档案与关系', deletedAt: person.deletedAt!, target: { kind: 'person', bookId: book.id, id: person.id }, restore: { kind: 'restore-person', id: person.id } })
    for (const relation of (book.relationships ?? []).filter(r => r.deletedAt)) list.push({ key: 'relationship:' + relation.id, title: relation.label, subtitle: '如果人物也已回收，请同时恢复人物', deletedAt: relation.deletedAt!, target: { kind: 'relationship', bookId: book.id, id: relation.id }, restore: { kind: 'restore-relationship', id: relation.id } })
    for(const a of book.annotations??[])if(a.deletedAt)list.push({key:'annotation:'+a.id,title:a.source.quote.slice(0,60),subtitle:a.note||'彩色标注',deletedAt:a.deletedAt,target:{kind:'annotation',bookId:book.id,id:a.id},restore:{kind:'restore-annotation',id:a.id}})
    for(const a of book.knowledge??[])if(a.deletedAt)list.push({key:'knowledge:'+a.id,title:a.title,subtitle:a.category+' · '+a.body.slice(0,70),deletedAt:a.deletedAt,target:{kind:'knowledge',bookId:book.id,id:a.id},restore:{kind:'restore-knowledge',id:a.id}})
    return list.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
  }, [w.boot!.library, p])
  const visible = rows.filter(r => (filter === 'all' || r.target.kind === filter) && (r.title + r.subtitle).toLowerCase().includes(query.toLowerCase()))
  const selectedRows = rows.filter(r => selected.has(r.key))
  const refresh = async (deleted: PurgeTarget[] = []) => {
    await w.refreshLibrary()
    if (p) { if (deleted.some(t => t.kind === 'book' && t.bookId === p.book.id)) w.clearProject(); else w.applyProject(await desktop.openBook(p.book.id)) }
    setSelected(new Set())
  }
  const restore = async (items: Row[]) => {
    if (!await w.guard()) return
    setBusy(true)
    try { for (const row of items) { if (row.target.kind === 'book') await desktop.trashBook(row.target.bookId, true); else if (row.restore) await desktop.mutateBook(row.target.bookId, row.restore) } await refresh(); w.notice(`已恢复 ${items.length} 项内容。`) } catch (error) { w.notice(explain(error)); await refresh().catch(() => {}) } finally { setBusy(false) }
  }
  const purge = async (items: Row[]) => {
    if (!items.length || !await w.guard()) return
    setBusy(true)
    try { const targets = items.map(r => r.target); if (await desktop.purge(targets)) { await refresh(targets); w.notice('已彻底删除所选原文件与历史快照。独立备份仍保留。') } } catch (error) { w.notice('删除未完全完成：' + explain(error)); await refresh().catch(() => {}) } finally { setBusy(false) }
  }
  return <main className="recycle-page"><header className="recycle-heading"><div><Button onClick={() => void w.go(p ? 'write' : 'shelf')}><ArrowLeft size={15} />返回{p ? '作品' : '书架'}</Button><h1>回收站 <span>{rows.length}</span></h1><p>先保留，想清楚以后再决定。</p></div><div className="toolbar"><Button disabled={!selectedRows.length || busy} onClick={() => void restore(selectedRows)}><RotateCcw size={16} />恢复所选</Button><Button danger disabled={!selectedRows.length || busy} onClick={() => void purge(selectedRows)}><Trash2 size={16} />彻底删除所选</Button></div></header>
    <div className="recycle-workspace"><aside className="recycle-categories"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}><Archive size={17} />全部内容<span>{rows.length}</span></button>{Object.entries(categories).map(([kind, category]) => <button key={kind} className={filter === kind ? 'active' : ''} onClick={() => setFilter(kind)}><category.icon size={17} />{category.name}<span>{rows.filter(r => r.target.kind === kind).length}</span></button>)}<p>{book ? `当前作品：${book.title}` : '打开一部作品后，可查看其中回收的资料。'}</p></aside>
      <section className="recycle-list"><div className="recycle-toolbar"><label className="search"><Search size={16} /><input aria-label="搜索回收站" placeholder="搜索名称或内容…" value={query} onChange={e => setQuery(e.target.value)} /></label><span>{selectedRows.length ? `已选择 ${selectedRows.length} 项` : `共 ${visible.length} 项`}</span></div>
        {visible.length ? <><div className="recycle-table-head"><label><input type="checkbox" aria-label="选择当前列表全部内容" checked={visible.length > 0 && visible.every(r => selected.has(r.key))} onChange={e => setSelected(old => { const next = new Set(old); visible.forEach(r => e.target.checked ? next.add(r.key) : next.delete(r.key)); return next })} /><span>名称与内容</span></label><span>类型 / 移入时间</span><span>操作</span></div><div className="recycle-rows">{visible.map(row => { const category = categories[row.target.kind]; return <article className={`recycle-row ${selected.has(row.key) ? 'selected' : ''}`} key={row.key}><input type="checkbox" aria-label={'选择 ' + row.title} checked={selected.has(row.key)} onChange={e => setSelected(old => { const next = new Set(old); if (e.target.checked) next.add(row.key); else next.delete(row.key); return next })} /><span className="recycle-item-icon"><category.icon size={21} /></span><div className="recycle-item-name"><h3>{row.title}</h3><p>{row.subtitle}</p></div><div className="recycle-item-meta"><span>{category.name}</span><small>{dateLabel(row.deletedAt)}</small></div><div className="recycle-item-actions"><Button disabled={busy} aria-label={'恢复' + category.name + ' ' + row.title} onClick={() => void restore([row])}><RotateCcw size={14} />恢复{row.target.kind === 'book' ? '作品' : row.target.kind === 'scene' ? '场景' : ''}</Button><Button danger disabled={busy} aria-label={'彻底删除 ' + row.title} onClick={() => void purge([row])}><Trash2 size={14} />彻底删除</Button></div></article> })}</div></> : <Empty title={query ? '没有匹配的内容' : '这里暂时是空的'}>{query ? '试试其他名称，或清空搜索条件。' : '移入回收站的内容会出现在这里，可恢复或彻底删除。'}</Empty>}
        <footer className="recycle-footnote"><Trash2 size={15} /><span>彻底删除会连续询问两次，并删除原文件及相关历史快照。独立备份不随之删除。</span></footer>
      </section></div>
  </main>
}
