import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = worker

export async function openPdf(file: Blob) {
  const url = URL.createObjectURL(file)
  const loading = getDocument({ url, disableAutoFetch: true, disableStream: true, maxImageSize: 32_000_000 })
  try {
    const doc = await loading.promise
    return { doc, close: async () => { try { await loading.destroy() } finally { URL.revokeObjectURL(url) } } }
  } catch (error) {
    URL.revokeObjectURL(url)
    await loading.destroy().catch(() => {})
    throw error
  }
}
export async function pdfPageCount(file: Blob) {
  const active = await openPdf(file)
  try { return active.doc.numPages } finally { await active.close() }
}
export async function drawPdf(doc: PDFDocumentProxy, page: number, width: number, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const original = await doc.getPage(page + 1)
  if (signal.aborted) return
  const base = original.getViewport({ scale: 1 })
  const scale = Math.min(width / base.width, Math.sqrt(5_000_000 / (base.width * base.height)))
  const viewport = original.getViewport({ scale })
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const draw = original.render({ canvas, viewport })
  const cancel = () => draw.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  try { await draw.promise }
  finally {
    signal.removeEventListener('abort', cancel)
    original.cleanup()
  }
}
