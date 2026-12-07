import type { Chapter, Project } from './types'
import type { StoryAnalysis, StoryExcerpt, StoryTask } from './story-analysis'

export const writingTasks = ['润色', '校对', '续写', '扩写', '构思'] as const
export type WritingTask = (typeof writingTasks)[number] | '章节草稿' | StoryTask

export const taskInstructions: Record<WritingTask, string> = {
  润色: '保留原意、叙述视角和我的文风，让表达更自然。',
  校对: '只修正错字、病句和标点，尽量保留原句。',
  续写: '接着光标处续写一小段，延续叙述视角、情节与语气。',
  扩写: '补充细节与画面感，保留重要事实与人物设定。',
  构思: '给出两到三个简短的情节方向，说明各自会如何推进冲突。',
  章节审稿: '检查人物前后行为、时间线和设定的一致性。指出值得核对的问题，并给出可选改法。',
  定稿整理: '整理发来的定稿片段中发生的事情、人物变化和伏笔。标明未回收和已回收的伏笔。',
  章节草稿: '根据场景顺序写本章草稿，遵循各场景的视角、地点、时间、冲突与转折。只返回正文。',
}

export interface WritingSelection {
  chapterId: string
  from: number
  to: number
  body: string
}
export interface WritingSource {
  from: number
  to: number
  text: string
  fingerprint: string
}
export interface AiJobStart {
  bookId: string
  chapterId: string
  chapterTitle: string
  task: WritingTask
  connectionId: string
  instruction: string
  context: string
  source: WritingSource
  references?: StoryExcerpt[]
}
export type AiJobStatus = 'running' | 'ready' | 'applied' | 'failed' | 'cancelled' | 'interrupted'
export const jobLabels: Record<AiJobStatus, string> = {
  running: '生成中', ready: '待采纳', applied: '已采纳', failed: '失败', cancelled: '已停止', interrupted: '已中断',
}
export interface AiJobSummary {
  id: string
  bookId: string
  chapterId: string
  chapterTitle: string
  task: WritingTask
  connectionId: string
  model: string
  status: AiJobStatus
  createdAt: string
  updatedAt: string
  truncated?: boolean
  error?: string
  storageError?: string
}
export interface AiJobRecord extends AiJobSummary {
  source: WritingSource
  instruction: string
  result?: string
  analysis?: StoryAnalysis
}
export interface AiJobPage {
  jobs: AiJobSummary[]
  next?: string
}
export type AiJournalEvent =
  | { kind: 'change'; job: AiJobSummary }
  | { kind: 'remove'; bookId: string; id: string }

export async function writingFingerprint(body: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function chapterOutlineContext(project: Project, chapter: Chapter): string {
  const scenes = project.book.scenes.filter(scene => !scene.deletedAt && scene.chapterId === chapter.id)
  const parts: string[] = []
  for (const scene of scenes) {
    const fields = [
      ['概要', scene.summary], ['视角', scene.pov], ['地点', scene.place],
      ['时间', scene.time], ['冲突与转折', scene.conflict],
    ].filter(([, value]) => value.trim())
    if (!scene.title.trim() && !fields.length) continue
    parts.push([('场景 ' + (parts.length + 1) + ' · ' + scene.title.trim()), ...fields.map(([name, value]) => name + '：' + value.trim())].join('\n'))
  }
  if (!parts.length && !chapter.notes.trim()) return ''
  return ['章节 · ' + chapter.title, parts.join('\n\n'), chapter.notes.trim() && '本章备忘\n' + chapter.notes.trim()].filter(Boolean).join('\n\n').slice(0, 12_000)
}
