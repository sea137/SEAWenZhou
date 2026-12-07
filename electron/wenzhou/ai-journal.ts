import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AiJournalEvent, AiJobPage, AiJobRecord, AiJobStart, AiJobStatus, AiJobSummary } from '../../src/wenzhou/ai-writing-model'
import { formatStoryContext, isStoryTask, parseStoryAnalysis, reviewDecisions, type ReviewDecision, type StoryAnalysis, type StoryExcerpt } from '../../src/wenzhou/story-analysis'
import type { AiResult } from '../../src/wenzhou/types'
import type { WritingAi } from './ai'
import { atomicJson } from './storage'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const jobId = /^\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const tasks = ['润色', '校对', '续写', '扩写', '构思', '章节草稿']
const textWithin = (value: unknown, maximum: number): value is string => typeof value === 'string' && value.length <= maximum
const summary = ({ source, instruction, result, analysis, ...entry }: AiJobRecord): AiJobSummary => entry
const time = () => new Date().toISOString()

export class AiJournal {
  private active = new Map<string, { record: AiJobRecord; cancelled: boolean }>()
  // A failed disk write must leave the completed suggestion accessible while the app is open.
  private unsaved = new Map<string, AiJobRecord>()

  constructor(
    private root: string,
    private ai: Pick<WritingAi, 'list' | 'generate' | 'cancel'>,
    private notify: (event: AiJournalEvent) => void,
  ) {}

  private directory(bookId: string) {
    if (typeof bookId !== 'string' || !uuid.test(bookId)) throw new Error('作品标识无效。')
    return path.join(this.root, bookId)
  }

  private file(bookId: string, id: string) {
    if (typeof id !== 'string' || !jobId.test(id)) throw new Error('生成记录标识无效。')
    return path.join(this.directory(bookId), id + '.json')
  }

  get(bookId: string, id: string): AiJobRecord {
    const file = this.file(bookId, id)
    const override = this.unsaved.get(id)
    if (override?.bookId === bookId) return override
    const live = this.active.get(id)?.record
    if (live?.bookId === bookId) return live
    let record: AiJobRecord
    try {
      if (fs.statSync(file).size > 4_000_000) throw new Error('生成记录过大。')
      record = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (record.id !== id || record.bookId !== bookId) throw new Error('生成记录标识不一致。')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('找不到这条生成记录。')
      throw new Error('这条生成记录无法读取。文件仍保存在本机。')
    }
    return record.status === 'running'
      ? { ...record, status: 'interrupted', error: '上一次运行已结束，可以用当前正文重新发起。' }
      : record
  }

  list(bookId: string, before?: string): AiJobPage {
    const folder = this.directory(bookId)
    if (before !== undefined && (typeof before !== 'string' || !jobId.test(before))) throw new Error('记录分页无效。')
    const ids = new Set<string>()
    if (fs.existsSync(folder)) {
      for (const file of fs.readdirSync(folder)) {
        const id = file.slice(0, -5)
        if (file.endsWith('.json') && jobId.test(id)) ids.add(id)
      }
    }
    for (const record of this.unsaved.values()) if (record.bookId === bookId) ids.add(record.id)
    const all = [...ids].filter(id => !before || id < before).sort().reverse()
    const page = all.slice(0, 30)
    const jobs = page.map(id => {
      try {
        return summary(this.get(bookId, id))
      } catch (error) {
        const createdAt = new Date(Number(id.slice(0, 13))).toISOString()
        return {
          id, bookId, chapterId: '', chapterTitle: '生成记录', task: '润色' as const, connectionId: '',
          model: '', status: 'failed' as const, createdAt, updatedAt: createdAt,
          error: (error as Error).message,
        }
      }
    })
    if (!before) {
      for (const { record } of this.active.values()) {
        if (record.bookId === bookId && !jobs.some(job => job.id === record.id)) jobs.push(summary(record))
      }
    }
    return { jobs, next: all.length > page.length ? page.at(-1) : undefined }
  }

