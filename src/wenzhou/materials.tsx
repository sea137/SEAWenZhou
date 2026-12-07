import {useShortcutCommand} from './shortcuts'
import {shortcutLabel} from './shortcuts-model'
import {RecognitionPage} from './recognition'
import {KnowledgePage} from './knowledge'
import { SidePanel } from './layout'
import { useEffect, useMemo, useRef, useState, memo } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Plus, Pencil, Save, Trash2, Upload, List, BookOpen, Columns2, Network, RotateCcw } from 'lucide-react'
import type { Person } from './types'
import { countWords } from './types'
import { Button, Empty, IconButton } from './ui'
import { desktop, explain, type Workspace } from './workspace'
import { RelationshipGraph } from './relationships'

const DocumentPreview = memo(function DocumentPreview({ value }: { value: string }) {
  const heading = (Tag: 'h1'|'h2'|'h3'|'h4'|'h5'|'h6') => ({ node, children }: any) => <Tag id={'material-line-' + node.position.start.line}>{children}</Tag>
  return <article className="markdown-document"><Markdown remarkPlugins={[remarkGfm]} components={{ h1: heading('h1'), h2: heading('h2'), h3: heading('h3'), h4: heading('h4'), h5: heading('h5'), h6: heading('h6'), table: ({ children }) => <div className="markdown-table"><table>{children}</table></div>, a: ({ children, href }) => <span className="document-link" title={href}>{children}</span>, img: ({ alt }) => <span className="muted">[图片：{alt || '未加载'}]</span> }}>{value || '还没有内容。点击“编辑”开始记录。'}</Markdown></article>
})

