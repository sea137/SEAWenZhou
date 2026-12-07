import { useState } from 'react'
import { Download, FileInput } from 'lucide-react'
import { syncResultMessage } from './manuscript-sync'
import { Button, Modal } from './ui'
import { desktop, explain, type Workspace } from './workspace'

export function ManuscriptSyncDialog({ w, bookId, onClose }: { w: Workspace; bookId?: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function run(receive: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (!await w.guard()) return
      if (receive) {
        const result = await desktop.importManuscriptSync(bookId)
        if (!result) return
        w.applyProject(result.project)
        await w.refreshLibrary()
        w.setPage('write')
        w.notice(syncResultMessage(result.report))
        onClose()
      } else if (bookId && await desktop.exportManuscriptSync(bookId)) {
        setMessage('已导出同步文件。把文件发到另一台设备，在文舟中接收。')
      }
    } catch (failure) { setError(explain(failure)) }
    finally { setBusy(false) }
  }

  return <Modal title="稿件同步" onClose={() => { if (!busy) onClose() }}>
    <p className="dialog-lede">把同步文件传到另一台设备后接收。同步章节正文和标题，两边同时改过的章节会保留冲突副本。</p>
    <footer className="modal-actions">
      {bookId && <Button disabled={busy} onClick={() => void run(false)}><Download size={17} />导出同步文件</Button>}
      <Button primary disabled={busy} onClick={() => void run(true)}><FileInput size={17} />接收同步文件</Button>
    </footer>
    {message && <p className="muted" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </Modal>
}
