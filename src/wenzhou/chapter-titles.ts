export type ChapterRole='body'|'frontmatter'|'backmatter'
const volume=/^第[零〇一二三四五六七八九十百千万两\d]+卷[\s:：]*/u
const clean=(s:string)=>s.replace(/[\u200b-\u200f\uFEFF]/g,'').trim()
export function inferChapterRole(title:string,bookTitle='',body=''):ChapterRole{
 const name=clean(title).replace(volume,'')
 if(/^(后记|後記|跋|附录|附錄|插图|插圖|致谢|致謝|参考文献|版权|版權)/.test(name))return 'backmatter'
 if(/^(前言|序言|序章|序幕|楔子|引言|译序|譯序|自序|扉页|扉頁|封面|目录|目錄|卷首)(?:\s|[：:·.、]|$)/.test(name))return 'frontmatter'
 const book=clean(bookTitle).split(/\s+[-—–]\s+/)[0]
 if(book&&name===book&&body.length<600)return 'frontmatter'
 return 'body'
}
export function displayChapterTitle(raw:string,number:number,role:ChapterRole='body'){
 const name=clean(raw).replace(volume,'')
 if(role!=='body')return name|| (role==='frontmatter'?'前言':'附录')
 if(!name||name==='未命名'||/^[零〇一二三四五六七八九十百千万两\d]+$/.test(name))return `第${number}章`
 if(/^第.+[章回节]/.test(name))return name
 const numbered=/^(\d+)[.．、]\s*(.*)$/.exec(name)
 return numbered?`第${numbered[1]}章${numbered[2]?' '+numbered[2]:''}`:`第${number}章 ${name}`
}
