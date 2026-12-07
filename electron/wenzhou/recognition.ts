import {countWords} from '../../src/wenzhou/types'
import {randomUUID} from 'node:crypto'
import type {Book,Chapter} from '../../src/wenzhou/types'
import {parseRecognition,type RecognitionCandidate} from '../../src/wenzhou/recognition-model'
/** One reviewed batch, validated before the existing atomic metadata save. Manuscripts are never edited. */
export function acceptRecognition(book:Book,chapters:Chapter[],chapterId:string,body:string,input:RecognitionCandidate[],options={maxChars:20000,tag:'AI识别·已采纳'}){
 const chapter=chapters.find(c=>c.id===chapterId&&!c.deletedAt)
 if(!chapter||typeof body!=='string'||body.length>options.maxChars||chapter.body!==body)throw Error('正文已变化，旧识别结果未采纳，请重新识别。')
 if(!Array.isArray(input)||input.length<1||input.length>80)throw Error('请选择1至80条候选。')
 const checked=parseRecognition(JSON.stringify({candidates:input}),chapterId,body)
 if(checked.rejected.length||checked.candidates.length!==input.length)throw Error('候选原文证据或字段无效，整批尚未写入。')
 const stamp=new Date().toISOString(),names=new Map<string,string>()
 for(const p of book.people.filter(p=>!p.deletedAt)){if(names.has(p.name))throw Error('存在同名人物，请先在人物库区分后再采纳。');names.set(p.name,p.id)}
 for(const c of checked.candidates.filter(c=>c.type==='person'))if(!names.has(c.name)){const id=randomUUID();book.people.push({id,name:c.name,role:'',age:'',identity:'',goal:'',conflict:'',habits:'',confirmed:c.description,tentative:'',relations:''});names.set(c.name,id)}
 for(const c of checked.candidates){
  if(c.type==='relationship'){
   const from=names.get(c.fromName!),to=names.get(c.toName!);if(!from||!to)throw Error('关系“'+c.name+'”的两端人物未确认。请同时选择对应人物候选，或先创建人物档案。')
   book.relationships??=[];if(!book.relationships.some(r=>!r.deletedAt&&r.from===from&&r.to===to&&r.label===c.name))book.relationships.push({id:randomUUID(),from,to,label:c.name,kind:c.kind!,direction:'forward',notes:c.description+'\n原文依据（'+chapter.title+'）：'+c.quote})
  }else if(c.type==='scene'&&!book.scenes.some(s=>!s.deletedAt&&s.chapterId===chapterId&&s.title===c.name&&s.summary===c.description))book.scenes.push({id:randomUUID(),chapterId,title:c.name,summary:c.description,pov:'',place:'',time:'',conflict:''})
  book.knowledge??=[];const category=c.type==='person'?'人物':c.type==='relationship'?'人物关系':c.type==='material'?c.category!:'大纲'
  if(!book.knowledge.some(k=>!k.deletedAt&&k.category===category&&k.title===c.name&&k.source?.chapterId===chapterId&&k.source?.quote===c.quote))book.knowledge.push({id:randomUUID(),title:c.name,category,body:c.description,tags:[options.tag],aliases:c.aliases||[],personIds:c.type==='person'?[names.get(c.name)!]:c.type==='relationship'?[names.get(c.fromName!)!,names.get(c.toName!)!]:[],image:'',source:c.source,createdAt:stamp,updatedAt:stamp})
 }
}

export function acceptOffline(book:Book,chapters:Chapter[],sources:{chapterId:string;body:string}[],candidates:RecognitionCandidate[]){
 if(!Array.isArray(sources)||!sources.length||sources.length>1000||new Set(sources.map(s=>s.chapterId)).size!==sources.length||!Array.isArray(candidates)||!candidates.length||candidates.length>120)throw Error('离线候选批次无效。')
 let words=0,chars=0;for(const s of sources){if(!s||typeof s.body!=='string')throw Error('原文快照无效。');words+=countWords(s.body);chars+=s.body.length;if(!chapters.some(c=>c.id===s.chapterId&&!c.deletedAt&&c.body===s.body))throw Error('正文已变化，离线候选尚未采纳。')}if(words>100000||chars>350000)throw Error('离线批次超过十万字限制。')
 if(candidates.some(c=>!sources.some(s=>s.chapterId===c.source?.chapterId)))throw Error('候选来源不属于本次扫描范围。')
 // Establish people before relationships across chapters; all edits remain in memory until saveBook succeeds.
 for(const source of sources){const people=candidates.filter(c=>c.source.chapterId===source.chapterId&&c.type==='person');if(people.length)acceptRecognition(book,chapters,source.chapterId,source.body,people,{maxChars:350000,tag:'离线规则·已采纳'})}
 for(const source of sources){const others=candidates.filter(c=>c.source.chapterId===source.chapterId&&c.type!=='person');if(others.length)acceptRecognition(book,chapters,source.chapterId,source.body,others,{maxChars:350000,tag:'离线规则·已采纳'})}
}
