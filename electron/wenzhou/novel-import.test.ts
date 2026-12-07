import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { decodeNovelText, splitNovelText, parseNovel } from './novel-import'
import { storedZip } from '../services/__tests__/epub-test-fixture'
import { LocalWritingStore, atomicJson } from './storage'
import { ReadingStore } from './reading-state'
import { relationshipKinds } from '../../src/wenzhou/relationship-kinds'
let root:string
const base=path.resolve('../wenzhou-test-data')
beforeEach(()=>{fs.mkdirSync(base,{recursive:true});root=fs.mkdtempSync(path.join(base,'import-'))})
afterEach(()=>{if(path.dirname(path.resolve(root))!==base||!path.basename(root).startsWith('import-'))throw Error('Unsafe cleanup');fs.rmSync(root,{recursive:true,force:true})})
const file=(name:string,body:string|Buffer)=>{const result=path.join(root,name);fs.writeFileSync(result,body);return result}
describe('小说导入的格式适配与读取状态',()=>{
 it('正确解码GB18030与UTF-16，保留内部段落和标点',()=>{
  expect(decodeNovelText(Buffer.from([0xb1,0xdf,0xb3,0xc7])).text).toBe('边城')
  expect(decodeNovelText(Buffer.concat([Buffer.from([255,254]),Buffer.from('第一章\r\n正文','utf16le')])).text).toBe('第一章\n正文')
  const body='第一章 相遇\n\n这不是标题。\n\n　　保留缩进与“标点”。\n第二章 告别\n\n结尾。'
  expect(splitNovelText(body,'例子').chapters.map(x=>x.content)).toEqual(['这不是标题。\n\n　　保留缩进与“标点”。','结尾。'])
 })
 it('识别裸中文数字并保留未标号首章，孤立数字不乱分章',()=>{
  const result=splitNovelText('首章内容\n\n二\n第二部分\n\n三\n第三部分\n\n四\n第四部分','书名')
  expect(result.chapters.map(x=>x.title)).toEqual(['一','二','三','四']);expect(result.warnings).toHaveLength(1)
  expect(splitNovelText('正文\n一\n一句回答\n\n结束','书名').chapters).toHaveLength(1)
 })
 it('Markdown识别标题，HTML只提取文字且不加载资源或脚本',async()=>{
  expect((await parseNovel(file('样本.md','# 序章\n\n开头\n## 相遇\n\n正文'))).chapters.map(x=>x.title)).toEqual(['序章','相遇'])
  const parsed=await parseNovel(file('样本.html','<html><head><title>网页</title></head><body><script>sendSecrets()</script><h1>相遇</h1><p>翠翠 &amp; 黄狗</p><img src="https://example.invalid/a.png"><style>隐藏文字</style></body></html>'))
  expect(parsed.chapters[0]).toEqual({title:'相遇',content:'翠翠 & 黄狗'});expect(parsed.warnings.length).toBeGreaterThan(0)
 })
 it('EPUB按spine而非文件名排序，跳过导航并过滤活动内容',async()=>{
  const zip=storedZip({'mimetype':'application/epub+zip','META-INF/container.xml':'<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>','OPS/book.opf':'<package><manifest><item id="z" href="z.xhtml" media-type="application/xhtml+xml"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="z"/><itemref idref="a"/></spine></package>','OPS/z.xhtml':'<html><body><h1>前章</h1><p>先发生的事</p><script>不会执行</script></body></html>','OPS/a.xhtml':'<html><body><h1>后章</h1><p>后发生的事</p></body></html>'})
  const parsed=await parseNovel(file('小说.epub',zip));expect(parsed.chapters.map(x=>x.title)).toEqual(['前章','后章']);expect(parsed.chapters[0].content).toContain('先发生的事');expect(parsed.chapters[0].content).not.toContain('不会执行')
 })
 it('DOCX提取分段文本与标题，不混入删除修订；原文件不变',async()=>{
  const zip=storedZip({'word/document.xml':'<w:document xmlns:w="word"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>相遇</w:t></w:r></w:p><w:p><w:r><w:t>翠</w:t></w:r><w:r><w:t>翠与黄狗</w:t><w:br/><w:t>河边</w:t></w:r><w:del><w:r><w:delText>删除文字</w:delText></w:r></w:del></w:p></w:body></w:document>'})
  const name=file('小说.docx',zip),before=createHash('sha256').update(zip).digest('hex'),parsed=await parseNovel(name)
  expect(parsed.chapters[0]).toEqual({title:'相遇',content:'翠翠与黄狗\n河边'});expect(createHash('sha256').update(fs.readFileSync(name)).digest('hex')).toBe(before)
  await expect(parseNovel(file('坏文件.docx','not zip'))).rejects.toThrow('DOCX')
  await expect(parseNovel(file('旧文件.doc','not supported'))).rejects.toThrow('当前支持')
 })
 it('新书导入没有多余空白章，不计入手写字数，旧导航只追加阅读入口',()=>{
  const store=new LocalWritingStore(path.join(root,'profile'),path.join(root,'作品'))
  atomicJson(path.join(root,'profile/preferences.json'),{...store.preferences(),navigationOrder:['write','people','ideas','history','outline']})
  expect(store.preferences().navigationOrder).toEqual(['write','people','ideas','history','outline','read'])
  const p=store.create({title:'导入样本',author:'作者',description:'',targetWords:0},[{title:'一',content:'原文第一章'},{title:'二',content:'原文第二章'}])
  expect(p.chapters.map(c=>c.title)).toEqual(['一','二']);expect(p.chapters.every(c=>c.status==='final')).toBe(true);expect(store.todayWords()).toBe(0)
  expect(store.restoreBackup(store.backup(p.book.id)).chapters.map(c=>c.body)).toEqual(p.chapters.map(c=>c.body))
 })
 it('12种关系共用校验与备份，保留所有旧分类',()=>{
  const store=new LocalWritingStore(path.join(root,'profile'),path.join(root,'作品')),p=store.create({title:'关系测试',author:'',description:'',targetWords:0}),a=randomUUID(),b=randomUUID()
  for(const id of [a,b])store.mutate(p.book.id,{kind:'person',person:{id,name:id,role:'',age:'',identity:'',goal:'',conflict:'',habits:'',confirmed:'',tentative:'',relations:''}})
  for(const kind of Object.keys(relationshipKinds) as (keyof typeof relationshipKinds)[])store.mutate(p.book.id,{kind:'relationship',relationship:{id:randomUUID(),from:a,to:b,label:kind,kind}})
  expect(store.restoreBackup(store.backup(p.book.id)).book.relationships?.map(x=>x.kind)).toEqual(Object.keys(relationshipKinds))
 })
 it('阅读进度和书签按作品持久化，修改或移除书签不触碰作品正文',()=>{
  const profile=path.join(root,'profile'),reader=new ReadingStore(profile),book=randomUUID(),chapter=randomUUID(),mark=randomUUID()
  reader.state(book,{kind:'position',position:{chapterId:chapter,ratio:.65}})
  reader.state(book,{kind:'bookmark',bookmark:{id:mark,chapterId:chapter,ratio:.4,label:'读到这里',createdAt:new Date().toISOString()}})
  expect(new ReadingStore(profile).state(book)).toMatchObject({position:{ratio:.65},bookmarks:[{ratio:.4}]})
  expect(reader.state(randomUUID()).bookmarks).toHaveLength(0);expect(reader.state(book,{kind:'remove',id:mark}).bookmarks).toHaveLength(0)
  expect(()=>reader.state(book,{kind:'position',position:{chapterId:chapter,ratio:2}})).toThrow('位置')
  expect(()=>reader.state('../outside')).toThrow('身份')
 })
})
