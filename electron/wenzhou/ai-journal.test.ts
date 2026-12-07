import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiJobStart } from '../../src/wenzhou/ai-writing-model'
import type { AiResult } from '../../src/wenzhou/types'
import { AiJournal } from './ai-journal'

let directory: string
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wenzhou-ai-journal-')) })
afterEach(() => {
  if (path.dirname(directory) === path.resolve(os.tmpdir()) && path.basename(directory).startsWith('wenzhou-ai-journal-')) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

function fixture() {
  const connectionId = randomUUID()
  let finish!: (value: AiResult) => void
  const result = new Promise<AiResult>(resolve => { finish = resolve })
  const ai = {
    list: () => [{ id: connectionId, model: 'mock-model', name: '本机验收', provider: 'custom' as const, baseUrl: 'http://127.0.0.1/v1', maxTokens: 1024, hasKey: true }],
    generate: vi.fn(() => result),
    cancel: vi.fn(),
  }
  const notify = vi.fn()
  const journal = new AiJournal(directory, ai, notify)
  const input: AiJobStart = {
    bookId: randomUUID(), chapterId: randomUUID(), chapterTitle: '渡口', connectionId,
    task: '润色', instruction: '保留视角', context: '附带的资料',
    source: { from: 0, to: 4, text: '风过渡口', fingerprint: 'a'.repeat(64) },
  }
  return { journal, ai, input, finish, notify }
}

describe('写作生成记录', () => {
  it('按作品保存完整建议，只加载列表摘要，重启后可回看', async () => {
    const { journal, ai, input, finish } = fixture()
    const started = journal.start(input)
    expect(started.status).toBe('running')
    expect(journal.list(randomUUID()).jobs).toEqual([])
    expect(() => journal.start(input)).toThrow('本章已有生成任务')
    expect(ai.generate).toHaveBeenCalledWith(expect.objectContaining({ context: '附带的资料', text: '风过渡口' }))
    finish({ text: '晚风穿过渡口。', model: '本地模型', truncated: true })
    await vi.waitFor(() => expect(journal.list(input.bookId).jobs[0].status).toBe('ready'))

    const reopened = new AiJournal(directory, ai, () => {})
    expect(reopened.list(input.bookId).jobs[0]).not.toHaveProperty('result')
    expect(reopened.get(input.bookId, started.id)).toMatchObject({ source: input.source, result: '晚风穿过渡口。', truncated: true })
    expect(reopened.get(input.bookId, started.id)).not.toHaveProperty('context')
    expect(reopened.markApplied(input.bookId, started.id).status).toBe('applied')

    reopened.remove(input.bookId, started.id)
    expect(reopened.list(input.bookId).jobs).toEqual([])
    expect(fs.readdirSync(path.join(directory, input.bookId))).toEqual([])
  })

  it('停止或关窗后的响应不会覆盖任务的终态', async () => {
    const { journal, ai, input, finish } = fixture()
    const first = journal.start(input)
    journal.stop(randomUUID(), first.id)
    expect(ai.cancel).not.toHaveBeenCalled()
    journal.stop(input.bookId, first.id)
    finish({ text: '停止后到达的文本', model: 'mock-model', truncated: false })
    await vi.waitFor(() => expect(journal.get(input.bookId, first.id).status).toBe('cancelled'))
    expect(journal.get(input.bookId, first.id)).not.toHaveProperty('result')

    const another = fixture()
    const running = another.journal.start(another.input)
    another.journal.interrupt()
    another.finish({ text: '关窗后到达的文本', model: 'mock-model', truncated: false })
    await Promise.resolve()
    expect(another.journal.get(another.input.bookId, running.id).status).toBe('interrupted')
  })

  it('崩溃留下的运行记录按中断恢复，并校验作品与记录标识', () => {
    const { journal, ai, input } = fixture()
    const started = journal.start(input)
    const reopened = new AiJournal(directory, ai, () => {})
    expect(reopened.get(input.bookId, started.id).status).toBe('interrupted')
    expect(() => reopened.get(randomUUID(), started.id)).toThrow('找不到')
    expect(() => reopened.get(input.bookId, '../foo')).toThrow('标识无效')
    expect(() => reopened.list('../another-book')).toThrow('作品标识无效')
  })

  it('保存失败时保留内存中的结果，磁盘恢复后可以重试保存', async () => {
    const { journal, ai, input, finish } = fixture()
    const started = journal.start(input)
    const obstruction = path.join(directory, input.bookId, started.id + '.json.previous')
    fs.mkdirSync(obstruction)
    finish({ text: '写入失败时仍可复制。', model: 'mock-model', truncated: false })
    await vi.waitFor(() => expect(journal.get(input.bookId, started.id).storageError).toContain('暂未写入'))
    expect(journal.get(input.bookId, started.id).result).toBe('写入失败时仍可复制。')
    fs.rmdirSync(obstruction)
    expect(journal.retrySave(input.bookId, started.id).storageError).toBeUndefined()
    expect(new AiJournal(directory, ai, () => {}).get(input.bookId, started.id).result).toBe('写入失败时仍可复制。')
  })
})
