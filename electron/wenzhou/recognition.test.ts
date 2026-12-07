import {it,expect} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {LocalWritingStore} from './storage'
import {parseRecognition} from '../../src/wenzhou/recognition-model'
import {displayChapterTitle,inferChapterRole} from '../../src/wenzhou/chapter-titles'
import {chapterLabel} from '../../src/wenzhou/types'
it('标题不重复加章号，卷首/后记不计入正文，数字标题有默认名',()=>{
 expect(displayChapterTitle('第一卷 1.十年后的约定',1)).toBe('第1章 十年后的约定');expect(displayChapterTitle('第一章 相遇',1)).toBe('第一章 相遇');expect(displayChapterTitle('二',2)).toBe('第2章');expect(displayChapterTitle('未命名',3)).toBe('第3章');expect(inferChapterRole('前言')).toBe('frontmatter');expect(inferChapterRole('第一卷 后记')).toBe('backmatter');expect(inferChapterRole('三日间的幸福','三日间的幸福 - 三秋缒','书名与作者')).toBe('frontmatter')
})
it('模型无原文证据、重复证据、无效关系会被拒绝',()=>{
 const raw=JSON.stringify({candidates:[{type:'person',name:'甲',description:'人物',quote:'未出现'},{type:'person',name:'乙',description:'人物',quote:'重复'},{type:'relationship',name:'关系',description:'说明',quote:'相见',fromName:'甲',toName:'乙',kind:'bad'}]});const p=parseRecognition(raw,crypto.randomUUID(),'重复，重复，后来相见。');expect(p.candidates).toHaveLength(0);expect(p.rejected).toHaveLength(3);expect(()=>parseRecognition('{',crypto.randomUUID(),'正文')).toThrow('JSON')
})
it('识别须显式采纳，原文变动与未确认关系端点阻止整批写入；采纳后备份完整',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-recognition-'))
 try{const store=new LocalWritingStore(path.join(root,'profile'),path.join(root,'作品'));let p=store.create({title:'识别验证',author:'',description:'',targetWords:0});const c=p.chapters[0],body='林舟站在码头。阿青是他的朋友。他们一起登船。';store.saveChapter(p.book.id,{...c,body},0);p=store.open(p.book.id);const file=path.join(p.folder,'book.json'),before=fs.readFileSync(file,'utf8'),chapterFile=path.join(p.folder,'chapters',c.id+'.json'),original=fs.readFileSync(chapterFile,'utf8');
 const parsed=parseRecognition(JSON.stringify({candidates:[{type:'person',name:'林舟',description:'在码头等候',quote:'林舟站在码头。'},{type:'person',name:'阿青',description:'林舟的朋友',quote:'阿青是他的朋友。'},{type:'relationship',name:'朋友',description:'本章同行',quote:'阿青是他的朋友。',fromName:'林舟',toName:'阿青',kind:'ally'},{type:'scene',name:'登船',description:'两人从码头一起登船',quote:'他们一起登船。'}]}),c.id,body)
 expect(fs.readFileSync(file,'utf8')).toBe(before);expect(()=>store.mutate(p.book.id,{kind:'recognition-accept',chapterId:c.id,body:body+'改动',candidates:parsed.candidates})).toThrow('正文已变化');expect(()=>store.mutate(p.book.id,{kind:'recognition-accept',chapterId:c.id,body,candidates:parsed.candidates.filter(c=>c.type!=='person')})).toThrow('两端人物未确认');expect(fs.readFileSync(file,'utf8')).toBe(before)
 const saved=store.mutate(p.book.id,{kind:'recognition-accept',chapterId:c.id,body,candidates:parsed.candidates});expect(saved.book.people).toHaveLength(2);expect(saved.book.relationships).toHaveLength(1);expect(saved.book.scenes).toHaveLength(1);expect(saved.book.knowledge).toHaveLength(4);expect(fs.readFileSync(chapterFile,'utf8')).toBe(original);store.mutate(p.book.id,{kind:'recognition-accept',chapterId:c.id,body,candidates:parsed.candidates});expect(store.open(p.book.id).book.people).toHaveLength(2);const restored=store.restoreBackup(store.backup(p.book.id));expect(restored.book.knowledge).toHaveLength(4);expect(restored.chapters[0].body).toBe(body)
 p.chapters.unshift({...p.chapters[0],id:crypto.randomUUID(),title:'前言',role:'frontmatter'});expect(chapterLabel(p,p.chapters[1])).toBe('第1章')
 }finally{if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('wz-recognition-'))fs.rmSync(root,{recursive:true,force:true})}
})
