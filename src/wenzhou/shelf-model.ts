export interface ShelfGroup {id:string;name:string;deletedAt?:string}
export type BookUsage='creation'|'reading'|'unclassified'
export interface BookShelf {groups:{id:string;name:string}[];tags:string[];form:string;usage?:BookUsage}
export function bookUsage(value:BookShelf|undefined):BookUsage{return value?.usage||'unclassified'}
export const usageNames:Record<BookUsage,string>={creation:'我的创作',reading:'阅读藏书',unclassified:'未分类'}
export type ShelfCommand={kind:'add';name:string}|{kind:'rename';id:string;name:string}|{kind:'remove'|'restore';id:string}
export const bookForms=['短篇小说','中篇小说','长篇小说','散文','诗歌','随笔','其他']
export function visibleBookGroups(value:BookShelf|undefined,catalog:ShelfGroup[]){return(value?.groups??[]).flatMap(g=>{const known=catalog.find(x=>x.id===g.id);return known?.deletedAt?[]:[known||g]})}