export function NotesPage({ w, field, title, description }: { w: Workspace; field: 'ideas' | 'world'; title: string; description: string }) {
  const [value, setValue] = useState(w.project!.book[field]), [dirty, setDirty] = useState(false)
  const [mode, setMode] = useState<'read'|'edit'|'split'>(value ? 'read' : 'edit'), [showToc, setShowToc] = useState(/^#{1,6}\s+/m.test(value)), [undo, setUndo] = useState<string | null>(null)
  const preview = useRef<HTMLDivElement>(null)
  const headings = useMemo(() => value.split('\n').flatMap((line, i) => { const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line); return match ? [{ line: i + 1, level: match[1].length, text: match[2].replace(/[*`_]/g, '') }] : [] }), [value])
  const edit = (text: string) => { setValue(text); setDirty(true); w.formDirty.current = true }
  const save = async () => { if (await w.mutate({ kind: 'edit-book', patch: { [field]: value } })) { setDirty(false); w.notice('资料已保存。') } }
  useEffect(() => () => { w.formDirty.current = false }, [w.formDirty])
  useShortcutCommand(['save'],()=>{if(dirty)void save();return true})
  const clear = async () => {
    if (!await desktop.confirm('清空这份资料？会先为整部作品创建备份；清空后仍可立即撤销。')) return
    try {
      if (!await w.flush()) return
      await desktop.backup(w.project!.book.id)
      const before = value
      if (await w.mutate({ kind: 'edit-book', patch: { [field]: '' } })) { setUndo(before); setValue(''); setDirty(false); setMode('edit'); w.notice('已清空资料，并保留整本备份。') }
    } catch (error) { w.notice(explain(error)) }
  }
  return <main className="wz-material-page">
    <header className="material-heading"><div><span className="eyebrow">{field === 'world' ? '故事资料库 / 世界' : '创作笔记 / 灵感'}</span><h1 title={description}>{title}</h1><p>{description}</p></div><div className="material-toolbar"><div className="segmented" aria-label="资料显示模式">{([['read','阅读',BookOpen],['edit','编辑',Pencil],['split','对照',Columns2]] as const).map(([key, label, Icon]) => <button className={mode === key ? 'active' : ''} key={key} onClick={() => setMode(key)}><Icon size={14} />{label}</button>)}</div><Button onClick={() => setShowToc(!showToc)}><List size={15} />{showToc ? '隐藏目录' : '显示目录'}</Button><span className="muted">{countWords(value).toLocaleString()} 字 · {headings.length} 个标题 · {dirty ? '尚未保存' : '已保存'}</span>{undo !== null && <Button onClick={() => { edit(undo); setUndo(null); void (async () => { if (await w.mutate({ kind: 'edit-book', patch: { [field]: undo } })) setDirty(false) })() }}><RotateCcw size={14} />撤销清空</Button>}</div><div className="toolbar">
      <Button disabled={w.busy} onClick={() => void (async () => { try { if (dirty && !await desktop.confirm('导入会替换当前编辑内容，继续？')) return; const text = await desktop.importMaterial(); if (text !== null) { edit(text); setMode('split'); setShowToc(/^#{1,6}\s+/m.test(text)) } } catch (error) { w.notice(explain(error)) } })()}><Upload size={15} />导入文档</Button>
      <Button disabled={!value || w.busy} danger onClick={() => void clear()}><Trash2 size={15} />清空资料</Button>
      <Button shortcut="save" primary disabled={!dirty || w.busy} onClick={() => void save()}><Save size={15} />保存</Button></div></header>

    <div className="material-layout">{showToc && <aside className="material-toc"><h3>文档目录</h3>{headings.length ? headings.map(h => <button key={h.line} style={{ paddingLeft: 12 + Math.min(h.level - 1, 3) * 12 }} onClick={() => { if (mode === 'edit') setMode('read'); requestAnimationFrame(() => preview.current?.querySelector('#material-line-' + h.line)?.scrollIntoView({ block: 'start' })) }}>{h.text}</button>) : <p className="muted">使用 # 标题建立目录。<br />支持 Markdown 表格、列表和引用。</p>}</aside>}
      <div className={`material-panes mode-${mode}`}>{mode !== 'read' && <section className="material-editor"><header>Markdown 原文 <small>{shortcutLabel(w.boot!.preferences.shortcuts.save)} 保存</small></header><textarea aria-label={title} spellCheck={false} className="notes-document" placeholder={field === 'ideas' ? '# 一个灵感\n\n先记下一句话，慢慢把故事展开…' : '# 世界的底色\n\n写下故事的规则、地点和想法…'} value={value} maxLength={1000000} onChange={e => edit(e.target.value)} /></section>}{mode !== 'edit' && <section className="material-reader" ref={preview}><DocumentPreview value={value} /></section>}</div>
    </div>
  </main>
}

export function PeoplePage({ w, onPerson }: { w: Workspace; onPerson: (person?: Person) => void }) {
  const [tab, setTab] = useState('people'), [selected, setSelected] = useState(''), [search, setSearch] = useState('')
  useEffect(() => { if (w.searchJump?.library) { setTab('library') } else if (w.searchJump?.world) { setTab('world'); w.setSearchJump(null) } else if (w.searchJump?.personId) { setTab('people'); setSearch(''); setSelected(w.searchJump.personId); w.setSearchJump(null) } }, [w.searchJump])
  const people = w.project!.book.people.filter(p => !p.deletedAt && (p.name + p.role).includes(search)), person = people.find(p => p.id === selected) || people[0]
  const remove = async () => { if (person && await desktop.confirm(`将“${person.name}”移入资料回收站？人物及关联的关系仍会保留。`)) await w.mutate({ kind: 'trash-person', id: person.id }) }
  return <div className="wz-people-page"><nav className="subtabs materials-tabs">{[['people','人物档案'],['graph','人物关系网'],['world','地点与世界设定'],['library','资料库'],['recognition','资料识别']].map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => void (async () => { if (await w.guard()) setTab(key) })()}>{label}</button>)}</nav>
    {tab === 'recognition' ? <RecognitionPage w={w}/> : tab === 'library' ? <KnowledgePage w={w}/> : tab === 'world' ? <NotesPage key={w.project!.book.id} w={w} field="world" title="地点与世界设定" description="把世界的规则、地点与历史整理成一份可以查阅的设定集。" /> : tab === 'graph' ? <RelationshipGraph w={w} onPerson={onPerson} /> : <div className="people-layout"><SidePanel w={w} side="left" label="人物列表"><aside className="people-list"><h2>人物档案</h2><input aria-label="搜索人物" placeholder="搜索姓名或定位…" value={search} onChange={e => setSearch(e.target.value)} /><Button onClick={() => onPerson()}><Plus size={16} />新建人物</Button>{people.map(p => <button key={p.id} className={`person-list-item ${person?.id === p.id ? 'active' : ''}`} onClick={() => setSelected(p.id)}><span className="avatar">{p.name.slice(0, 1)}</span><span><strong>{p.name}</strong><small>{p.role || p.identity || '人物档案'}</small></span></button>)}</aside></SidePanel>
      {person ? <><main className="person-document"><div className="page-heading"><div><span className="eyebrow">人物档案</span><h1>{person.name}</h1><span className="badge">{person.role || '人物'}</span></div><div className="toolbar"><IconButton label="删除人物" disabled={w.busy} onClick={() => void remove()}><Trash2 size={17} /></IconButton><Button onClick={() => onPerson(person)}><Pencil size={16} />编辑档案</Button></div></div><dl className="person-fields">{[['年龄', person.age], ['身份', person.identity], ['外在目标', person.goal], ['内在矛盾', person.conflict], ['性格与习惯', person.habits]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '尚未填写'}</dd></div>)}</dl><h2>已确认设定</h2><div className="material-note">{person.confirmed || '这里记录你已经确定的人物事实。'}</div><h2>待定想法</h2><div className="material-note tentative">{person.tentative || '尚未确定的想法先放在这里。'}</div></main><SidePanel w={w} side="right" label="关系备忘"><aside className="wz-reference"><h2>关系备忘</h2><div className="relation-center"><span className="avatar large">{person.name.slice(0, 1)}</span><strong>{person.name}</strong></div><div className="material-note">{person.relations || '旧的文字关系备忘仍可在档案中编辑。'}</div><Button onClick={() => setTab('graph')}><Network size={16} />打开人物关系网</Button><p className="muted">关系网的连线由你手动建立，文字备忘会独立保留。</p></aside></SidePanel></> : <Empty title="认识故事里的第一个人" action={<Button primary onClick={() => onPerson()}><Plus size={16} />新建人物</Button>}>人物的动机、性格与矛盾，都可以写着慢慢补全。</Empty>}</div>}
  </div>
}
