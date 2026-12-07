import {useState} from 'react'
import {Button,Field,Modal} from './ui'
import {SelectControl} from './select-control'
import {desktop,explain,type Workspace} from './workspace'
import type {LibraryItem} from './types'
import {usageNames,type BookUsage,type ShelfGroup,type BookShelf} from './shelf-model'
export function mergeShelf(shelf:BookShelf|undefined,usage:string,tags:string,group?:ShelfGroup):BookShelf{
 return {...shelf,form:shelf?.form||'',usage:usage?usage as BookUsage:shelf?.usage,groups:[...(shelf?.groups||[]),...(group&&!shelf?.groups.some(g=>g.id===group.id)?[{id:group.id,name:group.name}]:[])],tags:[...new Set([...(shelf?.tags||[]),...tags.split(/[,，、\n]/).map(t=>t.trim()).filter(Boolean)])]}
}
export function BulkShelf({w,books,groups,onClose,onSaved}:{w:Workspace;books:LibraryItem[];groups:ShelfGroup[];onClose:()=>void;onSaved:(ids:string[])=>void}){
 const[usage,setUsage]=useState(''),[tags,setTags]=useState(''),[group,setGroup]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(0),[saved,setSaved]=useState<string[]>([])
 const run=async()=>{setBusy(true);w.setBusy(true);setMessage('');const ids=[...saved],errors:string[]=[];try{for(const book of books.filter(b=>!ids.includes(b.id))){try{await desktop.mutateBook(book.id,{kind:'book-shelf',shelf:mergeShelf(book.shelf,usage,tags,groups.find(g=>g.id===group))});ids.push(book.id);setDone(ids.length)}catch(e){errors.push(book.title+'：'+explain(e))}}setSaved(ids);await w.refreshLibrary();if(errors.length)setMessage(errors.join('\n'));else{onSaved(ids);w.notice('已整理 '+ids.length+' 部作品。')}}catch(e){setSaved(ids);setMessage(explain(e))}finally{setBusy(false);w.setBusy(false)}}
 const close=()=>{if(!busy){onSaved(saved);onClose()}}
 return <Modal title={'批量整理 · '+books.length+' 部作品'} onClose={close}><div className="shelf-book-form"><p>统一用途，或追加分组和标签。已有分组、标签与作品内容保留。</p><Field label="书架用途"><SelectControl label="批量书架用途" value={usage} onChange={setUsage} options={[{value:'',label:'保持各自用途'},...Object.entries(usageNames).map(([value,label])=>({value,label}))]}/></Field><Field label="追加分组"><SelectControl label="批量追加分组" value={group} onChange={setGroup} options={[{value:'',label:'不追加分组'},...groups.filter(g=>!g.deletedAt).map(g=>({value:g.id,label:g.name}))]}/></Field><Field label="追加标签"><input maxLength={400} value={tags} onChange={e=>setTags(e.target.value)} placeholder="用逗号分隔，例如：待读，收藏"/></Field>{message&&<p role="alert" style={{whiteSpace:'pre-wrap'}}>{message}</p>}<footer className="modal-actions"><Button disabled={busy} onClick={close}>关闭</Button><Button primary disabled={busy||!usage&&!tags.trim()&&!group} onClick={()=>void run()}>{busy?'正在整理 '+done+' / '+books.length:saved.length?'重试未完成的作品':'应用到所选作品'}</Button></footer></div></Modal>
}
