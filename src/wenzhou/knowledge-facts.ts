import type {KnowledgeItem,KnowledgeFact} from './knowledge-model'
export const activeFacts=(item:KnowledgeItem)=>(item.facts||[]).filter(f=>!f.deletedAt)
export const factLabels=(category:string)=>category==='地点'?['环境','方位','地标','历史']:category==='服装'?['款式','材质','颜色','穿着场景']:['外貌','服装','性格','身份','目标','习惯','变化']
export function newFact(source?:KnowledgeFact['source']):KnowledgeFact{const now=new Date().toISOString();return{id:crypto.randomUUID(),label:'',value:'',source,visibility:'author',createdAt:now,updatedAt:now}}
export function knowledgeSearchText(item:KnowledgeItem){return[item.title,item.body,item.category,item.readingName||'',...item.tags,...item.aliases,item.source?.quote||'',...activeFacts(item).flatMap(f=>[f.label,f.value,f.source?.quote||''])].join('\n')}
