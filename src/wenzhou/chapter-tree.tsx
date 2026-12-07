import { useId, useMemo, useState, type MouseEvent } from 'react'
import { ChevronDown, ChevronRight, FileInput, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useChapterManagement } from './chapter-management'
import { useChapterRename } from './chapter-rename'
import { displayChapterTitle } from './chapter-titles'
import { Button, Cover, IconButton } from './ui'
import { chapterRole, type Chapter, type Volume } from './types'
import { desktop, explain, type Workspace } from './workspace'

interface ChapterTreeProps {
  w: Workspace
  onChapter: () => void
  onVolume: (volume?: Volume) => void
  onCover: () => void
}

export function ChapterTree({ w, onChapter, onVolume, onCover }: ChapterTreeProps) {
  const project = w.project!
  const { book, chapters } = project
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const manager = useChapterManagement(w)
  const rename = useChapterRename(w, manager.actions)
  const treeId = useId()
  const { dailyGoal } = w.boot!.preferences
  const { todayWords } = w.boot!
  const { groups, count } = useMemo(() => {
    const groups = new Map<string, { chapter: Chapter; label: string }[]>()
    let ordinal = 0
    let count = 0
    for (const chapter of chapters) {
      if (chapter.deletedAt) continue
      const role = chapterRole(project, chapter)
      if (role === 'body') ordinal++
      const label = displayChapterTitle(chapter.title, Math.max(1, ordinal), role)
      const group = groups.get(chapter.volumeId) ?? []
      group.push({ chapter, label })
      groups.set(chapter.volumeId, group)
      count++
    }
    return { groups, count }
  }, [chapters, book.title])

  const toggleVolume = (volumeId: string) => setCollapsed(previous => {
    const next = new Set(previous)
    if (next.has(volumeId)) next.delete(volumeId)
    else next.add(volumeId)
    return next
  })

  const removeVolume = async (volume: Volume) => {
    if (await desktop.confirm('将分卷及其中章节一同移入回收站？之后可整卷恢复。')) {
      await w.mutate({ kind: 'trash-volume', volumeId: volume.id })
    }
  }

  const volumeActions = (volume: Volume) => [
    { label: '重命名分卷', run: () => onVolume(volume), disabled: w.busy },
    { label: '移入回收站', run: () => void removeVolume(volume), disabled: w.busy, danger: true },
  ]

  const openVolumeMenu = (event: MouseEvent<HTMLButtonElement>, volume: Volume) => {
    const rect = event.currentTarget.getBoundingClientRect()
    manager.volumeContext({
      preventDefault: () => event.preventDefault(),
      currentTarget: event.currentTarget,
      clientX: Math.max(8, rect.right - 220),
      clientY: rect.bottom + 4,
    }, volumeActions(volume))
  }

  const importManuscript = async () => {
    if (!await w.guard()) return
    try {
      const imported = await desktop.importText(book.id)
      if (!imported) return
      w.applyProject(imported)
      await w.refreshLibrary()
      w.notice('文稿已导入当前作品。')
    } catch (error) {
      w.notice(explain(error))
    }
  }

  return (
    <div className="wz-chapter-tree wz-writing-contents">
      {rename.tools}
      {manager.tools}
      <header className="chapter-tree-header">
        <div className="tree-book">
          <button type="button" className="tree-cover-button" aria-label="编辑作品封面" title="编辑作品封面" onClick={onCover}>
            <Cover title={book.title} author={book.author} cover={book.cover} form={book.shelf?.form} small />
            <span><Pencil size={11} />封面</span>
          </button>
          <div className="tree-book-info">
            <h3 title={book.title}>{book.title}</h3>
            <small>{book.volumes.filter(volume => !volume.deletedAt).length} 卷 · {count} 章</small>
          </div>
        </div>
        <div className="chapter-tree-actions">
          <Button primary onClick={onChapter} disabled={w.busy}><Plus size={15} />新建章节</Button>
          {manager.manageButton}
        </div>
        {manager.toolbar}
      </header>

      <div className="tree-scroll">
        {book.volumes.filter(volume => !volume.deletedAt).map(volume => {
          const entries = groups.get(volume.id) ?? []
          const open = !collapsed.has(volume.id)
          const listId = treeId + '-' + volume.id
          return (
            <section className="tree-volume" key={volume.id}>
              <div
                className="volume-heading"
                data-drop-target={manager.over === volume.id}
                onDragOver={event => manager.dragOver(event, volume.id)}
                onDrop={event => manager.drop(event, volume.id)}
                onContextMenu={event => manager.volumeContext(event, volumeActions(volume))}
              >
                <button type="button" onClick={() => toggleVolume(volume.id)} aria-expanded={open} aria-controls={listId}>
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span title={volume.title}>{volume.title}</span>
                  <small aria-label={entries.length + ' 章'}>{entries.length}</small>
                </button>
                <IconButton label={'分卷操作 ' + volume.title} aria-haspopup="menu" onClick={event => openVolumeMenu(event, volume)}>
                  <MoreHorizontal size={16} />
                </IconButton>
              </div>
              <div id={listId} className="volume-entries" hidden={!open}>
                {open && entries.map(({ chapter, label }) => {
                  const current = chapter.id === w.chapterId
                  const finalized = chapter.status === 'final'
                  return (
                    <div
                      className={'chapter-entry' + (current ? ' current' : '')}
                      key={chapter.id}
                      data-drop-target={manager.over === chapter.id}
                      onDragOver={event => manager.dragOver(event, chapter.id)}
                      onDrop={event => manager.drop(event, chapter.volumeId, chapter.id)}
                    >
                      {manager.managing && <input type="checkbox" aria-label={'选择章节 ' + chapter.title} checked={manager.ids.includes(chapter.id)} onChange={() => manager.toggle(chapter.id)} />}
                      <button
                        type="button"
                        draggable={!w.busy}
                        onDragStart={event => manager.dragStart(event, chapter.id)}
                        onDragEnd={() => manager.setOver('')}
                        data-chapter-id={chapter.id}
                        className={current ? 'chapter-row active' : 'chapter-row'}
                        aria-current={current ? 'page' : undefined}
                        title={label + ' · ' + rename.title}
                        onContextMenu={event => rename.context(event, chapter.id)}
                        onKeyDown={event => rename.keyboard(event, chapter.id)}
                        onClick={event => manager.click(event, chapter.id)}
                      >
                        <span>{label}</span>
                        <small className={finalized ? 'final' : ''}>{finalized ? '定稿' : '草稿'}</small>
                      </button>
                      <IconButton label={'重命名章节 ' + chapter.title} className="chapter-rename-trigger" disabled={w.busy} onClick={() => void rename.begin(chapter.id)}>
                        <Pencil size={13} />
                      </IconButton>
                    </div>
                  )
                })}
                {open && !entries.length && <p className="tree-empty">此卷暂无章节</p>}
              </div>
            </section>
          )
        })}
        <button className="add-volume" onClick={() => onVolume()} disabled={w.busy}><Plus size={15} />新建卷</button>
      </div>

      <footer className="tree-bottom">
        <div className="tree-tools">
          <button onClick={() => void w.go('trash')}><Trash2 size={14} />章节回收站</button>
          <button disabled={w.busy} onClick={() => void importManuscript()}><FileInput size={14} />导入文稿</button>
        </div>
        {dailyGoal > 0 && <div className="tree-goal">
          <p>今日新增 <span>{todayWords.toLocaleString()} / {dailyGoal.toLocaleString()} 字</span></p>
          <progress aria-label="今日写作目标" max={dailyGoal} value={Math.min(todayWords, dailyGoal)} />
        </div>}
      </footer>
    </div>
  )
}
