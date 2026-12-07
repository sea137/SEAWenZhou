import {useEffect,useState} from 'react'
import {annotationColors,type AnnotationColor} from './knowledge-model'
import {useReaderContext} from './reader-context'
import {Button,Field,Modal} from './ui'
import {desktop,type Workspace} from './workspace'
export function ReadingColorLabels({w,onClose}:{w:Workspace;onClose:()=>void}){
 const reader=useReaderContext()!,[draft,setDraft]=useState(reader.colorLabels),[busy,setBusy]=useState(false),dirty=JSON.stringify(draft)!==JSON.stringify(reader.colorLabels)
 useEffect(()=>{w.formDirty.current=dirty;return()=>{w.formDirty.current=false}},[dirty])
 const close=async()=>{if(!busy&&(!dirty||await desktop.confirm('颜色用途名称还未保存，确认放弃？')))onClose()}
 return <Modal title="本书颜色用途" onClose={()=>void close()}><form className="reading-color-labels" onSubmit={e=>{e.preventDefault();setBusy(true);void reader.setColorLabels(draft).then(ok=>{if(ok)onClose()}).finally(()=>setBusy(false))}}><p className="muted">例如：人物描写、伏笔、喜欢的句子、待核对。只改本书的用途名称，已有颜色和标注位置保持不变。</p>{Object.entries(annotationColors).map(([color,meta])=><Field key={color} label={meta.name+'用途'}><input maxLength={24} placeholder={meta.name+'（未命名）'} value={draft[color as AnnotationColor]||''} style={{borderLeft:'4px solid '+meta.fill}} onChange={e=>setDraft(v=>({...v,[color]:e.target.value}))}/></Field>)}<footer><Button type="button" disabled={busy} onClick={()=>setDraft({})}>清空用途名称</Button><Button type="button" disabled={busy} onClick={()=>void close()}>取消</Button><Button primary disabled={busy}>保存用途名称</Button></footer></form></Modal>
}
