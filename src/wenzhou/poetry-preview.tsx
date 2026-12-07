import {useState} from 'react'
import {RefreshCw} from 'lucide-react'
import {Button} from './ui'
import {themeVariables,type themes} from './themes'

const poems=[
 {title:'假如生活欺骗了你',author:'亚历山大·普希金',stanzas:[['假如生活欺骗了你，','别悲伤，也别愤懑。','阴郁的日子里请耐心等待，','相信吧，欢愉终将到来。'],['心总向着未来；','眼前却常常忧伤。','一切转瞬，一切都会过去；','过去的，也会变得亲切。']]},
 {title:'未选择的路',author:'罗伯特·弗罗斯特',stanzas:[['金黄的树林里分出两条路，','可惜我不能同时走向两方。','独自站了很久，','我沿着一条路极目远望，','直到它转入灌木深处。'],['于是我选择了另一条，同样美好，','也许它更值得走上一程，','青草覆着路面，像是少有人行；','可若说起脚步留下的痕迹，','两条路其实也没有什么不同。'],['那天清晨，两条路同样铺着落叶，','还不曾被脚步踩黑。','我把第一条留给了下一次！','然而我知道，路会把人带往别的路，','恐怕我再也不能回到这里。'],['许多年以后，在某个地方，','我也许会轻叹着讲起：','树林里分出两条路，而我——','走上了较少人走过的那一条，','此后的一切，便与另一条路不同。']]}
]
export function PoetryPreview({writerTheme}:{writerTheme?:keyof typeof themes|'follow'}){
 const [index,setIndex]=useState(()=>Math.floor(Math.random()*poems.length)),p=poems[index]
 return <><div className="poetry-preview-tools"><small>外国诗二首 · 随机样张</small><Button aria-label="切换诗歌预览" onClick={()=>setIndex(v=>(v+1)%poems.length)}><RefreshCw size={13}/>换一首</Button></div><div className="preview-paper poetry-paper" style={writerTheme&&writerTheme!=='follow'?themeVariables(writerTheme) as React.CSSProperties:undefined}><h2>{p.title}</h2><p className="poetry-author">{p.author}</p>{p.stanzas.map((stanza,i)=><div className="poetry-stanza" key={i}>{stanza.map(line=><p key={line}>{line}</p>)}</div>)}<small className="poetry-credit">文舟试译 · 仅作字体与排版预览</small></div></>
}
