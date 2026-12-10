import { useState } from 'react'
import { ArrowDown, ArrowUp, FolderPlus, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { chapterVolume, displayDraftTitle, type CatalogCommand } from './draft-catalog'
import type { DraftCatalog, DraftHeader } from './drafts'
import { Sheet } from './reader'

export function WriterCatalog({ catalog, current, disabled, onClose, onOpen, onNew, onChange }: {
  catalog: DraftCatalog
  current?: DraftHeader
  disabled: boolean
  onClose: () => void
  onOpen: (chapter: DraftHeader) => void
  onNew: (volumeId: string) => void
  onChange: (command: CatalogCommand) => Promise<boolean>
}) {
  const [mode, setMode] = useState<'chapters' | 'manage' | 'trash'>('chapters')
  const [folder, setFolder] = useState<string>()
  const [rename, setRename] = useState<{ id?: string; title: string }>()
  const [chapterId, setChapterId] = useState('')
  const [destination, setDestination] = useState('')
  const [confirmTrash, setConfirmTrash] = useState(false)
  const target = catalog.volumes.find(volume => volume.id === folder)?.id
    ?? (current ? chapterVolume(current, catalog.volumes) : catalog.volumes[0].id)
  const selected = catalog.chapters.find(chapter => chapter.id === chapterId)

  return <Sheet title="章节目录" onClose={onClose}>
    <div className="catalog-toolbar catalog-entry-tools">
      {mode !== 'trash' && <button type="button" className="primary" disabled={disabled} onClick={() => onNew(target)}><Plus size={17} />新建章节</button>}
      {mode !== 'trash' && <button type="button" className="secondary" disabled={disabled} onClick={() => setRename({ title: '' })}><FolderPlus size={17} />新建卷</button>}
      {mode !== 'trash' && <button type="button" className="secondary" aria-pressed={mode === 'manage'} disabled={disabled}
        onClick={() => { setMode(mode === 'manage' ? 'chapters' : 'manage'); setChapterId('') }}>{mode === 'manage' ? '完成整理' : '管理章节'}</button>}
      <button type="button" className="secondary" aria-label="章节回收站" aria-pressed={mode === 'trash'} disabled={disabled} onClick={() => {
        setMode(mode === 'trash' ? 'chapters' : 'trash'); setChapterId(''); setRename(undefined)
      }}><Trash2 size={16} />{mode === 'trash' ? '返回目录' : '回收站'}</button>
    </div>
    {catalog.volumes.length > 1 && mode !== 'trash' && <label className="catalog-field">新章节加入
      <select aria-label="新章节所属卷" value={target} onChange={event => setFolder(event.target.value)}>
        {catalog.volumes.map(volume => <option value={volume.id} key={volume.id}>{volume.title}</option>)}
      </select>
    </label>}
    {rename && mode !== 'trash' && <form className="catalog-form" onSubmit={event => {
      event.preventDefault()
      const command = rename.id
        ? { kind: 'rename-volume' as const, volumeId: rename.id, title: rename.title }
        : { kind: 'new-volume' as const, title: rename.title }
      void onChange(command).then(saved => { if (saved) setRename(undefined) })
    }}>
      <input autoFocus aria-label="卷名" maxLength={160} value={rename.title} placeholder="填写卷名"
        onChange={event => setRename({ ...rename, title: event.target.value })} />
      <button type="submit" className="primary" disabled={disabled || !rename.title.trim()}>保存卷名</button>
      <button type="button" className="secondary" onClick={() => setRename(undefined)}>取消</button>
    </form>}
    {mode === 'trash' ? <div className="writer-toc sheet-list" aria-label="已回收章节">
      {catalog.trash.length === 0 && <p className="sheet-empty">回收站是空的。</p>}
      {catalog.trash.map(chapter => <div className="catalog-trash-row" key={chapter.id}>
        <span>{displayDraftTitle(chapter)}</span>
        <button type="button" className="secondary" disabled={disabled} aria-label={'恢复章节 ' + displayDraftTitle(chapter)}
          onClick={() => void onChange({ kind: 'restore', id: chapter.id })}>恢复</button>
      </div>)}
    </div> : <div className="writer-toc sheet-list">
      {catalog.volumes.map(volume => {
        const chapters = catalog.chapters.filter(chapter => chapterVolume(chapter, catalog.volumes) === volume.id)
        return <section className="catalog-volume" key={volume.id} aria-label={volume.title}>
          <header><strong>{volume.title}</strong><small>{chapters.length} 章</small>
            {mode === 'manage' && <button type="button" aria-label={'重命名 ' + volume.title} disabled={disabled}
              onClick={() => setRename({ id: volume.id, title: volume.title })}>改名</button>}
          </header>
          {chapters.length === 0 && <p className="sheet-empty">这一卷还没有章节。</p>}
          {chapters.map((chapter, index) => <div key={chapter.id} className="catalog-chapter">
            <div className="catalog-chapter-row">
              <button type="button" disabled={disabled} aria-current={current?.id === chapter.id ? 'true' : undefined} onClick={() => onOpen(chapter)}>
                <span>{displayDraftTitle(chapter)}</span><small>{index + 1}</small>
              </button>
              {mode === 'manage' && <button type="button" className="catalog-row-action" aria-label={'整理 ' + displayDraftTitle(chapter)}
                aria-expanded={chapter.id === chapterId} disabled={disabled} onClick={() => {
                  setChapterId(chapter.id === chapterId ? '' : chapter.id)
                  setDestination(volume.id)
                  setConfirmTrash(false)
                }}><MoreHorizontal size={18} /></button>}
            </div>
            {selected?.id === chapter.id && mode === 'manage' && <div className="catalog-chapter-actions">
              <button type="button" className="secondary" disabled={disabled || index === 0}
                onClick={() => void onChange({ kind: 'reorder', id: chapter.id, direction: -1 })}><ArrowUp size={15} />上移</button>
              <button type="button" className="secondary" disabled={disabled || index + 1 === chapters.length}
                onClick={() => void onChange({ kind: 'reorder', id: chapter.id, direction: 1 })}><ArrowDown size={15} />下移</button>
              {catalog.volumes.length > 1 && <div className="catalog-move">
                <select aria-label="移到分卷" value={destination} onChange={event => setDestination(event.target.value)}>
                  {catalog.volumes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
                <button type="button" className="secondary" disabled={disabled || destination === volume.id}
                  onClick={() => void onChange({ kind: 'move', id: chapter.id, volumeId: destination })}>移动到该卷</button>
              </div>}
              {confirmTrash ? <>
                <button type="button" className="primary" disabled={disabled || catalog.chapters.length <= 1} onClick={() => {
                  void onChange({ kind: 'trash', id: chapter.id }).then(done => { if (done) setChapterId('') })
                }}>确认移入回收站</button>
                <button type="button" className="secondary" onClick={() => setConfirmTrash(false)}>取消</button>
              </> : <button type="button" className="secondary" disabled={disabled || catalog.chapters.length <= 1}
                onClick={() => setConfirmTrash(true)}><Trash2 size={15} />移入回收站</button>}
            </div>}
          </div>)}
        </section>
      })}
    </div>}
  </Sheet>
}
