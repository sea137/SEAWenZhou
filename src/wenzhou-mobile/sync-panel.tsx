import { useRef, useState } from 'react'
import { Download, FileInput } from 'lucide-react'
import { parseManuscriptFile, syncByteLimit, syncResultMessage, type ManuscriptFile } from '../wenzhou/manuscript-sync'
import { mobileSyncTarget, prepareMobileSync, receiveMobileSync } from './drafts'
import { exportMobileSync } from './export'
import { Sheet } from './reader'
import type { MobileBook } from './storage'

export function MobileSyncPanel({ bookId, onClose, onApplied, before }: {
  bookId?: string
  onClose: () => void
  onApplied: (book: MobileBook, message: string) => Promise<void> | void
  before?: () => Promise<boolean>
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ file: ManuscriptFile; target?: MobileBook }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try { await action() }
    catch (failure) { setError(failure instanceof Error ? failure.message : '稿件同步失败。') }
    finally { setBusy(false) }
  }

  return <Sheet title="稿件同步" onClose={() => { if (!busy) onClose() }}>
    {preview ? <>
      <p className="writer-export-help">{preview.target ? '将稿件同步到「' + preview.target.title + '」。' : '在本机建立「' + preview.file.title + '」。'}文件包含 {preview.file.chapters.length} 章。</p>
      <div className="library-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(undefined)}>取消</button>
        <button type="button" className="primary" disabled={busy} onClick={() => void run(async () => {
          if (before && !await before()) throw new Error('请先保存当前章节。')
          const received = await receiveMobileSync(preview.file, preview.target?.id ?? bookId)
          await onApplied(received.book, syncResultMessage(received.report))
        })}>接收稿件</button>
      </div>
    </> : <>
      <p className="writer-export-help">把同步文件传到另一台设备，在文舟中接收。同步章节正文和标题，两边都改过的章节会保留冲突副本。</p>
      {bookId && <button type="button" className="primary" disabled={busy} onClick={() => void run(async () => {
        if (before && !await before()) throw new Error('请先保存当前章节。')
        exportMobileSync(await prepareMobileSync(bookId))
        setMessage('已准备同步文件。保存后传到另一台设备。')
      })}><Download size={17} />导出同步文件</button>}
      <button type="button" className="secondary" disabled={busy} onClick={() => picker.current?.click()}><FileInput size={17} />接收同步文件</button>
      <input type="file" accept=".json" hidden ref={picker} aria-label="选择稿件同步文件" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (!file) return
        void run(async () => {
          if (file.size > syncByteLimit) throw new Error('同步文件超过 100 MB。')
          const packet = parseManuscriptFile(JSON.parse(await file.text()))
          setPreview({ file: packet, target: await mobileSyncTarget(packet, bookId) })
        })
      }} />
    </>}
    {busy && <p className="muted" role="status">正在处理稿件…</p>}
    {message && <p className="muted" role="status">{message}</p>}
    {error && <p className="muted" role="alert">{error}</p>}
  </Sheet>
}
