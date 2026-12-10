import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BookmarkPlus, Highlighter } from 'lucide-react'
import { textSource } from '../wenzhou/knowledge-model'
import { readingRows, textStyle, type ReadingLayout } from './text-layout'
import type { MobileMark, Place, VolumeChapter } from './storage'

const windowSize = 30_000

export function NovelView({ chapter, place, index, hasNext, layout, immersive, marks, onPlace, onGo, onNote, onTap }: {
  chapter: VolumeChapter
  place: Place
  index: number
  hasNext: boolean
  layout: ReadingLayout
  immersive: boolean
  marks: MobileMark[]
  onPlace: (place: Place, progress?: number) => void
  onGo: (index: number, offset?: number, fraction?: number) => void
  onNote: (mark: MobileMark) => void
  onTap: () => void
}) {
  const pane = useRef<HTMLElement>(null)
  const rowNodes = useRef<HTMLElement[]>([])
  const pendingScroll = useRef(0)
  const [selection, setSelection] = useState<MobileMark>()
  const maximum = Math.max(0, chapter.body.length - 1)
  const offset = Math.min(maximum, place.offset)
  // Round only the render window; the exact paragraph offset is saved separately.
  const [window, setWindow] = useState(() => Math.floor(offset / windowSize) * windowSize)
  const reading = useRef({ offset, fraction: place.fraction })
  const [restore, setRestore] = useState(0)
  const rows = useMemo(() => readingRows(chapter.body, window, Math.min(chapter.body.length, window + windowSize), layout.mode), [chapter.body, window, layout.mode])
  const markMap = useMemo(() => marks.flatMap(mark => mark.source?.chapterId === chapter.id ? [mark.source] : []).sort((a, b) => a.from - b.from), [marks, chapter.id])
  useLayoutEffect(() => {
    const element = pane.current
    if (!element) return
    const resume = reading.current
    rowNodes.current = [...element.querySelectorAll<HTMLElement>('[data-offset]')]
    const paragraph = rowNodes.current.findLast(row => Number(row.dataset.offset) <= resume.offset)
    if (resume.offset === 0 && !resume.fraction) element.scrollTop = 0
    else if (paragraph) element.scrollTop = paragraph.offsetTop - 14 + resume.fraction * paragraph.offsetHeight
  }, [restore, rows, layout.font, layout.face, layout.height, layout.gap, layout.margin, immersive])

  const remember = () => {
    const element = pane.current
    if (!element) return
    const current = element.scrollTop + 15
    const nodes = rowNodes.current
    let low = 0, high = nodes.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (nodes[mid].offsetTop <= current) low = mid + 1
      else high = mid
    }
    const paragraph = nodes[Math.max(0, low - 1)]
    reading.current = !paragraph || element.scrollTop < 4
      ? { offset: window, fraction: 0 }
      : { offset: Number(paragraph.dataset.offset), fraction: Math.min(1, Math.max(0, (current - paragraph.offsetTop) / paragraph.offsetHeight)) }
    const end = element.scrollTop > 1 && element.scrollTop + element.clientHeight >= element.scrollHeight - 2
    const at = end ? Math.min(window + windowSize, chapter.body.length)
      : reading.current.offset + reading.current.fraction * (paragraph?.textContent?.length ?? 0)
    onPlace({ index, ...reading.current }, Math.round(100 * at / Math.max(1, chapter.body.length)))
  }

  useEffect(() => {
    const readSelection = () => {
      const selected = document.getSelection()
      if (!selected || selected.isCollapsed || !selected.rangeCount || !pane.current?.contains(selected.anchorNode) || !pane.current?.contains(selected.focusNode)) {
        setSelection(undefined)
        return
      }
      const range = selected.getRangeAt(0)
      const position = (node: Node, within: number) => {
        const paragraph = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-offset]')
        if (!paragraph) return -1
        const prefix = document.createRange()
        prefix.setStart(paragraph, 0)
        prefix.setEnd(node, within)
        return Number(paragraph.dataset.offset) + prefix.toString().length
      }
      const from = position(range.startContainer, range.startOffset), to = position(range.endContainer, range.endOffset)
      if (from < 0 || to <= from || to - from > 5000) { setSelection(undefined); return }
      const source = textSource(chapter.id, chapter.body, from, to)
      setSelection({ id: crypto.randomUUID(), label: source.quote.slice(0, 80), place: { index, offset: from, fraction: 0 }, source })
    }
    document.addEventListener('selectionchange', readSelection)
    return () => document.removeEventListener('selectionchange', readSelection)
  }, [chapter, index])

  useEffect(() => () => cancelAnimationFrame(pendingScroll.current), [])

  function changeWindow(next: number) {
    onPlace({ index, offset: next, fraction: 0 }, Math.round(100 * next / Math.max(1, chapter.body.length)))
    setWindow(next)
    reading.current = { offset: next, fraction: 0 }
    setRestore(value => value + 1)
  }

  const renderedRows = useMemo(() => rows.map(({ from, text, lines, blankBefore, continuation }) => {
    const ranges = markMap.filter(mark => mark.from < from + text.length && mark.to > from)
    const points = ranges.length
      ? [...new Set([0, text.length, ...ranges.flatMap(mark => [Math.max(0, mark.from - from), Math.min(text.length, mark.to - from)])])].sort((a, b) => a - b)
      : []
    return <p data-offset={from} data-lines={lines || undefined} data-break={blankBefore || undefined} data-continuation={continuation || undefined} data-leading={/^\s/.test(text) || undefined} key={from}>
      {points.length ? points.slice(0, -1).map((start, i) => ranges.some(mark => mark.from <= from + start && mark.to >= from + points[i + 1])
        ? <mark key={start}>{text.slice(start, points[i + 1])}</mark> : text.slice(start, points[i + 1])) : text}
    </p>
  }), [rows, markMap])

  return <main className="mobile-scroll novel-scroll" ref={pane} onScroll={() => {
    cancelAnimationFrame(pendingScroll.current)
    pendingScroll.current = requestAnimationFrame(remember)
  }}>
    <article className="mobile-prose" style={{ ...textStyle(layout), '--text-gap': layout.gap + 'em' } as React.CSSProperties} onClick={event => {
      if (document.getSelection()?.toString() || selection) return
      const box = event.currentTarget.getBoundingClientRect()
      const relative = (event.clientX - box.left) / box.width
      if (relative >= .14 && relative <= .86) onTap()
    }}>
      {window === 0 && <h1>{chapter.title}</h1>}
      {window > 0 && <button className="chapter-step" onClick={event => { event.stopPropagation(); changeWindow(Math.max(0, window - windowSize)) }}>返回本章上一段</button>}
      {renderedRows}
      <div className="chapter-actions">
        {window + windowSize < chapter.body.length
          ? <button className="chapter-step" onClick={event => { event.stopPropagation(); changeWindow(window + windowSize) }}>继续本章</button>
          : hasNext && <button className="chapter-step" onClick={event => { event.stopPropagation(); onGo(index + 1) }}>下一章</button>}
      </div>
    </article>
    {selection && <button className="selection-note" onPointerDown={event => event.preventDefault()} onClick={() => {
      onNote(selection)
      document.getSelection()?.removeAllRanges()
    }}><Highlighter size={16} />标注选文</button>}
  </main>
}

export function AddBookmark({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label="添加书签"><BookmarkPlus size={21} /><span>加书签</span></button>
}
