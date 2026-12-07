import {useDeferredValue,useState} from 'react'
import {Button,Modal} from './ui'
import type {Workspace} from './workspace'
import {knowledgeSearchText} from './knowledge-facts'
export function WritingLookup({w,initialQuery,onClose}:{w:Workspace;initialQuery:string;onClose:()=>void}){
 const[query,setQuery]=useState(initialQuery),term=useDeferredValue(query.trim().toLocaleLowerCase()),project=w.project!
 const people=project.book.people.filter(p=>!p.deletedAt&&[p.name,p.role,p.identity,p.confirmed,p.tentative].join(' ').toLocaleLowerCase().includes(term)),items=(project.book.knowledge||[]).filter(i=>!i.deletedAt&&knowledgeSearchText(i).toLocaleLowerCase().includes(term))
 const open=async(jump:NonNullable<Workspace['searchJump']>)=>{if(await w.guard()){w.setSearchJump(jump);w.setPage('people');onClose()}}
 return <Modal title="写作查资料" wide onClose={onClose}><div className="writing-lookup"><p className="muted">查看本作品的人物和资料。关闭后继续写作，打开档案前会保存正文。</p><input autoFocus aria-label="写作查资料关键词" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索人名、地点或设定…"/><div className="writing-lookup-list">{people.slice(0,30).map(p=><article key={p.id}><header><strong>{p.name}</strong><Button onClick={()=>void open({personId:p.id})}>打开人物</Button></header><small>{p.role} {p.identity}</small><p>{p.confirmed||p.tentative||p.goal||'暂无人物说明。'}</p></article>)}{items.slice(0,30).map(i=><article key={i.id}><header><strong>{i.title}</strong><Button onClick={()=>void open({library:true,materialId:i.id})}>打开资料</Button></header><small>{i.category}</small><p>{i.body||i.source?.quote||'分条信息'}</p>{i.facts?.filter(f=>!f.deletedAt).slice(0,6).map(f=><p key={f.id}><strong>{f.label}：</strong>{f.value}</p>)}</article>)}{!people.length&&!items.length&&<p>没有匹配资料，可换个关键词，或将选文加入资料库。</p>}{people.length>30||items.length>30?<small>每类先显示 30 条，请缩小关键词范围。</small>:null}</div><Button onClick={onClose}>返回写作</Button></div></Modal>
}
