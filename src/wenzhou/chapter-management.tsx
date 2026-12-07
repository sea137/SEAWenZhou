import {useRef,useState,type DragEvent,type MouseEvent} from 'react'
import {Button,Field,Modal} from './ui'
import {SelectControl} from './select-control'
import {desktop,type Workspace} from './workspace'
import type {ObjectAction} from './object-menu'
import {useObjectMenu} from './object-menu'
const mime='application/x-wenzhou-chapters'
export function useChapterManagement(w:Workspace){
 const[managing,setManaging]=useState(false),[selected,setSelected]=useState<string[]>([]),[target,setTarget]=useState<{ids:string[];action:'move'|'copy'}|null>(null),[volume,setVolume]=useState(''),[over,setOver]=useState(''),latest=useRef(w),volumeMenu=useObjectMenu('分卷操作');latest.current=w
 const active=w.project!.chapters.filter(c=>!c.deletedAt),ids=selected.filter(id=>active.some(c=>c.id===id)),volumes=w.project!.book.volumes.filter(v=>!v.deletedAt)
 const run=async(action:'move'|'copy'|'trash',chapterIds:string[],volumeId?:string,beforeId?:string)=>{if(w.busy)return;const bookId=w.project!.book.id,value=await w.mutate({kind:'chapter-batch',action,chapterIds,volumeId,beforeId});if(!value)return;setTarget(null);setSelected([]);const token=value.chapterUndo;w.notice(action==='copy'?'已复制为新草稿，原章的批注和书签留在原章。':action==='move'?'章节已移动，批注与书签保留。':'章节已移入回收站。',token?{label:'撤销章节整理',run:async()=>{const current=latest.current;if(!await current.guard())return;const p=await desktop.mutateBook(bookId,{kind:'chapter-undo',token});if(latest.current.project?.book.id===bookId)latest.current.applyProject(p);await latest.current.refreshLibrary()}}:undefined)}
 const choose=(action:'move'|'copy',chapterIds:string[])=>{setVolume(active.find(c=>c.id===chapterIds[0])?.volumeId||volumes[0].id);setTarget({action,ids:chapterIds})}
 const trash=async(chapterIds:string[])=>{if(await desktop.confirm('将所选 '+chapterIds.length+' 章移入回收站？正文与历史保留，可恢复。'))await run('trash',chapterIds)}
 const toggle=(id:string)=>{if(!ids.includes(id)&&ids.length>=500){w.notice('一次最多整理500章。');return}setSelected(ids.includes(id)?ids.filter(v=>v!==id):[...ids,id])}
 const actions=(id:string):ObjectAction[]=>{const chosen=ids.includes(id)?ids:[id];return[{label:chosen.length>1?'移动所选章节到分卷':'移动到分卷',run:()=>choose('move',chosen),disabled:w.busy},{label:chosen.length>1?'复制所选章节':'复制章节',run:()=>choose('copy',chosen),disabled:w.busy},...(chosen.length===1?[{label:'上移一章',run:()=>void w.mutate({kind:'move-chapter',chapterId:id,direction:-1}),disabled:w.busy},{label:'下移一章',run:()=>void w.mutate({kind:'move-chapter',chapterId:id,direction:1}),disabled:w.busy}]:[]),{label:'移入回收站',run:()=>void trash(chosen),disabled:w.busy,danger:true}]}
 const dragStart=(e:DragEvent,id:string)=>{if(w.busy){e.preventDefault();return}e.dataTransfer.setData(mime,JSON.stringify({bookId:w.project!.book.id,ids:ids.includes(id)?ids:[id]}));e.dataTransfer.effectAllowed='move'}
 const dragOver=(e:DragEvent,key:string)=>{if(!e.dataTransfer.types.includes(mime))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setOver(key)}
 const drop=(e:DragEvent,volumeId:string,id?:string)=>{if(!e.dataTransfer.types.includes(mime))return;e.preventDefault();e.stopPropagation();setOver('');try{const data=JSON.parse(e.dataTransfer.getData(mime));if(data.bookId!==w.project!.book.id||!Array.isArray(data.ids)||data.ids.includes(id))return;let beforeId=id;if(id&&e.clientY>e.currentTarget.getBoundingClientRect().top+e.currentTarget.getBoundingClientRect().height/2){const siblings=active.filter(c=>c.volumeId===volumeId&&!data.ids.includes(c.id)),at=siblings.findIndex(c=>c.id===id);beforeId=siblings[at+1]?.id}void run('move',data.ids,volumeId,beforeId)}catch{w.notice('拖动内容无效，请重新选择章节。')}}
 const click=(e:MouseEvent,id:string)=>{if(managing||e.ctrlKey||e.metaKey){setManaging(true);toggle(id)}else void w.chooseChapter(id)}
 return{managing,ids,toggle,actions,dragStart,dragOver,drop,over,setOver,click,volumeContext:volumeMenu.show,manageButton: <Button
   aria-label={managing ? '完成整理' : '管理章节'}
   aria-pressed={managing}
   onClick={() => { setManaging(!managing); setSelected([]) }}
  >{managing ? '完成整理' : '管理'}</Button>,
  toolbar: managing && <div className="chapter-management-bar">
   <small aria-live="polite">已选 {ids.length} 章</small>
   <Button onClick={() => setSelected(active.slice(0, 500).map(c => c.id))}>{active.length > 500 ? '选择前500章' : '全选'}</Button>
   <Button disabled={!ids.length || w.busy} onClick={() => choose('move', ids)}>移动</Button>
   <Button disabled={!ids.length || w.busy} onClick={() => choose('copy', ids)}>复制</Button>
   <Button disabled={!ids.length || w.busy} onClick={() => void trash(ids)}>回收</Button>
  </div>,tools:<>{volumeMenu.tools}{target&&<Modal title={target.action==='move'?'移动章节':'复制章节'} onClose={()=>{if(!w.busy)setTarget(null)}}><div className="chapter-rename-form"><p>所选 {target.ids.length} 章{target.action==='copy'?'将复制为新草稿。':'将移动到目标分卷末尾，原文、批注与书签保留。'}</p><Field label="目标分卷"><SelectControl label="目标分卷" value={volume} onChange={setVolume} options={volumes.map(v=>({value:v.id,label:v.title}))}/></Field><footer className="modal-actions"><Button disabled={w.busy} onClick={()=>setTarget(null)}>取消</Button><Button primary disabled={w.busy} onClick={()=>void run(target.action,target.ids,volume)}>{w.busy?'正在整理…':'确认'+(target.action==='move'?'移动':'复制')}</Button></footer></div></Modal>}</>}
}
