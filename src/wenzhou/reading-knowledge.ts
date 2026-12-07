import type {Project} from './types'
import {locateSource,textSource,type KnowledgeFact,type KnowledgeItem} from './knowledge-model'
import {activeFacts} from './knowledge-facts'
import {safeChapterText,sourceVisible,type ReadingScope} from './reading-safety'
export interface ReadingFactCard {id:string;name:string;named:boolean;facts:KnowledgeFact[]}
/** A projection deliberately omits author titles, notes, images, tags, aliases, and unrevealed facts. */
export function readingFactCards(project:Project,scope:ReadingScope):ReadingFactCard[]{
 if(scope.bookId!==project.book.id)return[]
 const nameCache=new Map<string,boolean>(),knownTexts=project.chapters.flatMap(c=>{const text=safeChapterText(project,c.id,scope);return text===null?[]:[text]})
 const knownName=(item:KnowledgeItem)=>{const name=item.readingName?.trim();if(!name)return null;if(!nameCache.has(name))nameCache.set(name,knownTexts.some(text=>text.includes(name)));return nameCache.get(name)?name:null}
 return(project.book.knowledge||[]).filter(i=>!i.deletedAt).flatMap(item=>{
  const facts=activeFacts(item).filter(f=>!scope.protected||f.visibility==='source'&&sourceVisible(project,f.source,scope))
  if(!facts.length)return[]
  const name=scope.protected?knownName(item):item.title
  const projected=scope.protected?facts.map(f=>{const c=project.chapters.find(c=>c.id===f.source?.chapterId),p=f.source?locateSource(f.source,c?.body):null,visible=c?safeChapterText(project,c.id,scope):null;return c&&p&&'from'in p&&visible!==null?{...f,source:textSource(c.id,visible,p.from,p.to)}:f}):facts
  return[{id:item.id,name:name||'已读资料',named:Boolean(name),facts:projected}]
 })
}
