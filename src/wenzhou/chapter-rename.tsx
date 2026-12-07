import {useEffect,useRef,useState,type MouseEvent,type KeyboardEvent} from 'react'
import {Button,Field,Modal} from './ui'
import {chapterLabel} from './types'
import type {Workspace} from './workspace'
import {useObjectMenu,type ObjectAction} from './object-menu'
import {useShortcutCommand} from './shortcuts'
import {shortcutLabel} from './shortcuts-model'
export function useChapterRename(w:Workspace,extra:(id:string)=>ObjectAction[]=()=>[]){
 const[renaming,setRenaming]=useState(''),latest=useRef(w),menu=useObjectMenu('章节操作');latest.current=w
 const focusRow=(id:string)=>document.querySelector<HTMLButtonElement>('.chapter-row[data-chapter-id="'+id+'"]')?.focus({preventScroll:true})
 const begin=async(id:string)=>{if(w.busy)return;menu.close();const bookId=w.project?.book.id;if(!bookId||!await w.guard())return;const current=latest.current;if(current.project?.book.id===bookId&&current.project.chapters.some(c=>c.id===id&&!c.deletedAt))setRenaming(id)}
 useEffect(()=>{menu.close();setRenaming('')},[w.project?.book.id])
 const key=w.boot!.preferences.shortcuts.chapterRename,hint=shortcutLabel(key)
 useShortcutCommand(['chapterRename'],()=>{const id=(document.activeElement as HTMLElement)?.closest<HTMLElement>('.chapter-row')?.dataset.chapterId;if(id)void begin(id)})
 const context=(event:MouseEvent<HTMLButtonElement>,id:string)=>{if(w.busy){event.preventDefault();return}menu.show(event,[{label:'重命名章节',hint:key?hint:undefined,run:()=>void begin(id)},...extra(id)])}
 const keyboard=(event:KeyboardEvent<HTMLButtonElement>,id:string)=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();event.stopPropagation();const r=event.currentTarget.getBoundingClientRect();menu.show({preventDefault:()=>{},clientX:r.left+20,clientY:r.bottom,currentTarget:event.currentTarget},[{label:'重命名章节',hint:key?hint:undefined,run:()=>void begin(id)},...extra(id)])}}
 const chapter=w.project?.chapters.find(c=>c.id===renaming&&!c.deletedAt)
 return{context,keyboard,begin,title:'右键重命名章节'+(key?'（'+hint+'）':''),tools:<>{menu.tools}{chapter&&<ChapterRename key={chapter.id} w={w} id={chapter.id} initialName={chapter.title} onClose={()=>{setRenaming('');focusRow(chapter.id)}}/>}</>}
}

function ChapterRename({w,id,initialName,onClose}:{w:Workspace;id:string;initialName:string;onClose:()=>void}){
 const[name,setName]=useState(initialName),[saving,setSaving]=useState(false),[error,setError]=useState(''),input=useRef<HTMLInputElement>(null),chapter=w.project!.chapters.find(c=>c.id===id)!
 useEffect(()=>{input.current?.select()},[])
 useEffect(()=>{w.formDirty.current=name!==initialName;return()=>{w.formDirty.current=false}},[name,initialName])
 const save=async()=>{if(saving||!name.trim())return;setSaving(true);setError('');try{w.editChapter(id,{title:name.trim()});if(!await w.flush()){setError('尚未保存成功，请保留窗口并重试。');return}onClose();w.notice('章节名称已保存。')}finally{setSaving(false)}}
 return <Modal title="重命名章节" onClose={()=>{if(!saving)onClose()}}><form className="chapter-rename-form" onSubmit={e=>{e.preventDefault();void save()}}><Field label="章节名称"><input ref={input} autoFocus required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></Field><p className="muted">目录显示：{chapterLabel(w.project!,{...chapter,title:name.trim()})}</p>{error&&<p role="alert">{error}</p>}<footer className="modal-actions"><Button type="button" disabled={saving} onClick={onClose}>取消</Button><Button primary type="submit" disabled={saving||!name.trim()}>{saving?'正在保存…':'保存名称'}</Button></footer></form></Modal>
}
