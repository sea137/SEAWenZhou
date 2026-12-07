import {it,expect} from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {LocalWritingStore} from './storage'
import {textSource,type Annotation} from '../../src/wenzhou/knowledge-model'
it('正文/阅读对同一处反复标记会更新已有批注，保留其备注与创建身份',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-repeat-'))
 try{const store=new LocalWritingStore(path.join(root,'profile'),path.join(root,'作品')),p=store.create({title:'重复标记',author:'',description:'',targetWords:0}),c=p.chapters[0],body='林舟站在码头，望着远处的灯。';store.saveChapter(p.book.id,{...c,body},0);const chapterFile=path.join(p.folder,'chapters',c.id+'.json'),before=fs.readFileSync(chapterFile,'utf8'),mark:Annotation={id:crypto.randomUUID(),source:textSource(c.id,body,0,6),color:'yellow',style:'highlight',note:'这是原批注',createdAt:'',updatedAt:''};store.mutate(p.book.id,{kind:'annotation',annotation:mark});for(let i=0;i<5;i++)store.mutate(p.book.id,{kind:'annotation',annotation:{...mark,id:crypto.randomUUID(),color:'red',note:''}});const marks=store.open(p.book.id).book.annotations!.filter(a=>!a.deletedAt);expect(marks).toHaveLength(1);expect(marks[0].id).toBe(mark.id);expect(marks[0].note).toBe('这是原批注');expect(marks[0].color).toBe('red');expect(fs.readFileSync(chapterFile,'utf8')).toBe(before)
 }finally{if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('wz-repeat-'))fs.rmSync(root,{recursive:true,force:true})}
})
