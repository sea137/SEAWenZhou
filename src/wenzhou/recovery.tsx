import {useEffect,useState} from 'react'
import {desktop,explain,type Workspace} from './workspace'
import {Modal,Button,dateLabel} from './ui'
import type {RecoveryDraft} from './types'
export function RecoveryDialog({w}:{w:Workspace}){
 const[drafts,setDrafts]=useState<RecoveryDraft[]>([]),[selected,setSelected]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{let alive=true;if(w.project)void desktop.recoveryDrafts(w.project.book.id).then(value=>{if(alive){setDrafts(value);setSelected(0)}}).catch(e=>w.notice(explain(e)));return()=>{alive=false}},[w.project?.book.id])
 const draft=drafts[selected];if(!draft)return null
 return <Modal title="发现未完成保存的草稿" wide onClose={()=>{if(!busy)setDrafts([])}}><p>以下内容来自本机恢复记录，尚未覆盖当前正文。选择预览后可恢复；恢复前会备份当前作品。关闭后草稿仍保留。</p><div className="recovery-layout"><nav>{drafts.map((d,i)=><Button key={d.input.id} aria-pressed={i===selected} onClick={()=>setSelected(i)}>{d.input.title} · {dateLabel(d.savedAt)}</Button>)}</nav><textarea aria-label="待恢复草稿预览" value={draft.input.body} readOnly rows={14}/></div>{error&&<p role="alert">{error}</p>}<footer className="modal-actions"><Button disabled={busy} onClick={()=>setDrafts([])}>暂不恢复，保留草稿</Button><Button primary disabled={busy} onClick={()=>{setBusy(true);void(async()=>{try{await desktop.backup(draft.bookId);w.setChapterId(draft.input.id);w.setPage('write');w.editChapter(draft.input.id,draft.input);if(!await w.flush())throw Error('恢复内容尚未保存，请保留窗口并重试。');setDrafts(v=>v.filter(d=>d.input.id!==draft.input.id));setSelected(0);w.notice('草稿已恢复，恢复前的作品备份已保留。')}catch(e){setError(explain(e))}finally{setBusy(false)}})()}}>{busy?'正在备份与恢复…':'备份当前作品并恢复草稿'}</Button></footer></Modal>
}
