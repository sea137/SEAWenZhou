import {describe,it,expect} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {storedZip} from '../services/__tests__/epub-test-fixture'
import {extractEpubChapters} from '../services/epub-extraction-service'
import {LocalWritingStore} from './storage'
import {exportAnnotations} from '../../src/wenzhou/annotation-export'
import {textSource} from '../../src/wenzhou/knowledge-model'
import {validateEpubReading} from '../../src/wenzhou/epub-reading-model'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lR0AAAAASUVORK5CYII=','base64')
const archive=()=>storedZip({'META-INF/container.xml':'<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>','OPS/book.opf':'<package><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/><item id="n" href="notes.xhtml" media-type="application/xhtml+xml"/><item id="i" href="image.png" media-type="image/png"/></manifest><spine><itemref idref="c"/></spine></package>','OPS/c.xhtml':'<html><body><h1>海上来信</h1><p>海风<a epub:type="noteref" href="notes.xhtml#note1">[1]</a>吹来。</p><img src="image.png" alt="渡口"/><img src="https://evil.invalid/a.png"/><script>fetchSecrets()</script></body></html>','OPS/notes.xhtml':'<html><body><aside id="note1" epub:type="footnote"><p>[1] 海风的注释。</p></aside></body></html>','OPS/image.png':png})
describe('阅读资源及批注导出',()=>{
 it('保留原始文本，附加本地插图及跨文件脚注，不加载网络或脚本',async()=>{
  const c=(await extractEpubChapters(archive()))[0];expect(c.content).toBe('海上来信\n\n海风[1]吹来。');expect(c.reading?.images).toHaveLength(1);expect(c.reading?.images[0].alt).toBe('渡口');expect(c.reading?.references).toEqual([{from:c.content.indexOf('[1]'),to:c.content.indexOf('[1]')+3,label:'[1]',note:'[1] 海风的注释。'}]);expect(()=>validateEpubReading(c.reading)).not.toThrow();expect(JSON.stringify(c.reading)).not.toContain('evil.invalid')
 })
 it('旧书补资源保留正文、批注和章节身份，不匹配时完全拒绝写入',async()=>{
  const base=path.resolve('../wenzhou-test-data');fs.mkdirSync(base,{recursive:true});const root=fs.mkdtempSync(path.join(base,'edition-'))
  try{const sections=await extractEpubChapters(archive()),store=new LocalWritingStore(path.join(root,'profile'),path.join(root,'作品'));let p=store.create({title:'原书',author:'作者',description:'',targetWords:0},sections.map(({reading,...s})=>s));const c=p.chapters[0],stamp=new Date().toISOString();p=store.mutate(p.book.id,{kind:'annotation',annotation:{id:crypto.randomUUID(),source:textSource(c.id,c.body,0,4),color:'green',style:'highlight',note:'<script>个人批注</script>',createdAt:stamp,updatedAt:stamp}});const original=JSON.stringify(p);expect(()=>store.attachReadingEdition(p.book.id,[{title:'其他书',content:'不同正文'}])).toThrow('内容不一致');expect(JSON.stringify(store.open(p.book.id))).toBe(original);const updated=store.attachReadingEdition(p.book.id,sections);expect(updated.chapters[0]).toEqual({...c,reading:sections[0].reading});expect(updated.book).toEqual(p.book);expect(store.backups(p.book.id).length).toBeGreaterThan(0);const md=exportAnnotations(updated,'md',{color:'green'});expect(md).toContain('海上来信');expect(md).toContain('&lt;script&gt;');expect(md).not.toContain('<script>');const json=JSON.parse(exportAnnotations(updated,'json'));expect(json.annotations[0].source).toEqual(p.book.annotations![0].source);expect(json.annotations[0].sourceStatus).toBe('可定位');expect(()=>exportAnnotations(updated,'md',{color:'red'})).toThrow('没有符合');expect(()=>exportAnnotations(updated,'json',{color:'bad'})).toThrow('设置无效')
  }finally{fs.rmSync(root,{recursive:true,force:true})}
 })
 it('拒绝活动图片类型、错位脚注和无效分页偏好',()=>{expect(()=>validateEpubReading({body:'文',images:[{offset:0,src:'data:image/svg+xml;base64,AAAA',alt:''}],references:[]})).toThrow();expect(()=>validateEpubReading({body:'文',images:[],references:[{from:0,to:1,label:'错',note:'注'}]})).toThrow()})
})
