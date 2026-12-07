import {readingFactCards} from './reading-knowledge'
import {knowledgeSearchText} from './knowledge-facts'
import {safeChapterText,sourceVisible,readingScope} from './reading-safety'
import {chapterLabel} from './types'
import {locateSource} from './knowledge-model'
import { useMemo, useDeferredValue, useState, useRef, useEffect } from 'react'
import { Search, ArrowUpRight, FileText, Users, Command } from 'lucide-react'
import { Modal } from './ui'
import type { Page, Workspace } from './workspace'
import { explain } from './workspace'

type Result = { key: string; title: string; kind: string; detail: string; run: () => void | Promise<unknown> }
export function SearchPalette({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const [query, setQuery] = useState(''), [active, setActive] = useState(0), [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null),deferredQuery=useDeferredValue(query)
  const results = useMemo(() => {
    const term = deferredQuery.trim().toLocaleLowerCase(), found: Result[] = [], project = w.project
    const protectedRead=w.page==='read'&&(w.readingScope.current?.bookId!==project?.book.id||w.readingScope.current?.protected!==false),scope=project?(w.readingScope.current?.bookId===project.book.id?w.readingScope.current:readingScope(project,undefined,w.chapterId)):null
    const matches = (text: string) => text.toLocaleLowerCase().includes(term)
    const excerpt = (text: string) => { const index = text.toLocaleLowerCase().indexOf(term); return text.slice(Math.max(0,index-26),Math.max(0,index-26)+130).replace(/\s+/g,' ') }
    const add = (value: Result) => { if (found.length < 80) found.push(value) }
    const commands: [string,Page,string?][] = [['返回书架','shelf'],['外观与字体','settings','appearance'],['AI 模型与连接','settings','ai'],['快捷键','settings','shortcuts'],['回收站','trash'],...(project ? [['正文','write'],['大纲','outline'],['人物与设定','people'],['资料库','people'],['灵感','ideas'],['版本历史','history'],['导出作品','export']] as [string,Page][] : [])]
    for (const [title,page,section] of commands) if ((!protectedRead||!['大纲','人物与设定','灵感','版本历史','导出作品'].includes(title))&&(!term || matches(title))) add({ key:'cmd:'+title,title,kind:'功能',detail:'跳转到 '+title,run:()=>{ if(section)w.setSettingsSection(section);if(title==='资料库'&&protectedRead){w.setSearchJump({readingMaterials:true});return}if(title==='资料库')w.setSearchJump({library:true});w.setPage(page);w.setFocus(false) } })
    if (term && project) {
      for (const chapter of project.chapters.filter(c=>!c.deletedAt)) {
        if(found.length>=65)break
        const text=protectedRead&&scope?safeChapterText(project,chapter.id,scope):chapter.body;if(text===null)continue
        const lowerText=text.toLocaleLowerCase();let offset = lowerText.indexOf(term), count = 0
        if (matches(chapter.title)||matches(chapterLabel(project,chapter))) add({key:chapter.id+':title',title:chapter.title,kind:'章节',detail:excerpt(text),run:()=>{w.setSearchJump({chapterId:chapter.id,from:0,to:Math.min(text.length,60)});w.setChapterId(chapter.id);w.setPage(w.page === 'read' ? 'read' : 'write');w.setFocus(false)} })
        while(offset>=0 && count++<5 && found.length<65) { const from=offset;add({key:chapter.id+':'+from,title:chapter.title,kind:'正文',detail:excerpt(text.slice(Math.max(0,from-26))),run:()=>{w.setChapterId(chapter.id);w.setPage(w.page === 'read' ? 'read' : 'write');w.setFocus(false);w.setSearchJump({chapterId:chapter.id,from,to:from+term.length})}});offset=lowerText.indexOf(term,offset+Math.max(1,term.length)) }
        if (!protectedRead&&matches(chapter.notes)) add({key:chapter.id+':notes',title:chapter.title,kind:'章节备忘',detail:excerpt(chapter.notes),run:()=>{w.setChapterId(chapter.id);w.setPage(w.page === 'read' ? 'read' : 'write')} })
      }
      if(!protectedRead)for (const person of project.book.people.filter(p=>!p.deletedAt)) { const text=[person.name,person.role,person.identity,person.goal,person.conflict,person.confirmed,person.tentative,person.relations].join('\n');if(matches(text))add({key:person.id,title:person.name,kind:'人物',detail:excerpt(text),run:()=>{w.setSearchJump({personId:person.id,query});w.setPage('people')} }) }
      if(!protectedRead)for(const item of (project.book.knowledge??[]).filter(v=>!v.deletedAt)){const text=knowledgeSearchText(item);if(matches(text))add({key:'material:'+item.id,title:item.title,kind:'资料库',detail:excerpt(text),run:()=>{w.setSearchJump({library:true,materialId:item.id});w.setPage('people')}})}
      if(protectedRead&&scope)for(const card of readingFactCards(project,scope)){const text=card.name+'\n'+card.facts.map(f=>f.label+' '+f.value).join('\n');if(matches(text))add({key:'reading-facts:'+card.id,title:card.name,kind:'已读资料',detail:excerpt(text),run:()=>w.setSearchJump({readingMaterials:true,query:term,materialId:card.id})})}
      for(const item of (project.book.annotations??[]).filter(v=>!v.deletedAt)){const text=item.note+'\n'+item.source.quote;if(matches(text)&&(!protectedRead||scope&&sourceVisible(project,item.source,scope)&&matches(item.source.quote))){const chapter=project.chapters.find(c=>c.id===item.source.chapterId&&!c.deletedAt),pos=locateSource(item.source,chapter?.body);if('from'in pos)add({key:'annotation:'+item.id,title:protectedRead?'已读选文标注':item.note.slice(0,40)||'彩色标注',kind:'阅读批注',detail:excerpt(protectedRead?item.source.quote:text),run:()=>{w.setChapterId(item.source.chapterId);w.setSearchJump({chapterId:item.source.chapterId,from:pos.from,to:pos.to});w.setPage('read')}})}}
      if(!protectedRead)for (const scene of project.book.scenes.filter(s=>!s.deletedAt)) { const text=[scene.title,scene.summary,scene.conflict,scene.pov,scene.place,scene.time].join('\n');if(matches(text))add({key:scene.id,title:scene.title,kind:'场景',detail:excerpt(text),run:()=>{w.setChapterId(scene.chapterId);w.setPage('outline')} }) }
      if(!protectedRead)for (const field of ['world','ideas'] as const) if(matches(project.book[field]))add({key:field,title:field==='world'?'地点与世界设定':'灵感札记',kind:'资料',detail:excerpt(project.book[field]),run:()=>{w.setSearchJump({world:field==='world',query});w.setPage(field==='world'?'people':'ideas')} })
    }
    if (term) for(const book of w.boot!.library.filter(b=>!b.deletedAt))if(matches(book.title+book.author+book.description))add({key:'book:'+book.id,title:book.title,kind:'书架作品',detail:book.author+' · '+book.chapterCount+' 章',run:()=>w.openBook(book.id)})
    return found
  },[deferredQuery,w.project,w.boot?.library,w.page,w.chapterId])
  useEffect(()=>setActive(0),[query])
  useEffect(()=>{list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})},[active])
  const choose = async (index: number) => {
    if(!results[index] || busy||query!==deferredQuery)return;setBusy(true)
    try {if(await w.guard()){await results[index].run();onClose()}}catch(e){w.notice(explain(e))}finally{setBusy(false)}
  }
  return <Modal title="搜索与跳转" onClose={onClose} wide><div className="search-palette" onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setActive(i=>Math.max(0,Math.min(results.length-1,i+(e.key==='ArrowDown'?1:-1))))}if(e.key==='Enter'){e.preventDefault();void choose(active)}}}><label className="palette-input"><Search size={21}/><input autoFocus value={query} maxLength={200} aria-label="搜索章节、正文、人物或功能" placeholder="搜索章节、正文、人物、设定，或跳转功能…" onChange={e=>setQuery(e.target.value)}/><kbd>Esc</kbd></label><div className="palette-scope">{w.page==='read'&&w.readingScope.current?.protected!==false?'防剧透：搜索当前到达位置之前的正文及原文标注；不搜索作者资料与后文。':w.project ? `当前作品全文：${w.project.book.title} · 书架名称与简介 · 功能` : '书架名称与简介 · 功能（打开作品后可搜索全文）'}</div><div ref={list} className="palette-results" role="listbox" aria-label="搜索结果" aria-busy={busy||query!==deferredQuery}>{results.map((result,index)=><button key={result.key} role="option" aria-selected={active===index} disabled={busy||query!==deferredQuery} onMouseMove={()=>setActive(index)} onClick={()=>void choose(index)}><span className="palette-kind-icon">{result.kind==='人物'?<Users size={17}/>:result.kind==='功能'?<Command size={17}/>:<FileText size={17}/>}</span><span><strong>{result.title}<small>{result.kind}</small></strong><p>{result.detail}</p></span><ArrowUpRight size={15}/></button>)}{!results.length&&<p className="palette-empty">没有找到匹配内容，试试其他关键词。</p>}</div><footer><span>↑ ↓ 选择　↵ 打开</span><span>{results.length} 项{results.length===80?'（显示前 80 项）':''}</span></footer></div></Modal>
}
