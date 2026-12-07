import {useReaderContext} from './reader-context'
import {createPortal} from 'react-dom'
import {useEffect,useRef,useState} from 'react'
import {Button} from './ui'
import type {Annotation,TextSource} from './knowledge-model'
import {annotationColors,annotationColorLabel,locateSource,textSource} from './knowledge-model'
import {desktop,type Workspace} from './workspace'
export interface PopupAnchor {left:number;top:number;bottom:number}
export function useAnnotationHover(){
 const [hover,setHover]=useState<{id:string;ids:string[];anchor:PopupAnchor}|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const stay=()=>{if(timer.current)clearTimeout(timer.current)},hide=()=>{stay();timer.current=setTimeout(()=>setHover(null),160)},show=(id:string,element:HTMLElement)=>{stay();const r=element.getBoundingClientRect();setHover({id,ids:(element.dataset.annotationIds||id).split(','),anchor:{left:r.left,top:r.top,bottom:r.bottom}})}
 useEffect(()=>{const clear=()=>setHover(null);window.addEventListener('scroll',clear,true);window.addEventListener('resize',clear);return()=>{stay();window.removeEventListener('scroll',clear,true);window.removeEventListener('resize',clear)}},[])
 return {hover,show,hide,stay,close:()=>setHover(null)}
}
export function AnnotationHover({w,mark,anchor,onEnter,onLeave,onEdit,onMaterial}:{w:Workspace;mark:Annotation;anchor:PopupAnchor;onEnter:()=>void;onLeave:()=>void;onEdit:(mark:Annotation)=>void;ids?:string[];onMaterial:(source:TextSource)=>void}){
 const reader=useReaderContext()
 const active=mark
 const left=Math.max(8,Math.min(anchor.left,innerWidth-300)),top=anchor.bottom+10<innerHeight-220?anchor.bottom+7:Math.max(8,anchor.top-210)
 return createPortal(<section role="tooltip" className="annotation-hover-card" style={{left,top,'--mark-fill':annotationColors[active.color].fill} as React.CSSProperties} onMouseEnter={onEnter} onMouseLeave={onLeave}><header>{annotationColorLabel(active.color,reader?.colorLabels)} · {active.style==='highlight'?'荧光笔':'下划线'}</header><blockquote>{active.source.quote.slice(0,220)}{active.source.quote.length>220?'…':''}</blockquote><p>{active.note||'暂未填写批注。'}</p><footer><Button onClick={()=>onEdit(active)}>编辑批注</Button><Button onClick={()=>{const c=w.project!.chapters.find(c=>c.id===active.source.chapterId&&!c.deletedAt),p=locateSource(active.source,c?.body);if(c&&'from'in p)onMaterial(textSource(c.id,c.body,p.from,p.to));else w.notice('原文已变动，请核对后重新选文。')}}>加入资料库</Button><Button danger disabled={w.busy} onClick={()=>void desktop.confirm('将这条标注和批注移入回收站？正文不受影响。').then(async ok=>{if(ok){await w.mutate({kind:'trash-annotation',id:active.id});onLeave()}})}>删除标注</Button></footer></section>,document.querySelector('.wz-app')||document.body)
}
