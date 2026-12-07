import {SelectControl} from './select-control'
import {createPortal} from 'react-dom'
import type {PopupAnchor} from './annotation-hover'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Archive, Copy, Highlighter, MessageSquare, MoreHorizontal, Search, Sparkles, X } from 'lucide-react'
import {Button,IconButton} from './ui'
import {textSource,type Annotation,type TextSource,type AnnotationColor} from './knowledge-model'
import {ColorChoices} from './knowledge'

/** Offsets use original paragraph starts, including empty lines, and UTF-16 DOM text lengths. */
export function selectedSource(container:HTMLElement,chapter:{id:string;body:string}):TextSource|null{
 const selection=window.getSelection();if(!selection?.rangeCount||selection.isCollapsed)return null
 const range=selection.getRangeAt(0),offset=(node:Node,at:number)=>{const p=(node.nodeType===Node.ELEMENT_NODE?node as Element:node.parentElement)?.closest<HTMLElement>('p[data-source-start]');if(!p||!container.contains(p))return null;const prefix=document.createRange();prefix.selectNodeContents(p);prefix.setEnd(node,at);return Number(p.dataset.sourceStart)+prefix.toString().length}
 const from=offset(range.startContainer,range.startOffset),to=offset(range.endContainer,range.endOffset)
 return from!==null&&to!==null&&to>from&&chapter.body.slice(from,to).trim()?textSource(chapter.id,chapter.body,from,to):null
}
interface SelectionActionProps {
  source: TextSource
  color: AnnotationColor
  style: Annotation['style']
  onColor: (value: AnnotationColor) => void
  onStyle: (value: Annotation['style']) => void
  onHighlight: () => void
  onNote: () => void
  onMaterial: () => void
  onClose: () => void
  onLookup?: () => void
  onWritingAi?: (task: '润色' | '校对' | '更多') => void
  busy: boolean
  anchor?: PopupAnchor
}

