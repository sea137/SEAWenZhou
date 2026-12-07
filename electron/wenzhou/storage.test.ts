import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { LocalWritingStore, atomicJson } from './storage'
import { countWords, type Chapter, type Book, type ExportOptions } from '../../src/wenzhou/types'
import { renderExport } from '../../src/wenzhou/export-text'

let root: string, store: LocalWritingStore
const testRoot = path.resolve('..', 'wenzhou-test-data')
beforeEach(() => { fs.mkdirSync(testRoot, { recursive: true }); root = fs.mkdtempSync(path.join(testRoot, 'case-')); store = new LocalWritingStore(path.join(root, 'profile'), path.join(root, '文舟', '作品')) })
afterEach(() => { vi.restoreAllMocks(); if (path.dirname(path.resolve(root)) !== testRoot || !path.basename(root).startsWith('case-')) throw new Error('Unsafe test cleanup path'); fs.rmSync(root, { recursive: true, force: true }) })
const create = () => store.create({ title: '雾港来信', author: '海京', description: '测试作品', targetWords: 200000 })

describe('本地作品的真实文件保存与恢复', () => {
  it('关系方向、情感分类与说明随备份恢复，旧关系仍可读取', () => {
    const p=create(), a=randomUUID(), b=randomUUID()
    const person=(id:string)=>({id,name:id,role:'',age:'',identity:'',goal:'',conflict:'',habits:'',confirmed:'',tentative:'',relations:''})
    store.mutate(p.book.id,{kind:'person',person:person(a)});store.mutate(p.book.id,{kind:'person',person:person(b)})
    const relation={id:randomUUID(),from:a,to:b,label:'单方面倾慕',kind:'romance' as const,direction:'forward' as const,notes:'只有人物甲知道。'}
    store.mutate(p.book.id,{kind:'relationship',relationship:relation})
    const old={id:randomUUID(),from:b,to:a,label:'旧友',kind:'ally' as const}
    store.mutate(p.book.id,{kind:'relationship',relationship:old})
    expect(store.restoreBackup(store.backup(p.book.id)).book.relationships).toEqual([relation,old])
    expect(()=>store.mutate(p.book.id,{kind:'relationship',relationship:{...relation,direction:'bad' as any}})).toThrow('方向')
    expect(store.open(p.book.id).book.relationships?.[0]).toEqual(relation)
  })
  it('封面随作品、书架和备份持久化，非法远程图片不写入文件', () => {
    const p = create(), cover = { tone: 2, image: 'data:image/jpeg;base64,/9j/2Q==', fit: 'contain' as const }
    store.mutate(p.book.id, { kind: 'edit-cover', cover, title: '新书名', author: '新笔名' })
    expect(store.open(p.book.id).book.cover).toEqual(cover)
    expect(store.library()[0].cover).toEqual(cover)
    const restored = store.restoreBackup(store.backup(p.book.id))
    expect(restored.book.cover).toEqual(cover)
    expect(restored.book.author).toBe('新笔名')
    const before = fs.readFileSync(path.join(p.folder, 'book.json'), 'utf8')
    expect(() => store.mutate(p.book.id, { kind: 'edit-cover', cover: { ...cover, image: 'https://example.com/a.jpg' }, title: '不要写入', author: '' })).toThrow('本地图片')
    expect(fs.readFileSync(path.join(p.folder, 'book.json'), 'utf8')).toBe(before)
    store.mutate(p.book.id, { kind: 'edit-cover', cover: { tone: 0, image: '', fit: 'contain' }, title: p.book.title, author: p.book.author })
    expect(store.open(p.book.id).book.cover?.image).toBe('')
  })
  it('彻底删除仅接受回收站身份，删除章节原文、历史及关联场景，独立备份保留', () => {
    const p = create(), chapter = p.chapters[0]
    store.saveChapter(p.book.id, { ...chapter, body: '需要真正删除的原文。' }, 0)
    store.snapshot(p.book.id, chapter.id)
    const scene = { id: randomUUID(), chapterId: chapter.id, title: '关联场景', summary: '概要', pov: '', place: '', time: '', conflict: '' }
    store.mutate(p.book.id, { kind: 'scene', scene })
    const target = { kind: 'chapter' as const, bookId: p.book.id, id: chapter.id }
    expect(() => store.purge([target])).toThrow('不能彻底删除')
    const backup = store.backup(p.book.id)
    store.mutate(p.book.id, { kind: 'trash-chapter', chapterId: chapter.id })
    store.purge([target, target])
    expect(fs.existsSync(path.join(p.folder, 'chapters', chapter.id + '.json'))).toBe(false)
    expect(fs.existsSync(path.join(p.folder, 'chapters', chapter.id + '.json.previous'))).toBe(false)
    expect(fs.existsSync(path.join(p.folder, 'history', chapter.id))).toBe(false)
    expect(fs.existsSync(path.join(p.folder, 'book.json.previous'))).toBe(false)
    expect(store.open(p.book.id).book.scenes).toHaveLength(0)
    expect(store.open(p.book.id).book.chapterIds).toHaveLength(0)
    expect(fs.existsSync(backup)).toBe(true)
  })
  it('彻底删除人物连同关系删除，整卷删除移除其所有章节，作品删除移除整个目录和索引', () => {
    const p = create(), a = randomUUID(), b = randomUUID()
    const person = (id: string) => ({ id, name: '人物', role: '', age: '', identity: '', goal: '', conflict: '', habits: '', confirmed: '', tentative: '', relations: '' })
    store.mutate(p.book.id, { kind: 'person', person: person(a) }); store.mutate(p.book.id, { kind: 'person', person: person(b) })
    store.mutate(p.book.id, { kind: 'relationship', relationship: { id: randomUUID(), from: a, to: b, label: '伙伴', kind: 'ally' } })
    store.mutate(p.book.id, { kind: 'trash-person', id: a }); store.purge([{ kind: 'person', bookId: p.book.id, id: a }])
    expect(store.open(p.book.id).book.people.map(p => p.id)).toEqual([b]); expect(store.open(p.book.id).book.relationships).toHaveLength(0)
    store.mutate(p.book.id, { kind: 'add-volume', title: '新卷' }); store.mutate(p.book.id, { kind: 'trash-volume', volumeId: p.book.volumes[0].id })
    store.purge([{ kind: 'volume', bookId: p.book.id, id: p.book.volumes[0].id }])
    expect(store.open(p.book.id).chapters).toHaveLength(0)
    expect(fs.existsSync(path.join(p.folder, 'chapters', p.chapters[0].id + '.json'))).toBe(false)
    expect(() => store.purge([{ kind: 'book', bookId: p.book.id, id: p.book.id }])).toThrow('只能彻底删除')
    store.trashBook(p.book.id); store.purge([{ kind: 'book', bookId: p.book.id, id: p.book.id }])
    expect(fs.existsSync(p.folder)).toBe(false); expect(store.library()).toHaveLength(0)
  })
  it('布局设置向后兼容并拒绝重复导航、越界侧栏及非法删除身份', () => {
    atomicJson(store.preferencesFile, { theme: 'night', fontFamily: '宋体', fontSize: 20 })
    expect(store.preferences()).toMatchObject({ navigationPosition: 'top', leftPanelWidth: 258, rightPanelHidden: false })
    expect(store.preferences({ navigationPosition: 'left', navigationOrder: ['ideas','write','outline','people','history'], leftPanelWidth: 380, rightPanelHidden: true, fontSize: 72 })).toMatchObject({ leftPanelWidth: 380, rightPanelHidden: true, fontSize: 72 })
    expect(() => store.preferences({ navigationOrder: ['write','write','outline','people','history'] })).toThrow('导航顺序')
    expect(() => store.preferences({ leftPanelWidth: 9999 })).toThrow('范围')
    expect(() => store.purge([{ kind: 'book', bookId: '../', id: '../' }])).toThrow('身份')
  })
  it('资料删除可恢复，人物连线和位置经过备份恢复后仍保留', () => {
    const p = create(), a = randomUUID(), b = randomUUID(), edge = randomUUID(), scene = randomUUID()
    const person = (id: string, name: string) => ({ id, name, role: '', age: '', identity: '', goal: '', conflict: '', habits: '', confirmed: '', tentative: '', relations: '' })
    store.mutate(p.book.id, { kind: 'person', person: person(a, '甲') })
    store.mutate(p.book.id, { kind: 'person', person: person(b, '乙') })
    store.mutate(p.book.id, { kind: 'relationship', relationship: { id: edge, from: a, to: b, label: '同盟', kind: 'ally' } })
    store.mutate(p.book.id, { kind: 'move-person', id: a, x: 175, y: 290 })
    store.mutate(p.book.id, { kind: 'scene', scene: { id: scene, chapterId: p.chapters[0].id, title: '码头', summary: '原始概要', pov: '', place: '', time: '', conflict: '' } })
    for (const [kind, id] of [['person', a], ['scene', scene], ['relationship', edge]] as const) {
      store.mutate(p.book.id, { kind: `trash-${kind}`, id })
      store.mutate(p.book.id, { kind: `restore-${kind}`, id })
    }
    const restored = store.restoreBackup(store.backup(p.book.id))
    expect(restored.book.people[0]).toMatchObject({ name: '甲', graphPosition: { x: 175, y: 290 } })
    expect(restored.book.people[0].deletedAt).toBeUndefined()
    expect(restored.book.scenes[0]).toMatchObject({ summary: '原始概要' })
    expect(restored.book.relationships?.[0]).toMatchObject({ label: '同盟', from: a, to: b })
    expect(() => store.mutate(p.book.id, { kind: 'relationship', relationship: { id: randomUUID(), from: a, to: a, label: '错误', kind: 'other' } })).toThrow('不同')
  })
  it('整卷回收和恢复不会复活原先单独删除的章节，至少保留一个卷', () => {
    const p = create(), first = p.chapters[0], volumeId = first.volumeId
    expect(() => store.mutate(p.book.id, { kind: 'trash-volume', volumeId })).toThrow('至少保留')
    const second = store.mutate(p.book.id, { kind: 'add-chapter', volumeId, title: '单独回收章节' }).chapters[1]
    store.mutate(p.book.id, { kind: 'trash-chapter', chapterId: second.id })
    store.mutate(p.book.id, { kind: 'add-volume', title: '第二卷' })
    store.mutate(p.book.id, { kind: 'rename-volume', volumeId, title: '旧城' })
    const trashed = store.mutate(p.book.id, { kind: 'trash-volume', volumeId })
    expect(trashed.chapters.every(c => c.deletedAt)).toBe(true)
    expect(() => store.mutate(p.book.id, { kind: 'restore-chapter', chapterId: first.id })).toThrow('先恢复')
    const restored = store.mutate(p.book.id, { kind: 'restore-volume', volumeId })
    expect(restored.chapters[0].deletedAt).toBeUndefined()
    expect(restored.chapters[1].deletedAt).toBeTruthy()
    expect(restored.book.volumes[0].title).toBe('旧城')
  })
  it('旧主题设置兼容新增皮肤，世界观 Markdown 原文不被排版改写', () => {
    const p = create(), world = '# 世界\n\n| 规则 | 含义 |\n|---|---|\n| 极斗 | 赛事 |\n\n> 原文引用。'
    store.mutate(p.book.id, { kind: 'edit-book', patch: { world } })
    for (const theme of ['paper','night','sage','pure','graphite','sand','mist','plum','system'] as const) expect(store.preferences({ theme }).theme).toBe(theme)
    expect(new LocalWritingStore(store.profile, store.defaultFolder).open(p.book.id).book.world).toBe(world)
  })
  it('中文、英文和混排计数符合写作口径', () => {
    expect(countWords('你好，世界！')).toBe(4)
    expect(countWords('hello世界，don’t stop! 2026')).toBe(6)
    expect(countWords('　　\n……——，。')).toBe(0)
  })
  it('关闭存储实例后重开，正文、标题、备忘和状态完整保留', () => {
    const p = create(), c = p.chapters[0], body = '傍晚六点，雾气越过码头。\n\nHello，世界。\n第二段保留全角标点：！？'
    const receipt = store.saveChapter(p.book.id, { ...c, title: '无名来信', body, notes: '邮戳来自十年前。', status: 'final' }, 0)
    expect(receipt.chapter.revision).toBe(1)
    store = new LocalWritingStore(store.profile, store.defaultFolder)
    const reopened = store.open(p.book.id)
    expect(reopened.chapters[0]).toMatchObject({ body, title: '无名来信', notes: '邮戳来自十年前。', status: 'final', revision: 1 })
    expect(store.library()[0].wordCount).toBe(countWords(body))
  })
  it('拒绝过期保存，保留磁盘上更新后的正文', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, body: '最新正文' }, 0)
    expect(() => store.saveChapter(p.book.id, { ...c, body: '过期的正文' }, 0)).toThrow('版本已变化')
    expect(store.open(p.book.id).chapters[0].body).toBe('最新正文')
  })
  it('原子替换失败不损坏原文件，也不留下半份临时文件', () => {
    const file = path.join(root, 'atomic.json'); atomicJson(file, { body: '完整原文' })
    vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw Object.assign(new Error('磁盘拒绝替换'), { code: 'EIO' }) })
    expect(() => atomicJson(file, { body: '新文字' })).toThrow()
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).body).toBe('完整原文')
    expect(fs.readdirSync(root).some(name => name.endsWith('.tmp'))).toBe(false)
  })
  it('手动快照可恢复为新草稿，恢复前的正文仍在历史中', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, body: '第一份正文。' }, 0)
    const snap = store.snapshot(p.book.id, c.id).find(s => s.kind === 'manual')!
    const current = store.open(p.book.id).chapters[0]
    store.saveChapter(p.book.id, { ...current, body: '第二份正文。', status: 'final' }, current.revision)
    const result = store.restoreSnapshot(p.book.id, c.id, snap.id)
    expect(result.chapters[0]).toMatchObject({ body: '第一份正文。', status: 'draft', revision: 3 })
    expect(store.history(p.book.id, c.id).some(s => s.body === '第二份正文。' && s.kind === 'restore')).toBe(true)
  })
  it('回收站只改变状态，作品和章节内容可以恢复', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, body: '不能丢的正文。' }, 0)
    store.mutate(p.book.id, { kind: 'trash-chapter', chapterId: c.id })
    expect(store.open(p.book.id).chapters[0].deletedAt).toBeTruthy()
    expect(fs.existsSync(path.join(p.folder, 'chapters', c.id + '.json'))).toBe(true)
    expect(store.mutate(p.book.id, { kind: 'restore-chapter', chapterId: c.id }).chapters[0].body).toBe('不能丢的正文。')
    store.trashBook(p.book.id); expect(store.library()[0].deletedAt).toBeTruthy()
    store.trashBook(p.book.id, true); expect(store.library()[0].deletedAt).toBeUndefined()
  })
  it('完整备份恢复为独立作品，包含人物、场景和历史，原作品不变', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, body: '备份正文', notes: '章节备忘' }, 0)
    store.mutate(p.book.id, { kind: 'person', person: { id: randomUUID(), name: '林舟', role: '主角', age: '27', identity: '', goal: '', conflict: '', habits: '', confirmed: '父亲失踪', tentative: '来信', relations: '' } })
    store.mutate(p.book.id, { kind: 'scene', scene: { id: randomUUID(), chapterId: c.id, title: '柜台上的信', summary: '收到信', pov: '林舟', place: '旅馆', time: '傍晚', conflict: '日期异常' } })
    const backup = store.backup(p.book.id), restored = store.restoreBackup(backup)
    expect(restored.book.id).not.toBe(p.book.id)
    expect(restored.folder).not.toBe(p.folder)
    expect(restored.chapters[0].body).toBe('备份正文')
    expect(restored.book.people[0].name).toBe('林舟')
    expect(restored.book.scenes[0].title).toBe('柜台上的信')
    expect(store.history(restored.book.id, c.id).length).toBeGreaterThan(0)
    expect(store.open(p.book.id).book.title).toBe('雾港来信')
  })
  it('损坏的作品目录报错，不会悄悄重置成空作品', () => {
    const p = create(), file = path.join(p.folder, 'book.json')
    fs.writeFileSync(file, '{broken', 'utf8')
    expect(() => store.open(p.book.id)).toThrow('无法读取')
    expect(fs.readFileSync(file, 'utf8')).toBe('{broken')
  })
  it('拒绝备份中的路径穿越身份', () => {
    const p = create(), file = store.backup(p.book.id), data = JSON.parse(fs.readFileSync(file, 'utf8'))
    data.book.chapterIds[0] = '../../outside'
    fs.writeFileSync(file, JSON.stringify(data))
    expect(() => store.restoreBackup(file)).toThrow('身份无效')
  })
  it('导入 UTF-8 章节和 GB18030 文本，且不计入今日码字', () => {
    const p = create(), file = path.join(root, 'import.txt')
    fs.writeFileSync(file, '第一章 开端\n最初的正文。\n\n第二章 来信\n后来的正文。', 'utf8')
    const imported = store.importText(p.book.id, file)
    expect(imported.chapters.some(c => c.title === '开端' && c.body === '最初的正文。')).toBe(true)
    expect(imported.chapters.some(c => c.title === '来信' && c.body === '后来的正文。')).toBe(true)
    fs.writeFileSync(file, Buffer.from([0xc4, 0xe3, 0xba, 0xc3]))
    expect(store.importText(p.book.id, file).chapters.at(-1)!.body).toBe('你好')
    expect(store.todayWords()).toBe(0)
  })
  it('按目录顺序和定稿筛选导出，预览与真实导出一致', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, title: '开端', body: '甲章正文', status: 'final' }, 0)
    const second = store.mutate(p.book.id, { kind: 'add-chapter', volumeId: c.volumeId, title: '来信' }).chapters[1]
    store.saveChapter(p.book.id, { ...second, body: '乙章草稿' }, 0)
    const options: ExportOptions = { chapterIds: [second.id, c.id], format: 'md', version: 'final', titles: true, indent: false, description: true }
    const result = store.exportText(p.book.id, options)
    expect(result).toContain('甲章正文'); expect(result).not.toContain('乙章草稿')
    expect(result).toBe(renderExport(store.open(p.book.id), options))
    expect(() => store.exportText(p.book.id, { ...options, chapterIds: [] })).toThrow('没有符合条件')
  })
  it('编辑一章时不会读取其他章节正文或全量历史正文', () => {
    const p = create(), first = p.chapters[0]
    const second = store.mutate(p.book.id, { kind: 'add-chapter', volumeId: first.volumeId, title: '第二章' }).chapters[1]
    store.backup(p.book.id)
    const read = vi.spyOn(fs, 'readFileSync')
    store.saveChapter(p.book.id, { ...first, body: '只保存当前这一章。' }, 0)
    expect(read.mock.calls.some(([file]) => String(file).includes(second.id + '.json'))).toBe(false)
  })
  it('大作品打开与连续保存的实测记录', () => {
    const p = create(), stamp = new Date().toISOString(), chapterIds: string[] = []
    for (let index = 0; index < 500; index++) {
      const id = randomUUID(); chapterIds.push(id)
      const chapter: Chapter = { ...p.chapters[0], id, title: `测试章节 ${index + 1}`, body: '雾港来信，故事仍在继续。'.repeat(400), createdAt: stamp, updatedAt: stamp }
      atomicJson(path.join(p.folder, 'chapters', id + '.json'), chapter)
    }
    const book: Book = { ...p.book, chapterIds }; atomicJson(path.join(p.folder, 'book.json'), book)
    const openStart = performance.now(), project = store.open(book.id), openMs = performance.now() - openStart
    store.backup(book.id)
    let chapter = project.chapters[0]; const timings: number[] = []
    for (let i = 0; i < 20; i++) { const start = performance.now(); chapter = store.saveChapter(book.id, { ...chapter, body: chapter.body + '续' }, chapter.revision).chapter; timings.push(performance.now() - start) }
    timings.sort((a, b) => a - b)
    console.log('WENZHOU_PERFORMANCE', JSON.stringify({ chapters: 500, hanCharacters: 500 * countWords(project.chapters[0].body), openMs: +openMs.toFixed(1), saveMedianMs: +timings[10].toFixed(1), saveP95Ms: +timings[18].toFixed(1) }))
    expect(store.open(book.id).chapters[0].body.endsWith('续'.repeat(20))).toBe(true)
  }, 30000)
  it('按身份精确删除快照，其余历史、对应文件与当前正文都保持原样', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    let chapter = store.saveChapter(p.book.id, { ...c, body: '第一份正文。' }, 0).chapter
    const kept = store.snapshot(p.book.id, c.id).find(s => s.kind === 'manual')!
    chapter = store.saveChapter(p.book.id, { ...chapter, body: '第二份正文。', status: 'final' }, chapter.revision).chapter
    const history = store.snapshot(p.book.id, c.id), target = history.find(s => s.kind === 'manual' && s.id !== kept.id)!
    const file = path.join(dir, target.id + '.json')
    fs.copyFileSync(file, file + '.previous')
    const rest = store.deleteSnapshots(p.book.id, c.id, { ids: [target.id] })
    expect(rest).toEqual(store.history(p.book.id, c.id))
    expect(rest.map(s => s.id).sort()).toEqual(history.filter(s => s.id !== target.id).map(s => s.id).sort())
    expect(fs.existsSync(file)).toBe(false)
    expect(fs.existsSync(file + '.previous')).toBe(false)
    expect(fs.existsSync(path.join(dir, kept.id + '.json'))).toBe(true)
    expect(store.open(p.book.id).chapters[0]).toMatchObject({ body: '第二份正文。', revision: chapter.revision })
  })
  it('历史文件里伪造的身份不会让删除走出历史目录', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    store.saveChapter(p.book.id, { ...c, body: '留在磁盘上的正文。' }, 0)
    store.snapshot(p.book.id, c.id)
    // 外部写入的快照：文件名合法，内容里的 id 指向历史目录之外
    const forged = { chapterId: c.id, id: '../../../../outside', kind: 'auto', createdAt: '2099-01-01T00:00:00.000Z', body: '', title: '', notes: '', status: 'draft', revision: 1 }
    const name = randomUUID() + '.json'
    fs.writeFileSync(path.join(dir, name), JSON.stringify(forged))
    const outside = path.join(p.folder, 'outside.json'); fs.writeFileSync(outside, '{}')
    expect(store.history(p.book.id, c.id).some(s => s.id === forged.id)).toBe(false)
    store.deleteSnapshots(p.book.id, c.id, { keep: 0 })
    expect(fs.existsSync(outside)).toBe(true)
    expect(fs.existsSync(path.join(dir, name))).toBe(true)
    // 伪造身份的文件留在原处，因此它不会让 keep:0 之外的任何快照被误删
    expect(() => store.deleteSnapshots(p.book.id, c.id, { ids: [forged.id] })).toThrow('文稿身份无效')
  })
  it('不存在的快照身份被忽略，空选择与非法身份报错且磁盘文件一个不少', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    store.saveChapter(p.book.id, { ...c, body: '留在磁盘上的正文。' }, 0)
    const before = store.snapshot(p.book.id, c.id), files = fs.readdirSync(dir).sort()
    expect(store.deleteSnapshots(p.book.id, c.id, { ids: [randomUUID()] }).map(s => s.id).sort()).toEqual(before.map(s => s.id).sort())
    expect(() => store.deleteSnapshots(p.book.id, c.id, { ids: [] })).toThrow('请选择要删除的快照。')
    expect(() => store.deleteSnapshots(p.book.id, c.id, { ids: 'not-an-array' as any })).toThrow('请选择要删除的快照。')
    expect(() => store.deleteSnapshots(p.book.id, c.id, { ids: ['../escape'] })).toThrow('文稿身份无效')
    expect(() => store.deleteSnapshots(p.book.id, c.id, { ids: [before[0].id, '../escape'] })).toThrow('文稿身份无效')
    expect(fs.readdirSync(dir).sort()).toEqual(files)
    expect(store.history(p.book.id, c.id)).toHaveLength(before.length)
    expect(store.deleteSnapshots(p.book.id, randomUUID(), { ids: [randomUUID()] })).toEqual([])
    // 没有历史目录的章节，命令本身不合法时同样要报错
    expect(() => store.deleteSnapshots(p.book.id, randomUUID(), { ids: [] })).toThrow('请选择要删除的快照。')
    expect(() => store.deleteSnapshots(p.book.id, randomUUID(), { keep: -1 })).toThrow('数值超出了允许范围')
    expect(() => store.deleteSnapshots(p.book.id, randomUUID(), { ids: ['../escape'] })).toThrow('文稿身份无效')
  })
  it('只保留最新若干份快照，超出总数不删文件，负数与非数字被拒绝', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    store.saveChapter(p.book.id, { ...c, body: '正文零。' }, 0)
    const made: string[] = []
    for (let i = 0; i < 4; i++) {
      const snap = store.snapshot(p.book.id, c.id).find(s => s.kind === 'manual' && !made.includes(s.id))!
      made.push(snap.id)
      atomicJson(path.join(dir, snap.id + '.json'), { ...snap, createdAt: `2030-01-0${i + 1}T00:00:00.000Z` })
    }
    const before = store.history(p.book.id, c.id)
    expect(before).toHaveLength(5)
    expect(before.slice(0, 4).map(s => s.id)).toEqual([made[3], made[2], made[1], made[0]])
    expect(before[4].kind).toBe('auto')
    expect(store.deleteSnapshots(p.book.id, c.id, { keep: 99 }).map(s => s.id)).toEqual(before.map(s => s.id))
    expect(() => store.deleteSnapshots(p.book.id, c.id, { keep: -1 })).toThrow('数值超出了允许范围')
    expect(() => store.deleteSnapshots(p.book.id, c.id, { keep: '2' as any })).toThrow('数值超出了允许范围')
    expect(store.history(p.book.id, c.id)).toHaveLength(before.length)
    const rest = store.deleteSnapshots(p.book.id, c.id, { keep: 2 })
    expect(rest.map(s => s.id)).toEqual([made[3], made[2]])
    for (const id of [made[0], made[1], before[4].id]) {
      expect(fs.existsSync(path.join(dir, id + '.json'))).toBe(false)
      expect(fs.existsSync(path.join(dir, id + '.json.previous'))).toBe(false)
    }
    for (const id of [made[2], made[3]]) expect(fs.existsSync(path.join(dir, id + '.json'))).toBe(true)
  })
  it('清空全部快照后历史为空，章节正文与版本号不受影响', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    const chapter = store.saveChapter(p.book.id, { ...c, body: '清空快照也要留下的正文。' }, 0).chapter
    store.snapshot(p.book.id, c.id)
    expect(store.deleteSnapshots(p.book.id, c.id, { keep: 0 })).toEqual([])
    expect(fs.readdirSync(dir).filter(name => name.endsWith('.json'))).toEqual([])
    expect(store.open(p.book.id).chapters[0]).toMatchObject({ body: '清空快照也要留下的正文。', revision: chapter.revision })
  })
  it('自动保留上限只清理自动快照，手动与恢复快照原样保留', () => {
    const p = create(), c = p.chapters[0], dir = path.join(p.folder, 'history', c.id)
    expect(store.preferences({ snapshotLimit: 2 }).snapshotLimit).toBe(2)
    let chapter = store.saveChapter(p.book.id, { ...c, body: '正文一。' }, 0).chapter
    const manual = store.snapshot(p.book.id, c.id).find(s => s.kind === 'manual')!
    for (const status of ['final', 'draft', 'final', 'draft'] as const) chapter = store.saveChapter(p.book.id, { ...chapter, status }, chapter.revision).chapter
    store.restoreSnapshot(p.book.id, c.id, manual.id)
    const history = store.history(p.book.id, c.id)
    expect(history.filter(s => s.kind === 'auto')).toHaveLength(2)
    expect(history.filter(s => s.kind === 'manual').map(s => s.id)).toEqual([manual.id])
    expect(history.filter(s => s.kind === 'restore')).toHaveLength(1)
    expect(fs.existsSync(path.join(dir, manual.id + '.json'))).toBe(true)
  })
  it('上限为 0 时自动快照全部保留，非法上限报错且不写坏偏好文件', () => {
    const p = create(), c = p.chapters[0], file = store.preferencesFile
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    expect(() => store.preferences({ snapshotLimit: -1 })).toThrow('数值超出了允许范围')
    expect(() => store.preferences({ snapshotLimit: 10001 })).toThrow('数值超出了允许范围')
    expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null).toBe(before)
    expect(store.preferences().snapshotLimit).toBe(0)
    let chapter = store.saveChapter(p.book.id, { ...c, body: '正文一。' }, 0).chapter
    for (const status of ['final', 'draft', 'final'] as const) chapter = store.saveChapter(p.book.id, { ...chapter, status }, chapter.revision).chapter
    expect(store.history(p.book.id, c.id).filter(s => s.kind === 'auto')).toHaveLength(4)
  })
  it('回收站中的章节同样可以删除快照，章节本身仍可恢复', () => {
    const p = create(), c = p.chapters[0]
    store.saveChapter(p.book.id, { ...c, body: '被回收的正文。' }, 0)
    const manual = store.snapshot(p.book.id, c.id).find(s => s.kind === 'manual')!
    store.mutate(p.book.id, { kind: 'trash-chapter', chapterId: c.id })
    const history = store.history(p.book.id, c.id), target = history.find(s => s.id !== manual.id)!
    const rest = store.deleteSnapshots(p.book.id, c.id, { ids: [target.id] })
    expect(rest.map(s => s.id).sort()).toEqual(history.filter(s => s.id !== target.id).map(s => s.id).sort())
    expect(store.open(p.book.id).chapters[0]).toMatchObject({ body: '被回收的正文。', deletedAt: expect.any(String) })
    expect(fs.existsSync(path.join(p.folder, 'chapters', c.id + '.json'))).toBe(true)
    expect(store.mutate(p.book.id, { kind: 'restore-chapter', chapterId: c.id }).chapters[0].deletedAt).toBeUndefined()
  })
})
