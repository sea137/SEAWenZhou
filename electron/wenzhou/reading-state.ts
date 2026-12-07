import fs from 'node:fs'
import path from 'node:path'
import { atomicJson } from './storage'
import type { ReadingPosition, ReadingState, ReadingCommand,ColorLabels } from '../../src/wenzhou/types'
import {validateReaderPreferences} from '../../src/wenzhou/reading-preferences'
import {annotationColors} from '../../src/wenzhou/knowledge-model'
import {validateSource} from './knowledge-storage'
function labels(value:ColorLabels){if(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([k,v])=>!Object.hasOwn(annotationColors,k)||typeof v!=='string'||v.length>24))throw Error('颜色用途名称无效。')}
const id=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
function position(value:ReadingPosition){if(!value||!id(value.chapterId)||!Number.isFinite(value.ratio)||value.ratio<0||value.ratio>1)throw new Error('阅读位置无效。');if(value.anchor){validateSource(value.anchor);if(value.anchor.chapterId!==value.chapterId||value.anchor.quote.length>80)throw Error('阅读锚点无效。')}if(value.anchorTop!==undefined&&(!Number.isFinite(value.anchorTop)||Math.abs(value.anchorTop)>10000))throw Error('阅读锚点位置无效。')}
/** Reading progress is personal state, separate from manuscript revisions and writing statistics. */
export class ReadingStore{
 constructor(private profile:string){}
 state(bookId:string,command?:ReadingCommand):ReadingState{
  if(!id(bookId))throw new Error('作品身份无效。')
  const file=path.join(this.profile,'reading',bookId+'.json')
  let state:ReadingState={bookmarks:[]}
  if(fs.existsSync(file)){if(fs.statSync(file).size>2_000_000)throw new Error('阅读记录过大。');state=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(state.bookmarks)||state.bookmarks.length>200)throw new Error('阅读记录格式无效。');if(state.position)position(state.position);if(state.preferences)validateReaderPreferences(state.preferences);if(state.colorLabels)labels(state.colorLabels);for(const mark of state.bookmarks){position(mark);if(!id(mark.id)||typeof mark.label!=='string'||mark.label.length>160||mark.note!==undefined&&(typeof mark.note!=='string'||mark.note.length>2000))throw new Error('书签记录损坏。')}}
  if(command){
   if(command.kind==='position'){position(command.position);state.position=command.position}
   else if(command.kind==='bookmark'){const b=command.bookmark;position(b);if(!id(b.id)||typeof b.label!=='string'||b.label.length>160||typeof b.createdAt!=='string'||b.createdAt.length>50||b.note!==undefined&&(typeof b.note!=='string'||b.note.length>2000))throw new Error('书签无效。');if(state.bookmarks.length>=200&&!state.bookmarks.some(x=>x.id===b.id))throw new Error('每部作品最多200个书签。');state.bookmarks=[b,...state.bookmarks.filter(x=>x.id!==b.id)]}
   else if(command.kind==='remove'){if(!id(command.id))throw new Error('书签身份无效。');state.bookmarks=state.bookmarks.filter(x=>x.id!==command.id)}
   else if(command.kind==='bookmark-edit'){if(!id(command.id)||typeof command.label!=='string'||!command.label.trim()||command.label.length>160||typeof command.note!=='string'||command.note.length>2000)throw Error('书签名称或备注无效。');const mark=state.bookmarks.find(b=>b.id===command.id);if(!mark)throw Error('书签已不存在。');mark.label=command.label.trim();mark.note=command.note}
   else if(command.kind==='preferences'){if(command.preferences===null)delete state.preferences;else{validateReaderPreferences(command.preferences);state.preferences=command.preferences}}
   else if(command.kind==='color-labels'){labels(command.labels);state.colorLabels=Object.fromEntries(Object.entries(command.labels).filter(([,v])=>v.trim()).map(([k,v])=>[k,v.trim()]))}
   else throw new Error('未知阅读操作。')
   atomicJson(file,state)
  }
  return state
 }
}
