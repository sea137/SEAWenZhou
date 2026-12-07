import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const root=path.resolve('../..'),version=JSON.parse(fs.readFileSync('package.json')).version,test=path.join(root,'work','v5-check-'+Date.now()),out=path.join(root,'outputs','海京文舟-'+version,'实际界面')
fs.mkdirSync(test,{recursive:true});fs.mkdirSync(out,{recursive:true})
const env={...process.env,WENZHOU_LIBRARY_ROOT:path.join(test,'资料','作品')};delete env.ELECTRON_RUN_AS_NODE
const executable=process.env.WENZHOU_TEST_EXE||path.join(root,'work','electron-runtime','electron.exe')
let app,page,bookId;const result={version,test,checks:[],errors:[]};const pass=name=>{result.checks.push(name);console.log('PASS '+name)}
const launch=async()=>{app=await electron.launch({executablePath:executable,args:[...(process.env.WENZHOU_TEST_EXE?[]:[path.resolve('build-wenzhou-app')]),'--user-data-dir='+path.join(test,'profile')],env});page=await app.firstWindow();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1600,1000));await page.bringToFront();page.on('pageerror',e=>result.errors.push(e.message));await expect(page.getByRole('heading',{name:'我的书架',exact:true})).toBeVisible();await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1})})}
const openGraph=async()=>{await page.getByRole('navigation',{name:'作品页面'}).getByRole('button',{name:'人物与设定',exact:true}).click();await page.getByRole('button',{name:'人物关系网',exact:true}).click();await expect(page.locator('.relationship-canvas')).toBeVisible()}
try{
  await launch();await page.getByRole('button',{name:'新建作品',exact:true}).first().click();await page.getByLabel('作品名称',{exact:true}).fill('雾港来信 · 关系演示');await page.getByLabel('作者 / 笔名').fill('海京');await page.getByRole('button',{name:'创建并开始写作'}).click();await expect(page.locator('.cm-content')).toBeVisible()
  bookId=await page.evaluate(async()=>(await window.wenzhou.boot()).library[0].id)
  const fixture=await page.evaluate(async id=>{
    const api=window.wenzhou,names=['林舟','周棠','陈渊','沈珩','秦渺','顾长安','旅人'],roles=['主角','同行者','对手','长辈','调查员','线人','未关联人物'],ids=names.map(()=>crypto.randomUUID())
    for(let i=0;i<names.length;i++)await api.mutateBook(id,{kind:'person',person:{id:ids[i],name:names[i],role:roles[i],age:'',identity:'雾港居民',goal:'寻找来信背后的真相。',conflict:'',habits:'',confirmed:'',tentative:'',relations:'',graphPosition:{x:[280,500,520,130,730,740,100][i],y:[280,130,420,210,120,490,520][i]}}})
    const links=[[0,1,'共同调查','ally'],[0,2,'相互试探','conflict'],[0,3,'旧日师徒','family'],[1,4,'同门','family'],[2,5,'暗中合作','ally']]
    for(const [a,b,label,kind] of links)await api.mutateBook(id,{kind:'relationship',relationship:{id:crypto.randomUUID(),from:ids[a],to:ids[b],label,kind}})
    await api.preferences({theme:'night',rightPanelWidth:350});return {ids,names}
  },bookId)
  await page.reload();await page.getByRole('heading',{name:'我的书架',exact:true}).waitFor()
  await page.getByRole('heading',{name:'我的书架',exact:true}).hover();await expect.poll(()=>page.locator('.book-cover-actions').evaluate(el=>getComputedStyle(el).opacity)).toBe('0')
  await expect(page.locator('.book-card>.edit-cover-button')).toHaveCount(0);await expect(page.locator('.book-card-title button[aria-label^="将 "]')).toHaveCount(0)
  await page.locator('.book-cover-area').hover();await expect.poll(()=>page.locator('.book-cover-actions').evaluate(el=>getComputedStyle(el).opacity)).toBe('1')
  await page.screenshot({path:path.join(out,'01-封面悬停操作.png')})
  await page.getByRole('button',{name:'编辑封面 雾港来信 · 关系演示',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.locator('.wz-shelf')).toBeVisible();await page.getByRole('button',{name:'取消',exact:true}).click()
  await page.getByRole('heading',{name:'我的书架',exact:true}).hover();await page.locator('.cover-button').focus();await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'编辑封面 雾港来信 · 关系演示',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'取消',exact:true}).click()
  pass('编辑/删除仅在封面内，悬停与键盘聚焦可用，图标点击不会打开正文')
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:0})});await page.locator('.book-cover-area').hover();await page.getByRole('button',{name:'将 雾港来信 · 关系演示 移入回收站',exact:true}).click();expect((await page.evaluate(()=>window.wenzhou.boot())).library[0].deletedAt).toBeUndefined()
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1})});await page.getByRole('button',{name:'将 雾港来信 · 关系演示 移入回收站',exact:true}).click();await expect(page.locator('.book-card')).toHaveCount(0)
  await page.evaluate(id=>window.wenzhou.trashBook(id,true),bookId);await page.reload();await page.getByRole('button',{name:'打开作品 雾港来信 · 关系演示',exact:true}).click();await openGraph()
  pass('悬停删除保留确认，可取消，确认后进入回收站并可恢复')
  await expect(page.locator('.graph-node')).toHaveCount(7);await expect(page.locator('.graph-edge')).toHaveCount(5)
  const before=(await page.evaluate(id=>window.wenzhou.openBook(id),bookId)).book.people.map(p=>p.graphPosition)
  await page.getByRole('button',{name:'人物中心',exact:true}).click();await expect(page.locator('.graph-node')).toHaveCount(4);await expect(page.locator('.graph-node[data-level="0"]')).toHaveAttribute('data-person-id',fixture.ids[0])
  await page.getByLabel('关系展开范围').selectOption('2');await expect(page.locator('.graph-node')).toHaveCount(6)
  await page.getByRole('button',{name:'放大画布',exact:true}).click();await expect(page.locator('.relationship-page')).toHaveClass(/graph-expanded/);await page.screenshot({path:path.join(out,'02-人物中心与二级关系.png')});await page.keyboard.press('Escape');await expect(page.locator('.relationship-page')).not.toHaveClass(/graph-expanded/)
  await page.getByRole('button',{name:'亲缘 / 师承',exact:true}).click();await expect(page.locator('.graph-node')).toHaveCount(4);await page.getByRole('button',{name:'亲缘 / 师承',exact:true}).click()
  await page.getByRole('button',{name:'人物节点 周棠',exact:true}).click();await expect(page.getByLabel('关系中心人物')).toHaveValue(fixture.ids[1]);expect((await page.evaluate(id=>window.wenzhou.openBook(id),bookId)).book.people.map(p=>p.graphPosition)).toEqual(before)
  pass('一至二级按最短路径展开，类型筛选和点击换中心有效，不改手动位置')
  await page.getByRole('button',{name:'全貌',exact:true}).click();await page.getByRole('button',{name:'适应关系网',exact:true}).click()
  const node=page.getByRole('button',{name:'人物节点 林舟',exact:true}),bounds=await node.boundingBox();await page.mouse.move(bounds.x+45,bounds.y+25);await page.mouse.down();await page.mouse.move(bounds.x+95,bounds.y+65,{steps:8});await page.mouse.up()
  await expect.poll(async()=>(await page.evaluate(id=>window.wenzhou.openBook(id),bookId)).book.people[0].graphPosition.x).not.toBe(before[0].x)
  const manual=(await page.evaluate(id=>window.wenzhou.openBook(id),bookId)).book.people[0].graphPosition
  await node.dblclick();await expect(page.getByLabel('关系中心人物')).toHaveValue(fixture.ids[0])
  await page.getByRole('button',{name:'全貌',exact:true}).click();await page.getByRole('button',{name:'适应关系网',exact:true}).click();await page.getByRole('button',{name:'建立关系',exact:true}).click()
  const form=page.getByRole('dialog');await form.getByLabel('人物甲').selectOption(fixture.ids[1]);await form.getByLabel('人物乙').selectOption(fixture.ids[0]);await form.getByLabel('关系描述').fill('单方面倾慕');await form.getByLabel('关系类型').selectOption('romance');await form.getByLabel('关系方向').selectOption('forward');await form.getByLabel('关系说明').fill('周棠从未说出口。林舟对此并不知情。');await form.getByRole('button',{name:'保存关系',exact:true}).click()
  const edge=page.getByRole('button',{name:'关系 单方面倾慕',exact:true});await expect(edge).toBeVisible();await expect(edge.locator('.relationship-stroke')).toHaveAttribute('marker-end','url(#relation-arrow-romance)');await expect(page.locator('.relationship-notes')).toContainText('林舟对此并不知情')
  await page.screenshot({path:path.join(out,'03-方向与关系说明.png')});await page.getByRole('button',{name:'删除关系',exact:true}).click();await expect(edge).toHaveCount(0)
  await page.getByRole('button',{name:'作品回收站',exact:true}).click();await page.getByRole('button',{name:'恢复人物关系 单方面倾慕',exact:true}).click();await page.getByRole('button',{name:'返回作品',exact:true}).click();await openGraph();await expect(page.getByRole('button',{name:'关系 单方面倾慕',exact:true})).toBeVisible()
  pass('全貌拖动落盘、双击切换中心，单向关系/说明保存、删除和恢复可用')
  await app.close();await launch();const restored=await page.evaluate(id=>window.wenzhou.openBook(id),bookId);expect(restored.book.people[0].graphPosition).toEqual(manual);expect(restored.book.relationships.find(r=>r.label==='单方面倾慕')).toMatchObject({direction:'forward',notes:'周棠从未说出口。林舟对此并不知情。'})
  expect(result.errors).toEqual([]);pass('重启保留新旧关系与原布局，无渲染异常');result.status='PASS'
}catch(error){result.status='FAIL';result.error=String(error);await page?.screenshot({path:path.join(test,'failure.png')});throw error}
finally{fs.writeFileSync(path.join(root,'work','v5-check-latest.json'),JSON.stringify(result,null,2));await app?.close()}
