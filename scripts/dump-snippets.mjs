// Dumps the exact source snippets the installed-app verification needs (labels, modal, graph filters).
import fs from 'node:fs'

const read = file => fs.readFileSync(file, 'utf8').split('\n')
const show = (file, from, to, max = 700) => {
  console.log(`\n===== ${file} ${from}-${to} =====`)
  read(file).slice(from - 1, to).forEach((line, i) => console.log(`${from + i}: ${line.slice(0, max)}`))
}
const grep = (file, re, max = 420) => {
  console.log(`\n===== ${file} grep ${re} =====`)
  read(file).forEach((line, i) => { if (re.test(line)) console.log(`${i + 1}: ${line.slice(0, max)}`) })
}

show('electron/wenzhou/main.ts', 74, 86)
grep('src/wenzhou/pages.tsx', /snapshot-manage|snapshot-keep|删除所选|清理较早|全选|keepText/)
grep('src/wenzhou/pages.tsx', /removeSnapshots\(/, 600)
grep('src/wenzhou/relationships.tsx', /graph-kind-filters|useSweepToggle|sweep\.|aria-pressed|关系类型筛选/)
show('src/wenzhou/relationships.tsx', 14, 30, 500)
grep('src/wenzhou/knowledge.tsx', /人物档案|人物关系网|地点与世界设定|资料库|资料识别|subtabs|section ===/, 300)
grep('src/wenzhou/types.ts', /kind: 'person'|kind: 'relationship'|mutate\(/, 400)
grep('src/wenzhou/knowledge-model.ts', /person|relationship/, 300)
