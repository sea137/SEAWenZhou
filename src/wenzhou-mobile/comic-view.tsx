import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { readZip } from './zip'
import type { BookContent, Place } from './storage'
import type { openPdf } from './pdf'

type ComicContent = Exclude<BookContent, { kind: 'novel' }>
type OpenPdf = Awaited<ReturnType<typeof openPdf>>

function ComicImage({ data, doc, page, scale }: { data: ComicContent; doc?: OpenPdf; page: number; scale: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const task = new AbortController()
    let url = ''
    setSrc('')
    setError('')
    setReady(false)
    const render = async () => {
      if (data.kind === 'archive') {
        const blob = await readZip(data.file, data.pages[page], 32 * 1024 * 1024)
        if (task.signal.aborted) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      } else if (canvas.current && doc) {
        const target = canvas.current
        const { drawPdf } = await import('./pdf')
        if (task.signal.aborted) return
        await drawPdf(doc.doc, page, Math.min(2000, 920 * scale), target, task.signal)
        if (!task.signal.aborted) setReady(true)
      }
    }
    void render().catch(error => { if (!task.signal.aborted) setError(error instanceof Error ? error.message : '页面读取失败。') })
    return () => {
      task.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [data, doc, page, data.kind === 'pdf' ? scale : 1])
  return <div className="comic-picture" style={{ '--zoom': scale } as React.CSSProperties}>
    {error ? <p role="alert">{error}</p> : !ready && <p role="status">正在读取第 {page + 1} 页…</p>}
    {data.kind === 'archive'
      ? src && <img src={src} alt={'第 ' + (page + 1) + ' 页'} draggable={false} onLoad={() => setReady(true)} onError={() => setError('这张图片无法解码。')} />
      : <canvas ref={canvas} aria-label={'第 ' + (page + 1) + ' 页'} style={{ visibility: ready && !error ? 'visible' : 'hidden' }} />}
  </div>
}

export function ComicView({ data, index, count, rtl, strip, onGo, onPlace, onTap }: {
  data: ComicContent
  index: number
  count: number
  rtl: boolean
  strip: boolean
  onGo: (index: number) => void
  onPlace: (place: Place) => void
  onTap: () => void
}) {
  const [doc, setDoc] = useState<OpenPdf>()
  const [failure, setFailure] = useState('')
  const [scale, setScale] = useState(1)
  const stripStart = index
  const pane = useRef<HTMLElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const focused = useRef(index)
  const zoom = (step: number) => setScale(value => Math.round(Math.min(3, Math.max(1, value + step)) * 10) / 10)

  useEffect(() => {
    if (data.kind !== 'pdf') return
    let cancelled = false
    let active: OpenPdf | undefined
    void import('./pdf').then(module => module.openPdf(data.file)).then(value => {
      if (cancelled) void value.close().catch(() => {})
      else { active = value; setDoc(active) }
    }).catch(error => { if (!cancelled) setFailure(error.message || '无法打开 PDF。') })
    return () => { cancelled = true; if (active) void active.close().catch(() => {}) }
  }, [data])

  useLayoutEffect(() => {
    if (!strip || !pane.current) return
    focused.current = index
    pane.current.scrollTop = 0
  }, [strip, index])

  function remember() {
    if (!strip || !pane.current) return
    const element = pane.current
    const target = element.scrollTop + element.clientHeight * .32
    const pages = [...element.querySelectorAll<HTMLElement>('[data-page]')]
    const end = element.scrollTop > 0 && element.scrollHeight - element.scrollTop - element.clientHeight < 14
    const item = end ? pages.at(-1) : pages.findLast(el => el.offsetTop <= target)
    const page = Number(item?.dataset.page ?? index)
    if (page === focused.current) return
    focused.current = page
    onPlace({ index: page, offset: 0, fraction: 0 })
  }

  return <main className={'mobile-scroll comic-scroll' + (strip ? ' is-strip' : '')} ref={pane} onScroll={remember}
    onTouchStart={event => { swipe.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null }}
    onTouchEnd={event => {
      const start = swipe.current
      swipe.current = null
      if (strip || !start || scale > 1 || event.changedTouches.length !== 1) return
      const x = event.changedTouches[0].clientX - start.x, y = event.changedTouches[0].clientY - start.y
      if (Math.abs(x) > 55 && Math.abs(x) > 1.5 * Math.abs(y)) onGo(index + ((x < 0) !== rtl ? 1 : -1))
    }}>
    {failure && <div className="comic-error" role="alert">{failure}</div>}
    {!failure && (strip ? <div className="comic-strip">
      {Array.from({ length: Math.min(5, count - stripStart) }, (_, i) => stripStart + i).map(page => <section key={page} data-page={page}>
        <small>第 {page + 1} 页</small><ComicImage data={data} doc={doc} page={page} scale={1} />
      </section>)}
      <div className="strip-actions">
        <button disabled={stripStart === 0} onClick={() => onGo(Math.max(0, stripStart - 5))}>上一组</button>
        <button disabled={stripStart + 5 >= count} onClick={() => onGo(stripStart + 5)}>继续阅读</button>
      </div>
    </div> : <>
      <div className="comic-center" style={{ width: scale > 1 ? scale * 100 + '%' : undefined }} onClick={event => {
        if (scale > 1) return
        const box = event.currentTarget.getBoundingClientRect(), x = (event.clientX - box.left) / box.width
        if (x < .18) onGo(index + (rtl ? 1 : -1))
        else if (x > .82) onGo(index + (rtl ? -1 : 1))
        else onTap()
      }}><ComicImage data={data} doc={doc} page={index} scale={scale} /></div>
      <div className="comic-controls" aria-label="漫画翻页与缩放">
        <button type="button" aria-label="上一页" disabled={index === 0} onClick={() => onGo(index - 1)}><ChevronLeft size={20} /></button>
        <button type="button" aria-label="缩小" disabled={scale === 1} onClick={() => zoom(-.2)}><Minus size={17} /></button>
        <button className="comic-zoom" aria-label="重置缩放" onClick={() => setScale(1)}>{Math.round(scale * 100)}%</button>
        <button type="button" aria-label="放大" disabled={scale === 3} onClick={() => zoom(.2)}><Plus size={17} /></button>
        <button type="button" aria-label="下一页" disabled={index + 1 >= count} onClick={() => onGo(index + 1)}><ChevronRight size={20} /></button>
      </div>
    </>)}
  </main>
}
