/** Build a private demo library from explicitly supplied local novels. Never called by package:win. */
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import crypto from 'node:crypto'
import {buildSync} from 'esbuild'
const args=Object.fromEntries(Array.from({length:Math.floor((process.argv.length-2)/2)},(_,i)=>[process.argv[2+i*2].replace(/^--/,''),process.argv[3+i*2]]))
if(!args.text||!args.epub||!args.output)throw Error('需要 --text TXT原书 --epub EPUB原书 --output 新建本机演示目录；可选 --covers 本机书架library.json')
const output=path.resolve(args.output);if(fs.existsSync(output))throw Error('演示输出目录已存在，请选择一个新目录，避免覆盖旧包。')
for(const file of [args.text,args.epub,...(args.covers?[args.covers]:[])])if(!fs.statSync(path.resolve(file)).isFile())throw Error('输入文件无效。')
fs.mkdirSync(output,{recursive:true});const compiled=path.join(output,'demo-tools.cjs');buildSync({stdin:{contents:"export {LocalWritingStore} from './electron/wenzhou/storage';export {parseNovel} from './electron/wenzhou/novel-import'",resolveDir:process.cwd()},outfile:compiled,bundle:true,platform:'node',format:'cjs'});const {LocalWritingStore,parseNovel}=createRequire(import.meta.url)(compiled),store=new LocalWritingStore(path.join(output,'本机演示数据'),path.join(output,'本机演示作品')),library=args.covers?JSON.parse(fs.readFileSync(args.covers,'utf8')):[],books=[]
for(const source of [{title:'边城',author:'沈从文',file:args.text},{title:'三日间的幸福',author:'三秋缒',file:args.epub}]){
 const document=await parseNovel(path.resolve(source.file));let p=store.create({title:source.title,author:source.author,description:'仅限本机演示，不随公开Beta分发。',targetWords:0},document.chapters)
 const original=library.find(b=>!b.deletedAt&&b.title===source.title);if(original){const book=JSON.parse(fs.readFileSync(path.join(original.folder,'book.json'),'utf8'));if(book.cover)p=store.mutate(p.book.id,{kind:'edit-cover',cover:book.cover,title:source.title,author:source.author})}
 const backup=store.backup(p.book.id),file=source.title+'.wenzhou.json';fs.copyFileSync(backup,path.join(output,file));const payload=JSON.parse(fs.readFileSync(path.join(output,file),'utf8'));if(payload.book.annotations?.length||payload.book.knowledge?.length||payload.book.people.length||payload.book.scenes.length)throw Error('演示包不应携带个人批注与资料。');books.push({title:source.title,author:source.author,file,chapters:p.chapters.length,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(output,file))).digest('hex'),sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(source.file)).digest('hex')})
}
fs.writeFileSync(path.join(output,'本机演示书库说明.md'),'# 双书初始演示书库（仅本机）\n\n包含《边城》与《三日间的幸福》的干净阅读副本及当前封面，不包含你的批注、人物资料、阅读进度或AI连接。\n\n当前软件书架中的这两部作品保持原状，没有覆盖或重复导入。若需要重建演示，在书架点击“恢复备份”并分别选择这里的两个 `.wenzhou.json` 文件，恢复会创建独立副本。\n\n本目录仅供本机演示，不放入公开Beta安装包、源码包或GitHub。封面完成后可重新生成新一版演示包。\n')
fs.writeFileSync(path.join(output,'demo-library.json'),JSON.stringify({format:'wenzhou-demo-library',version:1,distribution:'local-only',books},null,2));fs.unlinkSync(compiled);console.log(JSON.stringify({output,books:books.map(({title,chapters})=>({title,chapters})),distribution:'local-only'}))
