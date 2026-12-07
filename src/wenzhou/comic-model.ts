export type ComicLayout='single'|'double'|'strip'
export interface ComicPage {id:string;name:string;bytes:number;width?:number;height?:number;pdfPage?:number;ebook?:{format:'epub'|'mobi';container:string;resource:string;offset?:number}}
export interface ComicBookmark {id:string;pageId:string;ratio:number;note:string;createdAt:string}
export interface ComicRecord {
 version:1;id:string;title:string;source:string;sourceKind:'folder'|'zip'|'pdf'|'epub'|'mobi';managed:boolean;pages:ComicPage[];
 createdAt:string;updatedAt:string;deletedAt?:string;series:string;volume:string;coverPageId:string;
 reading:{pageId:string;ratio:number;layout:ComicLayout;rtl:boolean;coverAlone:boolean;fit:'page'|'width'|'original';width?:number;gap?:number;rotation?:0|90|180|270;chromeCollapsed?:boolean;volumePositions?:Record<string,{pageId:string;ratio:number}>;bookmarks:ComicBookmark[]}
}
export interface ComicPreview {token:string;title:string;source:string;sourceKind:ComicRecord['sourceKind'];pages:ComicPage[];skipped:number;bytes:number}
export interface ComicImport {token:string;title:string;copy:boolean;layout:ComicLayout;rtl:boolean;coverAlone:boolean;order:string[];coverPageId:string;series:string;volume:string;startPageId?:string}
export type ComicCommand={kind:'position';pageId:string;ratio:number}|{kind:'settings';layout:ComicLayout;rtl:boolean;coverAlone:boolean;fit:ComicRecord['reading']['fit'];width?:number;gap?:number;rotation?:0|90|180|270;chromeCollapsed?:boolean}|{kind:'bookmark';pageId:string;ratio:number;note:string}|{kind:'remove-bookmark';id:string}|{kind:'metadata';title:string;series:string;volume:string;coverPageId:string}|{kind:'trash'}|{kind:'restore'}
export interface ComicApi {
 onProgress:(listener:(progress:{done:number;total:number;name:string})=>void)=>()=>void;
 list:()=>Promise<ComicRecord[]>;preview:(kind:'folder'|'zip')=>Promise<ComicPreview|null>;discard:(token:string)=>Promise<void>;
 commit:(input:ComicImport)=>Promise<ComicRecord>;update:(id:string,command:ComicCommand)=>Promise<ComicRecord>;
 relink:(id:string)=>Promise<ComicRecord|null>;purge:(id:string)=>Promise<void>;exportState:(id:string)=>Promise<boolean>;
}
export const comicPageUrl=(bookId:string,pageId:string,thumb=false)=>`wzcomic://page/${encodeURIComponent(bookId)}/${encodeURIComponent(pageId)}${thumb?'?thumb=1':''}`
export function naturalPageSort(a:string,b:string){return a.localeCompare(b,'zh-CN',{numeric:true,sensitivity:'base'})||a.localeCompare(b)}
export interface ComicVolume {id:string;title:string;start:number;end:number}
/** Original PDF paths or contiguous image folders define volumes; never infer story chapters from page numbers. */
export function comicVolumes(pages:ComicPage[]):ComicVolume[]{
 const result:ComicVolume[]=[];for(let i=0;i<pages.length;i++){const p=pages[i],key=p.ebook?p.ebook.container:p.pdfPage?p.name:p.name.includes('/')?p.name.slice(0,p.name.lastIndexOf('/')):'';const last=result.at(-1);if(last&&last.id===key){last.end=i+1;continue}result.push({id:key,title:key?key.replace(/\.(pdf|epub|mobi|azw)$/i,'').split('/').at(-1)!:'正文',start:i,end:i+1})}return result
}
export function comicSpread(pages:ComicPage[],index:number,layout:ComicLayout,coverAlone:boolean){
 const wide=(i:number)=>Boolean(pages[i]?.width&&pages[i]?.height&&pages[i].width!>pages[i].height!);
 if(layout!=='double')return[index];for(let i=0;i<pages.length;){const alone=wide(i)||(coverAlone&&i===0)||i+1>=pages.length||wide(i+1),spread=alone?[i]:[i,i+1];if(spread.includes(index))return spread;i+=spread.length}return[index]
}
export function comicProgress(book:ComicRecord){const i=Math.max(0,book.pages.findIndex(p=>p.id===book.reading.pageId));return Math.min(1,(i+book.reading.ratio)/Math.max(1,book.pages.length))}
