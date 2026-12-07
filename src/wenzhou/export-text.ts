import type { Project, ExportOptions } from './types'
export function renderExport(project: Project, options: ExportOptions): string {
  const selected = project.chapters.filter(c => !c.deletedAt && options.chapterIds.includes(c.id) && (options.version !== 'final' || c.status === 'final'))
  if (!selected.length) throw new Error('没有符合条件的章节，请调整选择或内容版本。')
  const parts: string[] = []
  if (options.titles) parts.push((options.format === 'md' ? '# ' : '') + project.book.title, project.book.author)
  if (options.description && project.book.description) parts.push(project.book.description)
  let previousVolume = ''
  for (const chapter of selected) {
    if (options.titles) {
      if (chapter.volumeId !== previousVolume) parts.push((options.format === 'md' ? '## ' : '') + project.book.volumes.find(v => v.id === chapter.volumeId)!.title)
      const index = project.chapters.filter(c => !c.deletedAt).findIndex(c => c.id === chapter.id) + 1
      parts.push((options.format === 'md' ? '### ' : '') + `第${index}章 ${chapter.title}`)
    }
    previousVolume = chapter.volumeId
    parts.push(options.indent ? chapter.body.split('\n').map(line => line.trim() ? '　　' + line.replace(/^[　 \t]+/, '') : '').join('\n') : chapter.body)
  }
  return parts.filter(Boolean).join('\n\n') + '\n'
}
