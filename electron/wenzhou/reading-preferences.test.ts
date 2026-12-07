import {it,expect,afterEach} from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {LocalWritingStore} from './storage'
import {ReadingStore} from './reading-state'
import {defaultReaderPreferences} from '../../src/wenzhou/reading-preferences'
import {textSource} from '../../src/wenzhou/knowledge-model'
const roots:string[]=[]
afterEach(()=>{for(const root of roots.splice(0))if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('wz-reader-'))fs.rmSync(root,{recursive:true,force:true})})
function setup(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-reader-'));roots.push(root);const store=new LocalWritingStore(root,path.join(root,'作品'));return{root,store}}
it('旧设置无损补充独立阅读设置，读取不改写文件',()=>{const{root,store}=setup();store.preferences({fontSize:27});const file=path.join(root,'preferences.json'),old=JSON.parse(fs.readFileSync(file,'utf8'));delete old.reader;fs.writeFileSync(file,JSON.stringify(old));const before=fs.readFileSync(file,'utf8');expect(store.preferences().reader).toEqual(defaultReaderPreferences);expect(store.preferences().fontSize).toBe(27);expect(fs.readFileSync(file,'utf8')).toBe(before)})
it('阅读与写作排版分别保存，非法阅读配置不会落盘',()=>{const{root,store}=setup();store.preferences({reader:{...defaultReaderPreferences,fontSize:30,theme:'night',contentWidth:0}});expect(store.preferences().fontSize).toBe(20);store.preferences({fontSize:25,contentWidth:1280});expect(store.preferences().reader.fontSize).toBe(30);const file=path.join(root,'preferences.json'),before=fs.readFileSync(file,'utf8');for(const patch of [{fontSize:Infinity},{theme:'fake'},{contentWidth:1400},{indent:'yes'}])expect(()=>store.preferences({reader:{...defaultReaderPreferences,...patch} as any})).toThrow();expect(fs.readFileSync(file,'utf8')).toBe(before)})
it('阅读锚点与书签重启后保留，旧比例进度兼容，跨章锚点拒绝',()=>{const{root}=setup(),store=new ReadingStore(root),chapterId=crypto.randomUUID(),book=crypto.randomUUID(),position={chapterId,ratio:.4,anchor:textSource(chapterId,'海风吹过码头，人们归来。',2,8),anchorTop:4};store.state(book,{kind:'position',position});store.state(book,{kind:'bookmark',bookmark:{...position,id:crypto.randomUUID(),label:'码头',createdAt:new Date().toISOString()}});expect(new ReadingStore(root).state(book).position).toEqual(position);expect(store.state(book).bookmarks[0].anchor).toEqual(position.anchor);expect(()=>store.state(book,{kind:'position',position:{...position,chapterId:crypto.randomUUID()}})).toThrow('锚点');store.state(book,{kind:'position',position:{chapterId,ratio:.8}});expect(store.state(book).position).toEqual({chapterId,ratio:.8})})
