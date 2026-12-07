import {useEffect,useState} from 'react'
import {AlertTriangle,ArrowRight} from 'lucide-react'
import {Modal,Button} from './ui'
import type {ConfirmationPrompt} from './types'
export function ConfirmationHost(){
 const [queue,setQueue]=useState<ConfirmationPrompt[]>([])
 useEffect(()=>window.wenzhou!.onConfirmation(p=>setQueue(q=>[...q,p])),[])
 const current=queue[0]
 const answer=(accepted:boolean)=>{if(!current)return;setQueue(q=>q.slice(1));void window.wenzhou!.answerConfirmation(current.id,accepted)}
 return current?<Modal title={current.title} onClose={()=>answer(false)}><section className={'confirmation-content '+(current.danger?'destructive':'')}><div className="confirmation-message"><span className="confirmation-symbol"><AlertTriangle size={21}/></span><p>{current.message}</p></div>{current.detail&&<p className="confirmation-detail">{current.detail}</p>}<footer><Button autoFocus onClick={()=>answer(false)}>取消</Button><Button primary={!current.danger} danger={current.danger} onClick={()=>answer(true)}>{current.confirmLabel||'确认继续'}<ArrowRight size={15}/></Button></footer></section></Modal>:null
}
