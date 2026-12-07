import type {BookCover} from './types'
export const coverPalette=[
 {name:'海松',color:'#225e5b'},{name:'纸笺',color:'#c9c7bb'},{name:'雾蓝',color:'#6a929e'},{name:'赤陶',color:'#977f73'},
 {name:'墨黑',color:'#282a2d'},{name:'靛青',color:'#394d6c'},{name:'暮紫',color:'#67536f'},{name:'莓红',color:'#883f50'},
 {name:'苔绿',color:'#57745a'},{name:'竹青',color:'#86a78a'},{name:'湖水',color:'#427c92'},{name:'薄雾',color:'#bdcbd1'},
 {name:'秋杏',color:'#d3ac74'},{name:'珊瑚',color:'#bd7565'},{name:'藤花',color:'#a99bbb'},{name:'咖啡',color:'#69534a'},
] as const
export const defaultCoverTransform={zoom:1,x:0,y:0}
export const coverTransform=(cover:BookCover)=>({...defaultCoverTransform,...cover.transform})
export function coverColor(cover?:BookCover,color=0){return cover?.customColor||coverPalette[cover?.tone??Math.abs(color)%coverPalette.length]?.color||coverPalette[0].color}
export function coverInk(color:string){const values=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return values[0]*.2126+values[1]*.7152+values[2]*.0722>.36?'#263632':'#f7f5ef'}
export function coverImageSize(aspect:number,fit:BookCover['fit']):{width:string;height:string}{
 if(fit==='fill')return{width:'100%',height:'100%'}
 const wide=aspect>2/3,byWidth=fit==='contain'?wide:!wide
 return byWidth?{width:'100%',height:'auto'}:{width:'auto',height:'100%'}
}
export function coverPanBounds(aspect:number,fit:BookCover['fit'],zoom:number){
 if(fit==='contain')return{x:150,y:150}
 const x=fit==='fill'?zoom:Math.max(1,aspect/(2/3))*zoom,y=fit==='fill'?zoom:Math.max(1,(2/3)/aspect)*zoom
 return{x:Math.min(300,Math.max(0,(x-1)*50)),y:Math.min(300,Math.max(0,(y-1)*50))}
}
export function clampCoverTransform(cover:BookCover,aspect:number,patch:Partial<NonNullable<BookCover['transform']>>){const v={...coverTransform(cover),...patch},zoom=Math.max(1,Math.min(4,v.zoom)),bounds=coverPanBounds(aspect,cover.fit,zoom),round=(n:number)=>Math.round(n*100)/100;return{zoom:round(zoom),x:round(Math.max(-bounds.x,Math.min(bounds.x,v.x))),y:round(Math.max(-bounds.y,Math.min(bounds.y,v.y)))}}
export function validateCoverOptions(cover:BookCover){
 if(!Number.isInteger(cover.tone)||cover.tone<0||cover.tone>=coverPalette.length)throw Error('封面配色无效。')
 if(!['contain','cover','fill'].includes(cover.fit))throw Error('封面显示方式无效。')
 if(cover.customColor!==undefined&&!/^#[\da-f]{6}$/i.test(cover.customColor))throw Error('自定义封面颜色无效。')
 if(cover.transform){const {zoom,x,y}=cover.transform;if(![zoom,x,y].every(Number.isFinite)||zoom<1||zoom>4||Math.abs(x)>300||Math.abs(y)>300)throw Error('封面取景设置无效。')}
}