  start(input: AiJobStart): AiJobSummary {
    if (!input || !uuid.test(input.chapterId) || !uuid.test(input.connectionId) || (!tasks.includes(input.task) && !isStoryTask(input.task))) {
      throw new Error('写作任务无效。')
    }
    const { source } = input
    const references = input.references ?? []
    if (!Array.isArray(references) || references.length > 12
      || references.some(entry => !entry || !uuid.test(entry.chapterId) || entry.chapterId === input.chapterId
        || !Number.isSafeInteger(entry.from) || entry.from < 0 || !textWithin(entry.title, 400) || !textWithin(entry.text, 2_000) || !entry.text.trim())
      || (references.length > 0 && input.task !== '章节审稿')) throw new Error('较早章节的附带原文无效。')
    if (!source || !Number.isSafeInteger(source.from) || !Number.isSafeInteger(source.to)
      || source.from < 0 || source.to > 10_000_000 || source.to < source.from
      || !textWithin(source.text, 20_000) || source.text.length !== source.to - source.from
      || typeof source.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(source.fingerprint)
      || !textWithin(input.instruction, 4_000) || !textWithin(input.context, 40_000)
      || !textWithin(input.chapterTitle, 400)) throw new Error('选文或附带资料超出生成范围。')
    if (!source.text.trim() && !['续写', '构思', '章节草稿'].includes(input.task)) throw new Error('请先选中要处理的正文。')
    if (input.task === '章节草稿' && (!input.context.trim() || source.from !== source.to)) throw new Error('请先在本章大纲中添加场景或备忘。')
    if ([...this.active.values()].some(({ record }) => record.bookId === input.bookId && record.chapterId === input.chapterId)) {
      throw new Error('本章已有生成任务，可在生成记录中查看或停止。')
    }
    const connection = this.ai.list().find(candidate => candidate.id === input.connectionId)
    if (!connection?.model) throw new Error('请先在 AI 设置里填写模型。')

    const context = formatStoryContext(input.context, references)
    if (context.length > 40_000) throw new Error('附带资料超过 40,000 个字符，请减少引用。')
    const id = Date.now() + '-' + randomUUID()
    const createdAt = time()
    const record: AiJobRecord = {
      id, bookId: input.bookId, chapterId: input.chapterId, chapterTitle: input.chapterTitle,
      task: input.task, connectionId: input.connectionId, model: connection.model,
      source: { from: source.from, to: source.to, text: source.text, fingerprint: source.fingerprint },
      instruction: input.instruction, status: 'running', createdAt, updatedAt: createdAt,
    }
    atomicJson(this.file(record.bookId, id), record)
    const execution = { record, cancelled: false }
    this.active.set(id, execution)
    void this.run(execution, context, references)
    return summary(record)
  }

  private async run(execution: { record: AiJobRecord; cancelled: boolean }, context: string, references: StoryExcerpt[]) {
    const { record } = execution
    let result: AiResult | undefined
    let analysis: StoryAnalysis | undefined
    let error: string | undefined
    try {
      result = await this.ai.generate({
        requestId: record.id, connectionId: record.connectionId, task: record.task,
        instruction: record.instruction, text: record.source.text, context,
      })
      if (!execution.cancelled && isStoryTask(record.task)) {
        analysis = parseStoryAnalysis(record.task, result.text, {
          chapterId: record.chapterId, title: record.chapterTitle, from: record.source.from, text: record.source.text,
        }, references, randomUUID)
      }
    } catch (failure) {
      result = undefined
      error = failure instanceof Error ? failure.message : '生成失败，请重试。'
    }
    if (!this.active.delete(record.id)) return
    const noActions = analysis?.kind === 'review' ? !analysis.issues.length : analysis?.kind === 'records' && !analysis.entries.length
    const status: AiJobStatus = execution.cancelled ? 'cancelled' : result ? (noActions ? 'applied' : 'ready') : 'failed'
    this.persist({
      ...record, status, updatedAt: time(),
      ...((status === 'ready' || status === 'applied') && result
        ? { ...(analysis ? { analysis } : { result: result.text }), model: result.model.slice(0, 160), truncated: result.truncated } : {}),
      ...(status === 'failed' ? { error } : {}),
    })
  }

  private persist(record: AiJobRecord): AiJobSummary {
    const { storageError: _previous, ...clean } = record
    let saved = clean as AiJobRecord
    try {
      atomicJson(this.file(record.bookId, record.id), clean)
      this.unsaved.delete(record.id)
    } catch {
      saved = { ...clean, storageError: '记录暂未写入本机。可重试保存，或复制建议后再关闭程序。' }
      this.unsaved.set(record.id, saved)
    }
    const item = summary(saved)
    this.notify({ kind: 'change', job: item })
    return item
  }

  stop(bookId: string, id: string) {
    const execution = this.active.get(id)
    if (!execution || execution.record.bookId !== bookId) return
    execution.cancelled = true
    this.ai.cancel(id)
  }

  interrupt() {
    for (const [id, { record }] of this.active) {
      this.active.delete(id)
      this.ai.cancel(id)
      this.persist({ ...record, status: 'interrupted', updatedAt: time(), error: '应用已关闭，可重新发起任务。' })
    }
  }

  markApplied(bookId: string, id: string) {
    const record = this.get(bookId, id)
    if (record.status !== 'ready') throw new Error('这条建议当前无法标记为已采纳。')
    return this.persist({ ...record, status: 'applied', updatedAt: time() })
  }

  decideReview(bookId: string, id: string, issueId: string, decision: ReviewDecision) {
    const record = this.get(bookId, id)
    if (record.analysis?.kind !== 'review' || !reviewDecisions.includes(decision)
      || !record.analysis.issues.some(issue => issue.id === issueId)) throw new Error('找不到此审稿问题。')
    const issues = record.analysis.issues.map(issue => issue.id === issueId ? { ...issue, decision } : issue)
    return this.persist({ ...record, analysis: { kind: 'review', issues }, status: issues.some(issue => issue.decision === 'pending') ? 'ready' : 'applied', updatedAt: time() })
  }

  retrySave(bookId: string, id: string) {
    return this.persist(this.get(bookId, id))
  }

  remove(bookId: string, id: string) {
    if (this.active.get(id)?.record.bookId === bookId) throw new Error('请先停止此任务。')
    const file = this.file(bookId, id)
    fs.rmSync(file + '.previous', { force: true })
    fs.rmSync(file, { force: true })
    if (this.unsaved.get(id)?.bookId === bookId) this.unsaved.delete(id)
    this.notify({ kind: 'remove', bookId, id })
  }
}
