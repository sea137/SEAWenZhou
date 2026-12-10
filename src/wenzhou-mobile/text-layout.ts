import type { CSSProperties } from 'react'

export type Theme = 'paper' | 'sepia' | 'night'
export interface TextLayout {
  font: number
  face: 'serif' | 'sans'
  height: number
  margin: number
}
export interface ReadingLayout extends TextLayout {
  mode: 'auto' | 'prose' | 'lines'
  gap: number
}
export interface Preferences extends ReadingLayout { theme: Theme; flip: boolean }

export const readingDefaults: ReadingLayout = { font: 20, face: 'serif', height: 1.76, margin: 20, gap: .5, mode: 'auto' }
export const writingDefaults: TextLayout = { font: 18, face: 'sans', height: 1.67, margin: 18 }

export function textLayout(value: unknown, defaults: TextLayout): TextLayout {
  const item = value as Partial<TextLayout> | undefined
  const within = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback
  return {
    font: within(item?.font, 15, 32, defaults.font),
    face: item?.face === 'serif' || item?.face === 'sans' ? item.face : defaults.face,
    height: within(item?.height, 1.35, 2.3, defaults.height),
    margin: within(item?.margin, 12, 40, defaults.margin),
  }
}
export function readingPreferences(value: unknown): Preferences {
  const item = value as Partial<Preferences> | undefined
  return {
    ...textLayout(value, readingDefaults), theme: item?.theme === 'night' || item?.theme === 'sepia' ? item.theme : 'paper',
    mode: item?.mode === 'prose' || item?.mode === 'lines' ? item.mode : 'auto',
    gap: typeof item?.gap === 'number' && item.gap >= .2 && item.gap <= 1.2 ? item.gap : readingDefaults.gap,
    flip: item?.flip === true,
  }
}

export function textStyle(layout: TextLayout): CSSProperties {
  return {
    '--text-font': layout.face === 'serif' ? '"Noto Serif CJK SC", "Songti SC", SimSun, serif' : 'system-ui, "Noto Sans CJK SC", sans-serif',
    '--text-size': layout.font + 'px', '--text-line': layout.height, '--text-inset': layout.margin + 'px',
  } as CSSProperties
}

export interface ReadingRow { from: number; text: string; lines: boolean; blankBefore: boolean; continuation: boolean }
function looksLikeLines(rows: ReadingRow[]) {
  if (rows.length < 4) return false
  const short = rows.filter(row => row.text.trim().length <= 25 && !row.continuation).length
  const dialogue = rows.filter(row => /^[\s　]*[「『“"—]/.test(row.text)).length
  return short >= Math.ceil(rows.length * .8) && dialogue < rows.length / 2
}

export function readingRows(body: string, from: number, to: number, mode: ReadingLayout['mode']) {
  const output: ReadingRow[] = []
  let section: ReadingRow[] = []
  let at = from
  let blankBefore = false
  let continuation = from > 0 && body[from - 1] !== '\n'
  const finish = () => {
    const lines = mode === 'lines' || (mode === 'auto' && looksLikeLines(section))
    output.push(...section.map(row => ({ ...row, lines })))
    section = []
  }
  while (at < to) {
    const newline = body.indexOf('\n', at)
    const stop = Math.min(to, at + 1600, newline === -1 ? to : newline)
    const text = body.slice(at, stop)
    if (text.trim()) {
      section.push({ text, from: at, blankBefore, continuation, lines: false })
      blankBefore = false
    } else if (stop === newline) {
      finish()
      blankBefore = true
    }
    continuation = stop !== newline
    at = stop === newline ? stop + 1 : stop
  }
  finish()
  return output
}
