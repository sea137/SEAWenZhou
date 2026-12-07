/** Reading-only additions are tied to the exact imported text; edits never silently shift them. */
export interface EpubImage { offset:number;src:string;alt:string }
export interface EpubReference { from:number;to:number;label:string;note:string }
export interface EpubReading { body:string;images:EpubImage[];references:EpubReference[] }
export function validateEpubReading(value:EpubReading|undefined){
 if(value===undefined)return
 if(!value||typeof value.body!=='string'||value.body.length>10_000_000||!Array.isArray(value.images)||value.images.length>256||!Array.isArray(value.references)||value.references.length>256)throw Error('EPUB阅读资源无效。')
 let size=0
 for(const image of value.images){size+=image.src?.length||0;if(!Number.isInteger(image.offset)||image.offset<0||image.offset>value.body.length||typeof image.alt!=='string'||image.alt.length>500||typeof image.src!=='string'||!/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(image.src)||image.src.length>6_000_000)throw Error('EPUB插图资源无效。')}
 if(size>32_000_000)throw Error('单章EPUB插图超过上限。')
 for(const ref of value.references)if(!Number.isInteger(ref.from)||!Number.isInteger(ref.to)||ref.from<0||ref.to>value.body.length||ref.to<=ref.from||typeof ref.label!=='string'||ref.label.length>500||typeof ref.note!=='string'||ref.note.length>20000||value.body.slice(ref.from,ref.to)!==ref.label)throw Error('EPUB脚注定位无效。')
}
