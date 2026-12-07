import {themes} from './themes'
export interface ReaderPreferences {
 autoHide?:boolean;spoilerSafe?:boolean
 layout:'scroll'|'single'|'double'
 theme:'follow'|keyof typeof themes; fontFamily:string; fontSize:number; lineHeight:number; paragraphGap:number; contentWidth:number; indent:boolean
}
export const defaultReaderPreferences:ReaderPreferences={autoHide:true,spoilerSafe:true,layout:'scroll',theme:'follow',fontFamily:'宋体',fontSize:20,lineHeight:1.9,paragraphGap:14,contentWidth:760,indent:true}
export const readingWidths=[0,640,760,800,900,1000,1280]
export function validateReaderPreferences(value:ReaderPreferences){
 if(!value||typeof value!=='object'||Array.isArray(value)||!['scroll','single','double'].includes(value.layout)||value.theme!=='follow'&&!Object.hasOwn(themes,value.theme))throw Error('阅读排版设置无效。')
 for(const key of ['autoHide','spoilerSafe'] as const)if(value[key]!==undefined&&typeof value[key]!=='boolean')throw Error('阅读体验设置无效。')
 if(typeof value.fontFamily!=='string'||!value.fontFamily.trim()||value.fontFamily.length>100||typeof value.indent!=='boolean')throw Error('阅读字体或缩进设置无效。')
 for(const [key,min,max] of [['fontSize',10,96],['lineHeight',1.3,2.8],['paragraphGap',0,36]] as const)if(!Number.isFinite(value[key])||value[key]<min||value[key]>max)throw Error('阅读排版数值无效。')
 if(!Number.isFinite(value.contentWidth)||value.contentWidth!==0&&(value.contentWidth<480||value.contentWidth>1280))throw Error('阅读宽度无效。')
 return value
}
