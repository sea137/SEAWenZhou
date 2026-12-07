import { locateSource, type TextSource } from './knowledge-model'
import type { StoryExcerpt } from './story-analysis'
import { chapterLabel, type Chapter, type Project } from './types'

export interface StoryMaterial {
  id: string
  label: string
  body: string
}

const excerptLength = 1000
export function storyExcerpt(chapter: Chapter, title: string, terms: string[]): StoryExcerpt {
  const hits = terms.map(term => chapter.body.indexOf(term)).filter(at => at >= 0)
  const from = hits.length ? Math.max(0, Math.min(...hits) - 240) : 0
  return { chapterId: chapter.id, title: title.slice(0, 400), from, text: chapter.body.slice(from, from + excerptLength) }
}

export function earlierChapters(project: Project, currentId: string) {
  const at = project.chapters.findIndex(chapter => chapter.id === currentId)
  return at < 0 ? [] : project.chapters.slice(0, at).filter(chapter => !chapter.deletedAt)
}

export function storyRecommendations(project: Project, chapter: Chapter, focus: string) {
  const earlier = earlierChapters(project, chapter.id)
  const permitted = new Map([...earlier, chapter].map(item => [item.id, item.body]))
  const canUse = (source: TextSource | undefined) => !source || 'from' in locateSource(source, permitted.get(source.chapterId))
  const basis = [chapter.title, focus.slice(0, 20_000)].join('\n')
  const namesInFocus = (names: string[]) => names.filter(name => name.trim().length >= 2 && basis.includes(name.trim())).map(name => name.trim())

  const people = project.book.people.filter(person => !person.deletedAt && namesInFocus([person.name]).length)
  const dossiers = (project.book.knowledge ?? []).filter(item => !item.deletedAt && ['人物', '地点'].includes(item.category)
    && namesInFocus([item.title, ...item.aliases]).length && canUse(item.source))
  const terms = [...new Set([...people.flatMap(person => namesInFocus([person.name])),
    ...dossiers.flatMap(item => namesInFocus([item.title, ...item.aliases]))])].slice(0, 12)

  const material: StoryMaterial[] = [
    ...dossiers.slice(0, 6).map(item => ({
      id: item.id, label: item.category + ' · ' + item.title,
      body: [item.body.slice(0, 1100), ...(item.facts ?? []).filter(fact => !fact.deletedAt && canUse(fact.source))
        .slice(0, 8).map(fact => fact.label + ' · ' + fact.value)].filter(Boolean).join('\n').slice(0, 1400),
    })),
    ...people.slice(0, 6).map(person => ({
      id: person.id, label: '人物档案 · ' + person.name,
      body: [person.role, person.identity, person.goal, person.confirmed].filter(Boolean).join(' · ').slice(0, 1400),
    })),
  ].filter(item => item.body.trim())

  const previousFinal = new Map(earlier.filter(item => item.status === 'final').map((item, order) => [item.id, { item, order }]))
  const recorded = new Set<string>()
  const saved = (project.book.storyRecords ?? []).filter(entry => !entry.deletedAt && previousFinal.has(entry.source.chapterId))
    .reverse().sort((a, b) => previousFinal.get(b.source.chapterId)!.order - previousFinal.get(a.source.chapterId)!.order)
  for (const entry of saved) {
    const chapter = previousFinal.get(entry.source.chapterId)!.item
    const key = entry.kind === 'summary' ? chapter.id : entry.kind + ':' + entry.subject
    if (recorded.has(key) || !canUse(entry.source)) continue
    recorded.add(key)
    if (material.length >= 16) break
    if (entry.kind !== 'summary' && entry.state !== 'open' && !namesInFocus([entry.subject]).length) continue
    const label = entry.kind === 'summary' ? '定稿摘要' : entry.kind === 'character' ? '人物变化' : entry.state === 'open' ? '待回收伏笔' : '已回收伏笔'
    material.push({ id: entry.id, label: label + ' · ' + entry.subject + ' · ' + chapter.title, body: entry.detail })
  }

  const candidates = earlier.slice(-24).reverse().filter(item => item.body.trim())
    .map(item => ({ item, score: terms.filter(term => item.body.includes(term)).length }))
    .sort((a, b) => b.score - a.score).slice(0, 4)
  const excerpts = candidates.map(({ item }) => storyExcerpt(item, chapterLabel(project, item), terms))
  return { material, excerpts, terms }
}

export function formatStoryMaterials(items: StoryMaterial[]) {
  return items.map(item => item.label + '\n' + item.body)
}
