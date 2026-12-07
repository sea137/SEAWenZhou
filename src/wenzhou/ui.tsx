import {useShortcutTitle} from './shortcut-context'
import {createPortal} from 'react-dom'
import type {ShortcutAction} from './shortcuts-model'
import { useEffect, useRef, useId, useState, isValidElement, cloneElement, type ReactNode, type ReactElement } from 'react'
import {coverColor,coverInk,coverImageSize,coverTransform} from './cover-model'
import { X } from 'lucide-react'
import type { BookCover } from './types'
function buttonText(value:ReactNode):string{return typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(buttonText).join(' '):isValidElement(value)?buttonText((value.props as {children?:ReactNode}).children):''}
export function Button({ children, primary = false, danger = false, shortcut, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean;shortcut?:ShortcutAction }) {
  const hint=useShortcutTitle(shortcut,props.title||buttonText(children).trim())
  return <button {...props} title={hint.title||undefined} aria-keyshortcuts={hint.ariaKey} className={`wz-button ${primary ? 'primary' : ''} ${danger ? 'danger' : ''} ${props.className || ''}`}>{children}</button>
}
export function IconButton({ children, label, shortcut, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string;shortcut?:ShortcutAction }) {
  const hint=useShortcutTitle(shortcut,props.title||label)
  return <button {...props} className={`wz-icon ${props.className || ''}`} title={hint.title} aria-keyshortcuts={hint.ariaKey} aria-label={label}>{children}</button>
}
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null),titleId=useId()
  useEffect(() => { ref.current?.showModal(); return () => ref.current?.close() }, [])
  return createPortal(<dialog ref={ref} aria-labelledby={titleId} className={`wz-modal ${wide ? 'wide' : ''}`} onCancel={e => { e.preventDefault(); onClose() }}><header><h2 id={titleId}>{title}</h2><IconButton label="关闭对话框" title="关闭对话框（Esc）" onClick={onClose}><X size={20} /></IconButton></header>{children}</dialog>,document.querySelector('.wz-app')||document.body)
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const native = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type)
  return <div className="wz-field"><label id={id + '-label'} htmlFor={native ? id : undefined}>{label}</label>{native ? cloneElement(children as ReactElement<{ id?: string; 'aria-label'?: string }>, { id, 'aria-label': label }) : <div role="group" aria-labelledby={id + '-label'}>{children}</div>}</div>
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) { return <div className="wz-empty"><span className="empty-mark">海</span><h2>{title}</h2><p>{children}</p>{action}</div> }
export function Cover({ title, author = '', small = false, color = 0, cover, form }: { title: string; author?: string; small?: boolean; color?: number; cover?: BookCover;form?:string }) {
  const [aspect,setAspect]=useState(2/3),background=coverColor(cover,color),transform=cover?coverTransform(cover):{zoom:1,x:0,y:0}
  return <div className={`wz-cover ${small ? 'small' : ''} tone-${cover?.tone ?? color % 4} ${cover?.image ? 'image-cover' : ''}`} style={{background,color:coverInk(background),borderLeftColor:`color-mix(in srgb,${background} 75%,#000)`}}>{cover?.image ? <div className="cover-image-viewport"><img src={cover.image} alt={title + '的封面'} draggable={false} onLoad={e=>setAspect(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight||2/3)} style={{...coverImageSize(aspect,cover.fit),left:50+transform.x+'%',top:50+transform.y+'%',transform:`translate(-50%,-50%) scale(${transform.zoom})`,objectFit:'fill'}} /></div> : <div className="cover-frame"><h3>{title}</h3>{form&&<span>{form}</span>}<small>{author}</small></div>}</div>
}
export function Brand() { return <span className="wz-brand"><svg viewBox="0 0 36 38" width="32" height="34" aria-hidden="true"><path d="M17 2 L5 28 Q13 25 17 23 Z M20 6 L21 26 Q29 26 31 29 Z M3 31 Q17 36 34 30 Q22 39 8 35 Z" fill="currentColor" /></svg><b>海京·文舟</b></span> }
export function dateLabel(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }
