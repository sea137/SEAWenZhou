import {locateSource,type TextSource} from './knowledge-model'
import type {Project,ReadingPosition} from './types'
export interface ReadingScope {bookId:string;chapterId:string;from:number;protected:boolean}
export function readingScope(project:Project,position:ReadingPosition|undefined,chapterId:string,protectedMode=true):ReadingScope{
 const c=project.chapters.find(c=>c.id===chapterId&&!c.deletedAt)
 const anchor=position?.chapterId===chapterId&&position.anchor&&c?locateSource(position.anchor,c.body):undefined
 return{bookId:project.book.id,chapterId,from:position?.chapterId===chapterId&&position.ratio>=.9999?c?.body.length||0:anchor&&'from'in anchor?anchor.from:0,protected:protectedMode}
}
export function safeChapterText(project:Project,chapterId:string,scope:ReadingScope):string|null{
 const chapters=project.chapters.filter(c=>!c.deletedAt),index=chapters.findIndex(c=>c.id===chapterId),limit=chapters.findIndex(c=>c.id===scope.chapterId)
 if(scope.bookId!==project.book.id||index<0||limit<0)return null
 if(!scope.protected)return chapters[index].body
 return index<limit?chapters[index].body:index===limit?chapters[index].body.slice(0,Math.max(0,scope.from)):null
}
export function sourceVisible(project:Project,source:TextSource|undefined,scope:ReadingScope):boolean{
 if(!source)return false
 const body=safeChapterText(project,source.chapterId,scope)
 if(body===null)return false
 // Validate against the full manuscript first; no matching a different repeated phrase in its prefix.
 const chapter=project.chapters.find(c=>c.id===source.chapterId&&!c.deletedAt),position=locateSource(source,chapter?.body)
 return 'from'in position&&position.to<=body.length
}
