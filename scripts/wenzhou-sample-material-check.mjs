// Imports a reviewed local analysis fixture through normal application APIs; no model calls.
// With no flag all edits use an isolated profile. --install-local explicitly updates the configured sample only.
import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
const manifestPath=path.resolve(process.env.WENZHOU_SAMPLE_MANIFEST||'../../../资料/示例小说/边城/manifest.json'),m=JSON.parse(fs.readFileSync(manifestPath,'utf8'))
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
assert.equal(sha(fs.readFileSync(m.archivePath)),m.archiveSha256);assert.equal(sha(fs.readFileSync(m.analysisPath)),m.analysisSha256)
const original=JSON.parse(fs.readFileSync(m.archivePath,'utf8')),data=JSON.parse(fs.readFileSync(m.analysisPath,'utf8'))
assert.equal(data.sourceArchiveSha256,m.archiveSha256)
for(const item of [...data.people,...data.scenes,...data.relationships,...data.places,...data.clothing,...data.events])for(const ref of item.evidence){const chapter=original.chapters[ref.chapter-1];assert.equal(sha(chapter.body),ref.sourceBodySha256);assert.equal(chapter.body.slice(ref.start,ref.end),ref.quote)}
const install=process.argv.includes('--install-local'),root=path.resolve('../..'),test=path.join(root,'work','sample-materials-'+Date.now()),out=path.join(root,'outputs','海京文舟-'+JSON.parse(fs.readFileSync('package.json')).version,'实际界面');fs.mkdirSync(out,{recursive:true})
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE
if(!install)env.WENZHOU_LIBRARY_ROOT=path.join(test,'作品');else delete env.WENZHOU_LIBRARY_ROOT
const exe=process.env.WENZHOU_TEST_EXE,app=await electron.launch({executablePath:exe||path.resolve('../electron-runtime/electron.exe'),args:[...(exe?[]:[path.resolve('build-wenzhou-app')]),...(!install?['--user-data-dir='+path.join(test,'profile')]:[])],env})
const result={installLocal:install,checks:[],errors:[]},pass=text=>{result.checks.push(text);console.log('PASS '+text)}
const refText=refs=>refs.map(e=>'第'+e.chapter+'章｜“'+e.quote.replace(/\n+/g,' ').trim()+'”').join('\n')
const people=data.people.map(({key,evidence,...person})=>({...person,confirmed:person.confirmed+'\n\n原文依据（辅助提取，待核对）：\n'+refText(evidence)}))
const scenes=data.scenes.map(({evidence,...scene})=>({...scene,summary:scene.summary+'\n\n原文依据：'+refText(evidence)}))
const relationships=data.relationships.map(({evidence,...relation})=>({...relation,notes:relation.notes+'\n\n原文依据：'+refText(evidence)}))
const unchanged=[]
function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isDirectory())walk(file);else unchanged.push({file,hash:sha(fs.readFileSync(file))})}}
try{
 const p=await app.firstWindow();p.on('pageerror',e=>result.errors.push(e.message));await p.waitForSelector('.wz-shelf');const before=await p.evaluate(()=>window.wenzhou.boot());assert.equal(before.version,JSON.parse(fs.readFileSync('package.json')).version)
 let project
 if(install){assert.ok(m.localBook?.id,'缺少本机示例导入记录');project=await p.evaluate(id=>window.wenzhou.openBook(id),m.localBook.id);assert.equal(project.book.title,m.localBook.title)}
 else{await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},m.archivePath);project=await p.evaluate(()=>window.wenzhou.restoreBackup())}
 const id=project.book.id
 assert.deepEqual(project.chapters.map(c=>sha(c.body)),m.chapters.map(c=>c.sha256),'示例正文已有变化，停止导入以免引用错位')
 // Preflight every collision before any metadata write. A manually edited or deleted prior import is never overwritten.
 for(const [existing,desired] of [[project.book.people,people],[project.book.scenes,scenes],[project.book.relationships||[],relationships]])for(const entry of desired){const current=existing.find(x=>x.id===entry.id);if(current)for(const key of Object.keys(current))assert.deepEqual(current[key],entry[key],'已有提取条目已修改：'+(entry.name||entry.title||entry.label));if(!current&&entry.name)assert.ok(!existing.some(x=>x.name===entry.name),'已有同名人物：'+entry.name)}
 let world=project.book.world
 if(world.includes('# 《边城》故事资料｜原文提取候选'))assert.ok(world.endsWith(data.worldDocument),'已有世界资料被修改，停止覆盖')
 else world=world?world+'\n\n---\n\n'+data.worldDocument:data.worldDocument
 if(install)for(const book of before.library)if(fs.existsSync(book.folder)&&book.id!==id)walk(book.folder)
 for(const chapter of project.chapters)unchanged.push({file:path.join(project.folder,'chapters',chapter.id+'.json'),hash:sha(fs.readFileSync(path.join(project.folder,'chapters',chapter.id+'.json')))})
 result.beforeBackup=await p.evaluate(id=>window.wenzhou.backup(id),id)
 for(const person of people)if(!project.book.people.some(x=>x.id===person.id))await p.evaluate(({id,person})=>window.wenzhou.mutateBook(id,{kind:'person',person}),{id,person})
 for(const scene of scenes)if(!project.book.scenes.some(x=>x.id===scene.id))await p.evaluate(({id,scene})=>window.wenzhou.mutateBook(id,{kind:'scene',scene}),{id,scene})
 for(const relationship of relationships)if(!(project.book.relationships||[]).some(x=>x.id===relationship.id))await p.evaluate(({id,relationship})=>window.wenzhou.mutateBook(id,{kind:'relationship',relationship}),{id,relationship})
 if(world!==project.book.world)await p.evaluate(({id,world})=>window.wenzhou.mutateBook(id,{kind:'edit-book',patch:{world}}),{id,world})
 project=await p.evaluate(id=>window.wenzhou.openBook(id),id)
 for(const [key,entries] of [['people',people],['scenes',scenes],['relationships',relationships]])for(const entry of entries)assert.ok(project.book[key].some(x=>x.id===entry.id))
 pass('11个人物/动物角色、21章大纲和17条关系导入，87处原文引文精确可定位')
 await p.reload();await p.getByRole('button',{name:'打开作品 '+project.book.title,exact:true}).click();const nav=p.getByRole('navigation',{name:'作品页面'});await p.getByRole('button',{name:'第1章 一 定稿',exact:true}).click()
 await nav.getByRole('button',{name:'大纲',exact:true}).click();await expect(p.locator('.scene-card')).toHaveCount(1);await expect(p.locator('.scene-card')).toContainText('渡口人家与翠翠身世');await p.getByRole('button',{name:'第21章 二十一 定稿',exact:true}).click();await nav.getByRole('button',{name:'大纲',exact:true}).click();await expect(p.locator('.scene-card')).toContainText('守渡与未定的归期');await p.screenshot({path:path.join(out,'边城-章节大纲.png')})
 await nav.getByRole('button',{name:'人物与设定',exact:true}).click();await expect(p.locator('.person-list-item')).toHaveCount(11);await expect(p.locator('.person-document')).toContainText('原文依据');await p.screenshot({path:path.join(out,'边城-人物原文依据.png')})
 await p.getByRole('button',{name:'人物关系网',exact:true}).click();await expect(p.locator('.graph-node')).toHaveCount(11);await expect(p.locator('.graph-edge')).toHaveCount(17);await p.getByRole('button',{name:'适应关系网',exact:true}).click();await p.screenshot({path:path.join(out,'边城-人物关系网.png')})
 await p.getByRole('button',{name:'地点与世界设定',exact:true}).click();await expect(p.locator('.markdown-document')).toContainText('银手镯（非翠翠所有）');await expect(p.locator('.markdown-document')).toContainText('茨滩');await p.screenshot({path:path.join(out,'边城-地点时间与服饰.png')})
 pass('大纲、人物、关系网、地点与世界设定实际界面可查，服饰与时间资料保留出处')
 if(!install){
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,900));await nav.getByRole('button',{name:'正文',exact:true}).click();await p.getByRole('button',{name:'第10章 十 定稿',exact:true}).click()
  const scroll=p.locator('.manuscript-scroll'),samples=[]
  for(const theme of ['paper','pure','graphite','night','sage','sand','mist','plum']){
   await p.evaluate(theme=>window.wenzhou.preferences({theme}),theme);await p.reload();await p.getByRole('button',{name:'打开作品 '+project.book.title,exact:true}).click();await p.getByRole('button',{name:'第10章 十 定稿',exact:true}).click()
   const style=await scroll.evaluate(el=>{const base=getComputedStyle(el),bar=getComputedStyle(el,'::-webkit-scrollbar'),thumb=getComputedStyle(el,'::-webkit-scrollbar-thumb'),track=getComputedStyle(el,'::-webkit-scrollbar-track'),button=getComputedStyle(el,'::-webkit-scrollbar-button');return{theme:document.querySelector('.wz-app').dataset.theme,width:bar.width,display:bar.display,radius:thumb.borderRadius,thumb:thumb.backgroundColor,track:track.backgroundColor,button:button.display,overflow:el.scrollHeight>el.clientHeight,scrollbarWidth:base.scrollbarWidth,gutter:base.scrollbarGutter}})
   assert.equal(style.width,'10px');assert.equal(style.display,'block');assert.equal(style.radius,'999px');assert.equal(style.track,'rgba(0, 0, 0, 0)');assert.equal(style.button,'none');assert.equal(style.overflow,true);assert.notEqual(style.scrollbarWidth,'none');samples.push(style)
   await scroll.hover();await p.mouse.wheel(0,420);await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(100)
   if(['pure','graphite'].includes(theme))await p.screenshot({path:path.join(out,'边城-正文滚动条-'+theme+'.png')})
  }
  assert.ok(new Set(samples.map(s=>s.thumb)).size>3);result.scrollbarSamples=samples
  // Mouse drag the native thumb on the actual scroll rail, no simulated viewport resizing.
  await scroll.evaluate(el=>el.scrollTop=0);const box=await scroll.boundingBox(),size=await scroll.evaluate(el=>({total:el.scrollHeight,height:el.clientHeight})),thumb=(size.height-20)*size.height/size.total
  await p.mouse.move(box.x+box.width-5,box.y+10+thumb/2);await p.mouse.down();await p.mouse.move(box.x+box.width-5,box.y+10+thumb/2+100,{steps:10});await p.mouse.up();await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(100)
  await p.locator('.cm-content').press('Control+End');await expect(p.locator('.cm-line').last()).toContainText(original.chapters[9].body.split('\n').at(-1).slice(-30));pass('八套主题圆角细滚动条、透明轨道、无箭头、滚轮/原生拖动/键盘滚动均生效')
 }
 for(const file of unchanged)assert.equal(sha(fs.readFileSync(file.file)),file.hash)
 if(install){const after=await p.evaluate(()=>window.wenzhou.boot());assert.deepEqual(after.preferences,before.preferences);assert.equal(after.todayWords,before.todayWords)}
 assert.equal(sha(fs.readFileSync(m.archivePath)),m.archiveSha256);assert.equal(sha(fs.readFileSync(m.originalPath)),m.sourceSha256);assert.deepEqual(result.errors,[])
 result.backupPath=await p.evaluate(id=>window.wenzhou.backup(id),id);result.bookId=id;result.folder=project.folder;result.unchangedFileCount=unchanged.length;result.result='PASS'
 pass('提取前后正文与原文基准未变，其他作品未改动；保留导入前和导入后整本备份')
}catch(error){result.result='FAIL';result.error=String(error);throw error}finally{fs.writeFileSync(path.join(root,'work',install?'biancheng-materials-local-latest.json':'biancheng-materials-check-latest.json'),JSON.stringify(result,null,2));await app.close()}