export function SelectionActions({
  source, color, style, onColor, onStyle, onHighlight, onNote, onMaterial, onClose, onLookup, onWritingAi, busy, anchor,
}: SelectionActionProps) {
  const [copyStatus, setCopyStatus] = useState('')
  const [markTools, setMarkTools] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const markToolsId = useId()
  const canLookUp = !busy && source.quote.trim().length <= 80
  const isWriting = Boolean(onWritingAi && anchor)
  const root = document.querySelector('.wz-app') || document.body

  useEffect(() => { setMarkTools(false); setCopyStatus('') }, [source.chapterId, source.from, source.to, source.quote])

  useLayoutEffect(() => {
    const element = panel.current
    if (!element || !anchor || !isWriting) return
    const manuscript = document.querySelector('.wz-writing .manuscript-scroll')
    const place = () => {
      const frame = manuscript?.getBoundingClientRect()
      const drawer = document.querySelector('.ai-journal-drawer')?.getBoundingClientRect()
      const leftEdge = Math.max(8, (frame?.left ?? 0) + 6)
      const rightEdge = Math.min(innerWidth - 8, (frame?.right ?? innerWidth) - 6, (drawer?.left ?? innerWidth) - 6)
      const room = rightEdge - leftEdge
      element.style.visibility = room < 90 ? 'hidden' : ''
      if (room < 90) return
      element.style.maxWidth = room + 'px'
      const width = element.offsetWidth
      const height = element.offsetHeight
      const floor = Math.max(8, (frame?.top ?? 0) + 5)
      const ceiling = Math.min(innerHeight - 8, (frame?.bottom ?? innerHeight) - 5)
      const above = anchor.top - height - 8
      const below = anchor.bottom + 8
      const left = Math.max(leftEdge, Math.min(anchor.left, rightEdge - width))
      const title = manuscript?.querySelector('.chapter-title-line')?.getBoundingClientRect()
      const coversTitle = title && above < title.bottom && above + height > title.top && left < title.right && left + width > title.left
      const preferAbove = (above >= floor && !coversTitle) || below + height > ceiling
      element.style.left = left + 'px'
      element.style.top = Math.max(floor, Math.min(preferAbove ? above : below, ceiling - height)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(element)
    if (manuscript) observer.observe(manuscript)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [anchor, isWriting])

  const copy = () => void navigator.clipboard.writeText(source.quote)
    .then(() => setCopyStatus('选文已复制。'))
    .catch(() => setCopyStatus('复制失败，请用 Ctrl+C 复制原文。'))

  const markOptions = <>
    <ColorChoices value={color} onChange={onColor} />
    <SelectControl label="选文标注样式" value={style} onChange={value => onStyle(value as Annotation['style'])} options={[
      { value: 'highlight', label: '荧光笔' }, { value: 'underline', label: '下划线' },
    ]} />
  </>
  const copyButton = <Button onClick={copy}><Copy size={14} />复制选文</Button>
  const highlightButton = <Button disabled={busy} onClick={onHighlight}>标记选文</Button>
  const materialButton = <Button disabled={busy} onClick={onMaterial}><Archive size={14} />加入资料库</Button>
  const status = <small role="status" className="selection-copy-status">{copyStatus}</small>

  if (onWritingAi && anchor) return createPortal(
    <div ref={panel} className="reader-selection-actions writing-selection-tools" role="region" aria-label="选文标注工具" onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      if (markTools) setMarkTools(false)
      else onClose()
    }}>
      <div className="writing-selection-row">
        <div className="writing-selection-task-group" role="group" aria-label="选文 AI 操作">
          <Button className="writing-selection-primary" disabled={busy} title="将选文发送给当前 AI 模型润色" onClick={() => onWritingAi('润色')}><Sparkles size={14} />AI 润色</Button>
          <Button disabled={busy} title="将选文发送给当前 AI 模型校对" onClick={() => onWritingAi('校对')}>AI 校对</Button>
          <IconButton label="更多 AI 操作" disabled={busy} onClick={() => onWritingAi('更多')}><MoreHorizontal size={17} /></IconButton>
        </div>
        <div className="writing-selection-secondary" role="group" aria-label="批注与资料">
          {onLookup && <IconButton label="查资料" title="查资料（选文不超过80字）" disabled={!canLookUp} onClick={onLookup}><Search size={15} /></IconButton>}
          <IconButton label="写批注" disabled={busy} onClick={onNote}><MessageSquare size={15} /></IconButton>
          <IconButton label="标注工具" aria-expanded={markTools} aria-controls={markToolsId} onClick={() => setMarkTools(value => !value)}><Highlighter size={15} /></IconButton>
          <IconButton label="取消选文" onClick={onClose}><X size={14} /></IconButton>
        </div>
      </div>
      <div id={markToolsId} hidden={!markTools} className="writing-selection-marking">
        {markTools && <>
          <div className="writing-selection-colors">{markOptions}</div>
          <div className="writing-selection-extra">{highlightButton}{copyButton}{materialButton}</div>
          {status}
        </>}
      </div>
    </div>, root,
  )

  const selection = window.getSelection()
  const rect = anchor || (selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null)
  const left = rect ? Math.max(8, Math.min(rect.left, innerWidth - 365)) : 20
  const top = rect ? Math.max(8, Math.min(rect.bottom + 9, innerHeight - 170)) : 100
  return createPortal(
    <div style={{ left, top }} className="reader-selection-actions" role="region" aria-label="选文标注工具">
      <span title={source.quote}>已选 {source.quote.length} 字</span>
      {markOptions}
      {copyButton}
      {onLookup && <Button disabled={!canLookUp} title="选中不超过80字的人名或关键词，查阅已可见的资料" onClick={onLookup}>查资料</Button>}
      {highlightButton}
      <Button disabled={busy} onClick={onNote}><MessageSquare size={14} />写批注</Button>
      {materialButton}
      {status}
      <IconButton label="取消选文" onClick={onClose}><X size={14} /></IconButton>
    </div>, root,
  )
}
export {AnnotationPanel} from './annotation-panel'
