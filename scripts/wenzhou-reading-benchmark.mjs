import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import {build} from 'esbuild'
import {_electron as electron} from 'playwright'
import {expect} from 'playwright/test'
import assert from 'node:assert/strict'
const root=path.resolve('../..'),version=JSON.parse(fs.readFileSync('package.json')).version,test=path.join(root,'work','reading-benchmark-'+Date.now()),out=path.join(root,'outputs','海京文舟-'+version)
fs.mkdirSync(test,{recursive:true});fs.mkdirSync(out,{recursive:true})
await build({entryPoints:['electron/wenzhou/storage.ts'],outfile:path.join(test,'storage.mjs'),bundle:true,platform:'node',format:'esm',banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'}})
const {LocalWritingStore}=await import(pathToFileURL(path.join(test,'storage.mjs')).href),profile=path.join(test,'profile'),library=path.join(test,'作品'),store=new LocalWritingStore(profile,library)
console.log('准备生成文本：300章百万字长书、20万字单章及600条批注。')
const content=(chapter,paragraphs)=>Array.from({length:paragraphs},(_,i)=>`第${chapter}章第${String(i).padStart(4,'0')}段，${'海风吹过码头，故事中的人静静等待归航。'.repeat(5)}`).join('\n')
const long=store.create({title:'基准长书',author:'生成文本',description:'性能基准，不含用户书稿',targetWords:0},Array.from({length:300},(_,i)=>({title:'海上来信'+i,content:content(i,40)})))
const heavy=store.create({title:'基准长章批注',author:'生成文本',description:'性能基准，不含用户书稿',targetWords:0},[{title:'长章',content:content(1,1900)}]),c=heavy.chapters[0],stamp=new Date().toISOString()
heavy.book.annotations=Array.from({length:600},(_,i)=>{const from=Math.floor(i*c.body.length/601),to=from+18;return{id:randomUUID(),source:{chapterId:c.id,from,to,quote:c.body.slice(from,to),prefix:c.body.slice(Math.max(0,from-32),from),suffix:c.body.slice(to,to+32)},color:['yellow','green','blue','purple','orange','red'][i%6],style:'highlight',note:'生成批注'+i,createdAt:stamp,updatedAt:stamp}})
fs.writeFileSync(path.join(heavy.folder,'book.json'),JSON.stringify(heavy.book));store.open(heavy.book.id)
const report={version,date:new Date().toISOString(),machine:{platform:process.platform,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,ramGiB:Math.round(os.totalmem()/2**30)},fixture:{chapters:long.chapters.length,longBookCharacters:long.chapters.reduce((n,c)=>n+c.body.length,0),longChapterCharacters:c.body.length,paragraphs:1900,annotations:600},measurements:[],errors:[],testRoot:test,kind:process.env.WENZHOU_TEST_EXE?'installed':'development'}
const env={...process.env,WENZHOU_LIBRARY_ROOT:library};delete env.ELECTRON_RUN_AS_NODE
let app,page
async function measure(name,action){console.log('测量 '+name);const start=performance.now();const value=await action();report.measurements.push({name,ms:Math.round(performance.now()-start),...(value||{})});console.log(JSON.stringify(report.measurements.at(-1)))}
async function paint(){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))}
async function settings(mode){await page.locator('.reader-actions').getByRole('button',{name:'阅读设置',exact:true}).click();await page.getByRole('button',{name:mode,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'完成',exact:true}).click();await paint()}
try{
 await measure('启动至书架可交互',async()=>{app=await electron.launch({executablePath:process.env.WENZHOU_TEST_EXE||path.resolve('../electron-runtime/electron.exe'),args:[...(process.env.WENZHOU_TEST_EXE?[]:[path.resolve('build-wenzhou-app')]),'--user-data-dir='+profile],env});page=await app.firstWindow();page.setDefaultTimeout(20000);page.on('pageerror',e=>report.errors.push(e.message));await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.setContentSize(1500,960);w.show();w.focus()});await page.waitForSelector('.wz-shelf');await paint()})
 await measure('百万字长书后端读取',async()=>{const p=await page.evaluate(id=>window.wenzhou.openBook(id),long.book.id);assert.equal(p.chapters.length,300)})
 await measure('百万字长书打开并绘制首章',async()=>{await page.getByRole('button',{name:'阅读作品 基准长书',exact:true}).click();await expect(page.locator('.reader-prose p')).toHaveCount(40);await paint()})
 await measure('长书目录跳到第300章',async()=>{await page.locator('.reader-contents .chapter-row').last().click();await expect(page.locator('.reader-chapter-heading h1')).toContainText('海上来信299');await paint()})
 await measure('长书全文搜索',async()=>{await page.locator('.reader-scroll').focus();await page.keyboard.press('Control+k');await page.getByRole('textbox',{name:'搜索章节、正文、人物或功能',exact:true}).fill('第278章第0030段');await expect(page.getByRole('option').first()).toBeVisible();await page.keyboard.press('Escape')})
 await page.getByRole('button',{name:'返回书架',exact:true}).click()
 await measure('20万字长章及600批注打开绘制',async()=>{await page.getByRole('button',{name:'阅读作品 基准长章批注',exact:true}).click();await expect(page.locator('.reader-prose p')).toHaveCount(1900);assert.equal(await page.locator('.reader-annotation').evaluateAll(els=>new Set(els.map(el=>el.dataset.annotationId)).size),600);await paint()})
 await measure('长章单页重排',async()=>{await settings('单页');await expect(page.locator('.reader-scroll')).toHaveAttribute('data-layout','single')})
 await measure('长章连续翻10页',async()=>{await page.locator('.reader-scroll').focus();for(let i=0;i<10;i++)await page.keyboard.press('PageDown');await paint();const index=await page.locator('.reader-scroll').getAttribute('data-page-index');assert.equal(Number(index),10)})
 await measure('长章双页重排',async()=>{await settings('双页');await expect(page.locator('.reader-scroll')).toHaveAttribute('data-page-columns','2')})
 await measure('长章字号变化重排',async()=>{await page.locator('.reader-actions').getByRole('button',{name:'阅读设置',exact:true}).click();await page.getByRole('button',{name:'面板增大阅读字号',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'完成',exact:true}).click();await paint()})
 await measure('600批注面板显示',async()=>{await page.locator('.reader-actions').getByRole('button',{name:/^批注 /}).click();await expect(page.locator('.annotation-list article')).toHaveCount(600);await paint()})
 report.memory=await app.evaluate(({app})=>({electronProcesses:app.getAppMetrics().length,workingSetMiB:Math.round(app.getAppMetrics().reduce((n,p)=>n+(p.memory?.workingSetSize||0),0)/1024)}));assert.deepEqual(report.errors,[]);report.result='PASS'
}catch(e){report.result='FAIL';report.error=String(e);throw e}finally{fs.writeFileSync(path.join(out,'阅读性能基准-'+report.kind+'.json'),JSON.stringify(report,null,2));if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{})}
