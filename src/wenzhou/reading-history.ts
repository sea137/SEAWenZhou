import type {ReadingPosition} from './types'
const same=(a:ReadingPosition,b:ReadingPosition)=>a.chapterId===b.chapterId&&(a.anchor&&b.anchor?a.anchor.from===b.anchor.from:Math.abs(a.ratio-b.ratio)<.001)
export function pushReadingHistory(history:ReadingPosition[],position:ReadingPosition){return history.at(-1)&&same(history.at(-1)!,position)?history:[...history,structuredClone(position)].slice(-30)}
