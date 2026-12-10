import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Highlighter } from 'lucide-react'
import { textSource } from '../wenzhou/knowledge-model'
import { readingRows, textStyle, type ReadingLayout } from './text-layout'
import type { MobileMark, Place, VolumeChapter } from './storage'

const windowSize = 30_000
const padV = 22
const padB = 27

export function PagedView({ chapter, place, index, hasNext, layout, immersive, marks, onPlace, onGo, onNote, onTap }: {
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
  const stage = useRef<HTMLDivElement>(null)
  const measurer = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const flipping = useRef(false)
  const wantPage = useRef<number | null>(null)
  const wantWindow = useRef<number | null>(null)
  const [metrics, setMetrics] = useState({ width: 0, height: 0 })
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState<number[][]>([[]])
  const [direction, setDirection] = useState(1)

  const maximum = Math.max(0, chapter.body.length - 1)
  const offset = Math.min(maximum, place.offset)
  const [win, setWin] = useState(() => Math.floor(offset / windowSize) * windowSize)
  const reading = useRef({ offset, fraction: place.fraction })
  const [selection, setSelection] = useState<MobileMark>()

  const rows = useMemo(() => readingRows(chapter.body, win, Math.min(chapter.body.length, win + windowSize), layout.mode), [chapter.body, win, layout.mode])
  const markMap = useMemo(() => marks.flatMap(mark => mark.source?.chapterId === chapter.id ? [mark.source] : []).sort((a, b) => a.from - b.from), [marks, chapter.id])
  const rowElements = useMemo(() => rows.map(({ from, text, lines, blankBefore, continuation }) => {
    const ranges = markMap.filter(mark => mark.from < from + text.length && mark.to > from)
    const points = ranges.length
      ? [...new Set([0, text.length, ...ranges.flatMap(mark => [Math.max(0, mark.from - from), Math.min(text.length, mark.to - from)])])].sort((a, b) => a - b)
      : []
    return <p data-offset={from} data-lines={lines || undefined} data-break={blankBefore || undefined} data-continuation={continuation || undefined} data-leading={/^\s/.test(text) || undefined} key={from}>
      {points.length ? points.slice(0, -1).map((start, i) => ranges.some(mark => mark.from <= from + start && mark.to >= from + points[i + 1])
        ? <mark key={start}>{text.slice(start, points[i + 1])}</mark> : text.slice(start, points[i + 1])) : text}
    </p>
  }), [rows, markMap])

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setMetrics({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [immersive])

  const style = { ...textStyle(layout), '--text-gap': layout.gap + 'em' } as React.CSSProperties
  const measureKey = [rows.length, layout.font, layout.face, layout.height, layout.gap, metrics.width, metrics.height, immersive].join(':')

  useLayoutEffect(() => {
    const node = measurer.current
    if (!node || !metrics.height || !metrics.width) return
    const children = [...node.querySelectorAll<HTMLElement>('[data-offset]')]
    if (!children.length) { setPages([[]]); return }
    const available = metrics.height - padV - padB
    const base = children[0].offsetTop
    const grouped: number[][] = []
    let current: number[] = []
    let pageTop = base
    children.forEach((child, i) => {
      const top = child.offsetTop
      const bottom = top + child.offsetHeight
      if (current.length && bottom - pageTop > available) {
        grouped.push(current)
        current = []
        pageTop = top
      }
      current.push(i)
    })
    if (current.length) grouped.push(current)
    setPages(grouped)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureKey, metrics.height, metrics.width])

  const resume = useCallback((target: number) => {
    const at = Math.max(0, Math.min(pages.length - 1, target))
    setPage(at)
    return at
  }, [pages])

  useLayoutEffect(() => {
    if (!pages.length || !metrics.height) return
    if (wantPage.current !== null) {
      const at = wantPage.current
      wantPage.current = null
      const clamped = resume(at)
      const first = pages[clamped]?.[0]
      const from = first !== undefined ? Number(rows[first]?.from ?? reading.current.offset) : reading.current.offset
      reading.current = { offset: from, fraction: 0 }
      onPlace({ index, ...reading.current }, Math.round(100 * from / Math.max(1, chapter.body.length)))
      return
    }
    let target = 0
    for (let p = 0; p < pages.length; p++) {
      const first = pages[p][0]
      if (first !== undefined && Number(rows[first].from) <= reading.current.offset) target = p
      else break
    }
    resume(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, resume])

  const commit = (next: number, dir: 1 | -1) => {
    if (flipping.current) return
    flipping.current = true
    const at = resume(next)
    const first = pages[at]?.[0]
    if (first !== undefined) reading.current = { offset: Number(rows[first].from), fraction: 0 }
    setDirection(dir)
    onPlace({ index, ...reading.current }, Math.round(100 * reading.current.offset / Math.max(1, chapter.body.length)))
    setTimeout(() => { flipping.current = false }, 320)
  }

  const changeWindow = (next: number, atEnd: boolean) => {
    wantPage.current = atEnd ? -1 : 0
    wantWindow.current = next
    reading.current = { offset: atEnd ? next + windowSize : next, fraction: 0 }
    onPlace({ index, ...reading.current }, Math.round(100 * next / Math.max(1, chapter.body.length)))
    setWin(next)
  }

  useEffect(() => {
    if (wantWindow.current === null || !pages.length) return
    wantWindow.current = null
    const target = wantPage.current ?? 0
    setPage(Math.min(target < 0 ? pages.length - 1 : target, pages.length - 1))
    wantPage.current = null
  }, [pages])

  const goNext = () => {
    if (page + 1 < pages.length) { commit(page + 1, 1); return }
    if (win + windowSize < chapter.body.length) { changeWindow(win + windowSize, false); return }
    if (hasNext) onGo(index + 1)
  }
  const goPrev = () => {
    if (page > 0) { commit(page - 1, -1); return }
    if (win > 0) changeWindow(Math.max(0, win - windowSize), true)
  }

  useEffect(() => {
    const readSelection = () => {
      const selected = document.getSelection()
      if (!selected || selected.isCollapsed || !selected.rangeCount) { setSelection(undefined); return }
      const range = selected.getRangeAt(0)
      const root = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement
      if (!root?.closest('.paged-paper')) { setSelection(undefined); return }
      const pos = (node: Node, within: number) => {
        const paragraph = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-offset]')
        if (!paragraph) return -1
        const prefix = document.createRange()
        prefix.setStart(paragraph, 0)
        prefix.setEnd(node, within)
        return Number(paragraph.dataset.offset) + prefix.toString().length
      }
      const from = pos(range.startContainer, range.startOffset)
      const to = pos(range.endContainer, range.endOffset)
      if (from < 0 || to <= from || to - from > 5000) { setSelection(undefined); return }
      const source = textSource(chapter.id, chapter.body, from, to)
      setSelection({ id: crypto.randomUUID(), label: source.quote.slice(0, 80), place: { index, offset: from, fraction: 0 }, source })
    }
    document.addEventListener('selectionchange', readSelection)
    return () => document.removeEventListener('selectionchange', readSelection)
  }, [chapter, index])

  const currentRows = pages[page] ?? []
  return <main className="mobile-scroll novel-scroll paged-scroll" ref={stage}
    onTouchStart={event => { const p = event.touches[0]; touch.current = { x: p.clientX, y: p.clientY } }}
    onTouchEnd={event => {
      const start = touch.current
      touch.current = null
      if (!start) return
      const p = event.changedTouches[0]
      const dx = p.clientX - start.x
      const dy = p.clientY - start.y
      if (Math.abs(dx) < 42 && Math.abs(dy) < 42) return
      swiped.current = true
      if (Math.abs(dx) >= Math.abs(dy)) dx < 0 ? goNext() : goPrev()
      else dy < 0 ? goNext() : goPrev()
    }}>
    <div className="paged-measure" ref={measurer} style={{ ...style, width: metrics.width || undefined }} aria-hidden="true">
      {win === 0 && <h1>{chapter.title}</h1>}
      {rowElements}
    </div>
    <div className="paged-stage">
      <article className={'mobile-prose paged-paper turn-' + (direction > 0 ? 'next' : 'prev')} key={page}
        style={{ ...style, height: metrics.height ? metrics.height + 'px' : '100%' }}
        onClick={event => {
          if (swiped.current) { swiped.current = false; return }
          if (document.getSelection()?.toString() || selection) return
          const box = stage.current?.getBoundingClientRect()
          if (!box) return
          const relative = (event.clientX - box.left) / box.width
          if (relative < .22) goPrev()
          else if (relative > .78) goNext()
          else onTap()
        }}>
        {currentRows.map(i => <span key={i} style={{ display: 'contents' }}>{rowElements[i]}</span>)}
      </article>
    </div>
    {selection && <button className="selection-note" onPointerDown={event => event.preventDefault()} onClick={() => {
      onNote(selection)
      document.getSelection()?.removeAllRanges()
    }}><Highlighter size={16} />标注选文</button>}
  </main>
}
