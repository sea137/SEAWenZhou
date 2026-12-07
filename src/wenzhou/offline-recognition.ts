import {countWords} from './types'
import {parseRecognition,type RecognitionCandidate} from './recognition-model'
const invalid=/^(?:他们|她们|我们|你们|自己|所有人|每个人|两个人|大家|众人|于是|然后|因为|如果|虽然|现在|这里|那里|当时|这时|忽然|突然|已经|不能|不是|这个|那个|没有|只有|一直|只好|不知|他|她|我|你|它)/
const validName=(n:string)=>/^[\p{Script=Han}·]{2,6}$/u.test(n)&&!invalid.test(n)&&!/[不未非]$/.test(n)
function evidence(body:string,at:number,length:number){let start=at;while(start>0&&at-start<90&&!/[。！？\n]/.test(body[start-1]))start--;let end=at+length;while(end<body.length&&end-at<220&&!/[。！？\n]/.test(body[end]))end++;if(end<body.length)end++;let quote=body.slice(start,end).trim();if(body.indexOf(quote)!==body.lastIndexOf(quote))quote=body.slice(Math.max(0,at-100),Math.min(body.length,at+length+140));return quote}
/** Offline rule matches are evidence-bearing candidates, never a claimed semantic interpretation. */
export function extractOffline(chapters:{id:string;title:string;body:string}[]){
 if(chapters.length>1000)throw Error('一次最多扫描1000章，请缩小扫描范围。')
 const words=chapters.reduce((n,c)=>n+countWords(c.body),0),chars=chapters.reduce((n,c)=>n+c.body.length,0)
 if(words>100000||chars>350000)throw Error('离线规则整次最多十万计数字、35万字符；可缩小到当前章，或使用API按章识别。')
 const all:RecognitionCandidate[]=[],keys=new Set<string>();let dropped=0
 for(const chapter of chapters){const {body,id}=chapter,raw:any[]=[],names=new Map<string,number>()
  const addName=(n:string,at:number)=>{n=n.replace(/(?:轻声|低声|大声|笑着|哭着|缓缓|忽然)$/,'').split(/[的是]/)[0];if(validName(n)&&!names.has(n))names.set(n,at)}
  for(const m of body.matchAll(/(?:我叫|名叫|叫作|姓名是)[“「『"\s]*([\p{Script=Han}·]{2,6})/gu))addName(m[1],m.index!+m[0].indexOf(m[1]))
  for(const m of body.matchAll(/(?:^|[。！？\n”」])[\s“「]*([\p{Script=Han}]{2,6}?)(?:说|问|答|喊|叫道|说道|问道)/gu)){const n=m[1].replace(/(?:轻声|低声|大声|笑着|哭着|缓缓|忽然)$/,'');if(body.split(n).length>2)addName(n,m.index!+m[0].indexOf(m[1]))}
  const relations=[...body.matchAll(/([\p{Script=Han}]{2,4})是([\p{Script=Han}]{2,4})的(父亲|母亲|儿子|女儿|哥哥|弟弟|姐姐|妹妹|老师|徒弟|朋友|同伴|恋人|妻子|丈夫)/gu)].filter(m=>validName(m[1])&&validName(m[2])&&!/如果|假如|假设|假使|若是|似乎|好像|也许|并非|不是|是否|不曾|未曾|从未|听说|据说|误以为/.test(body.slice(Math.max(body.lastIndexOf('。',m.index!)+1,body.lastIndexOf('\n',m.index!)+1),m.index!+m[0].length)))
  for(const m of relations){addName(m[1],m.index!);addName(m[2],m.index!+m[0].indexOf(m[2]))}
  for(const [n,at]of [...names].slice(0,25))raw.push({type:'person',name:n,description:'离线规则匹配到的姓名或称谓；本章出现'+(body.split(n).length-1)+'次。请核对是否确为人物、是否同名。',quote:evidence(body,at,n.length)})
  for(const m of relations.slice(0,15))raw.push({type:'relationship',name:m[1]+'是'+m[2]+'的'+m[3],description:'显式句式命中：'+m[0]+'。请核对是否为否定、假设、回忆或引用。',quote:evidence(body,m.index!,m[0].length),fromName:m[1],toName:m[2],kind:/老师|徒弟/.test(m[3])?'mentor':/朋友|同伴/.test(m[3])?'ally':/恋人|妻子|丈夫/.test(m[3])?'romance':'family'})
  for(const m of [...body.matchAll(/(?:来到|住在|回到|位于|前往|走进|走到)([\p{Script=Han}]{1,6}?(?:镇|城|村|国|山|河|湖|岛|港|街|巷|省|州|县|宫|殿|寺))/gu)].slice(0,12))raw.push({type:'material',category:'地点',name:m[1],description:'地点句式候选，原文：'+m[0]+'。规则尚未核实地名边界。',quote:evidence(body,m.index!,m[0].length)})
  for(const [pattern,category,label]of [[/(?:身穿|穿着|披着|戴着)[^。！？\n]{2,45}/gu,'服装','服饰描写'],[/(?:这里|当地|这座城|这座村|村里|城里)(?:的人|有|以|每逢|流传|规定|禁止)[^。！？\n]{3,90}/gu,'背景','背景描写']] as const){let n=0;for(const m of body.matchAll(pattern)){if(n++>=8)break;raw.push({type:'material',category,name:label+' · '+m[0].slice(0,14),description:'规则匹配的原文片段，尚未作语义总结：'+m[0],quote:evidence(body,m.index!,m[0].length)})}}
  const parsed=parseRecognition(JSON.stringify({candidates:raw.slice(0,75)}),id,body);dropped+=parsed.rejected.length
  for(const c of parsed.candidates){const key=c.type==='person'?'person:'+c.name:c.type==='relationship'?'relationship:'+c.name:c.type+':'+c.category+':'+c.name+':'+c.quote;if(!keys.has(key)){keys.add(key);all.push(c)}}
 }
 return {candidates:all.slice(0,120),words,chapters:chapters.length,limited:all.length>120,rejected:dropped}
}
