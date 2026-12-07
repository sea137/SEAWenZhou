import { useMemo, useState } from 'react'
import { Button } from './ui'
import { chapterLabel, type Chapter, type Project } from './types'
import { earlierChapters, storyExcerpt, storyRecommendations, type StoryMaterial } from './story-references'
import type { StoryExcerpt } from './story-analysis'

const sameExcerpt = (left: StoryExcerpt, right: StoryExcerpt) => left.chapterId === right.chapterId && left.from === right.from && left.text === right.text

export function StoryContext({ project, chapter, focus, review, disabled, material, excerpts, setMaterial, setExcerpts }: {
  project: Project
  chapter: Chapter
  focus: string
  review: boolean
  disabled: boolean
  material: StoryMaterial[]
  excerpts: StoryExcerpt[]
  setMaterial: (items: StoryMaterial[]) => void
  setExcerpts: (items: StoryExcerpt[]) => void
}) {
  const recommended = useMemo(() => storyRecommendations(project, chapter, focus), [project, chapter, focus])
  const earlier = useMemo(() => earlierChapters(project, chapter.id), [project, chapter.id])
  const [chapterId, setChapterId] = useState('')
  const [query, setQuery] = useState('')
  const source = earlier.find(ch => ch.id === chapterId)
  const match = query.trim()
  const manual = source && source.body.trim() && (!match || source.body.includes(match))
    ? storyExcerpt(source, chapterLabel(project, source), match ? [match] : recommended.terms) : undefined
  const options = [...recommended.excerpts]
  if (manual && !options.some(value => sameExcerpt(value, manual))) options.push(manual)
  for (const entry of excerpts) if (!options.some(value => sameExcerpt(value, entry))) options.push(entry)

  return <div className="story-material">
    <p className="muted">在本机推荐。勾选的资料会随本次请求发送，可先展开核对原文。</p>
    {(recommended.material.length > 0 || material.length > 0) && <section aria-label="资料和定稿记录">
      <strong>资料与定稿记录</strong>
      {[...recommended.material, ...material.filter(item => !recommended.material.some(option => option.id === item.id))].map(item => {
        const checked = material.some(value => value.id === item.id)
        return <div className="story-context-row" key={item.id}>
          <label><input type="checkbox" disabled={disabled} checked={checked} onChange={() => setMaterial(checked ? material.filter(value => value.id !== item.id) : [...material, item])} />{item.label}</label>
          <details><summary>预览资料</summary><p>{item.body}</p></details>
        </div>
      })}
    </section>}
    <section aria-label="早期原文">
      <strong>{review ? '可作为审稿证据的早期原文' : '较早章节原文'}</strong>
      {earlier.length ? <>
        <select aria-label="选择较早章节" disabled={disabled} value={chapterId} onChange={event => { setChapterId(event.target.value); setQuery('') }}>
          <option value="">选择较早章节…</option>
          {earlier.map(item => <option key={item.id} value={item.id}>{item.title || '无标题'}</option>)}
        </select>
        {source && <input type="search" aria-label="定位较早章节原文" placeholder="输入原文片段，定位附近内容" value={query} maxLength={160} disabled={disabled} onChange={event => setQuery(event.target.value)} />}
        {source && match && !manual && <p className="muted">该章节没有匹配的原文。</p>}
        {options.map(entry => {
          const checked = excerpts.some(value => sameExcerpt(value, entry))
          return <div className="story-context-row" key={entry.chapterId + ':' + entry.from}>
            <label><input type="checkbox" checked={checked} disabled={disabled || (!checked && excerpts.length >= 12)} onChange={() => setExcerpts(checked ? excerpts.filter(value => !sameExcerpt(value, entry)) : [...excerpts, entry])} />{entry.title} · {entry.from + 1}–{entry.from + entry.text.length} 字符</label>
            <details><summary>预览原文</summary><p>{entry.text}</p></details>
          </div>
        })}
      </> : <p className="muted">本章前面没有可引用的章节。</p>}
    </section>
    {(excerpts.length > 0 || material.length > 0) && <Button disabled={disabled} onClick={() => { setMaterial([]); setExcerpts([]) }}>清空所选资料</Button>}
  </div>
}
