export const shortcutDefinitions={
 chapterRename:{label:'重命名章节',scope:'chapter',key:'F2'},
 comicRotateRight:{label:'漫画向右旋转90度',scope:'comic',key:'R'},comicRotateLeft:{label:'漫画向左旋转90度',scope:'comic',key:'Shift+R'},comicResetView:{label:'重置漫画视图',scope:'comic',key:'0'},comicZoomIn:{label:'放大漫画',scope:'comic',key:'Plus'},comicZoomOut:{label:'缩小漫画',scope:'comic',key:'Minus'},comicCollapse:{label:'折叠或展开漫画顶部栏',scope:'comic',key:'H'},
 search:{label:'搜索与跳转',scope:'global',key:'Ctrl+K'}, searchAll:{label:'打开全文搜索',scope:'global',key:'Ctrl+Shift+F'},
 zoomIn:{label:'放大界面',scope:'global',key:'Ctrl+Plus'},zoomOut:{label:'缩小界面',scope:'global',key:'Ctrl+Minus'},zoomReset:{label:'重置界面缩放',scope:'global',key:'Ctrl+0'},
 save:{label:'保存正文',scope:'global',key:'Ctrl+S'},focus:{label:'专注写作 / 沉浸阅读',scope:'global',key:'F11'},
 editorFind:{label:'正文查找',scope:'editor',key:'Ctrl+F'},editorReplace:{label:'正文替换',scope:'editor',key:'Ctrl+H'},editorUndo:{label:'撤销正文编辑',scope:'editor',key:'Ctrl+Z'},editorRedo:{label:'重做正文编辑',scope:'editor',key:'Ctrl+Y'},editorIndent:{label:'插入段首空格',scope:'editor',key:'Tab'},writeSettings:{label:'打开正文设置',scope:'editor',key:''},writeAi:{label:'打开写作助手',scope:'editor',key:''},
 readBack:{label:'返回刚才的阅读位置',scope:'reader',key:'Alt+ArrowLeft'},readPrevious:{label:'阅读上一章',scope:'reader',key:'ArrowLeft'},readNext:{label:'阅读下一章',scope:'reader',key:'ArrowRight'},readUp:{label:'阅读向上滚动',scope:'reader',key:'ArrowUp'},readDown:{label:'阅读向下滚动',scope:'reader',key:'ArrowDown'},readPageUp:{label:'阅读向上移动一屏',scope:'reader',key:'PageUp'},readPageDown:{label:'阅读向下移动一屏',scope:'reader',key:'PageDown'},readStart:{label:'阅读本章开头',scope:'reader',key:'Home'},readEnd:{label:'阅读本章结尾',scope:'reader',key:'End'},readContents:{label:'阅读目录与书签',scope:'reader',key:'Enter'},readBookmark:{label:'添加阅读书签',scope:'reader',key:'Ctrl+D'},readSettings:{label:'打开阅读设置',scope:'reader',key:''},readFontUp:{label:'增大阅读字号',scope:'reader',key:''},readFontDown:{label:'减小阅读字号',scope:'reader',key:''},
} as const
export type ShortcutAction=keyof typeof shortcutDefinitions
export type ShortcutBindings=Record<ShortcutAction,string>
export const shortcutActions=Object.keys(shortcutDefinitions) as ShortcutAction[]
export const defaultShortcuts=Object.fromEntries(shortcutActions.map(id=>[id,shortcutDefinitions[id].key])) as ShortcutBindings
const namedKeys=['Plus','Minus','Space','Tab','Enter','Home','End','PageUp','PageDown','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Backspace','Delete','Insert','Comma','Period','Slash','Backslash','Quote','Semicolon','BracketLeft','BracketRight','Escape']
const validKey=(key:string)=>/^[A-Z0-9]$/.test(key)||/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)||namedKeys.includes(key)
export function normalizeShortcut(value:unknown):string{
 if(typeof value!=='string'||value.length>80)throw Error('快捷键格式无效。');if(!value)return ''
 const parts=value.split('+'),raw=parts.pop()!,key=raw.length===1?raw.toUpperCase():raw
 if(!validKey(key)||parts.some(x=>!['Ctrl','Alt','Shift'].includes(x))||new Set(parts).size!==parts.length)throw Error('请选择一个按键，可组合Ctrl、Alt或Shift。')
 return [...['Ctrl','Alt','Shift'].filter(m=>parts.includes(m)),key].join('+')
}
export function validateShortcuts(value:unknown):ShortcutBindings{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(id=>!Object.hasOwn(shortcutDefinitions,id)))throw Error('快捷键记录无效。')
 const result={...defaultShortcuts,...value} as ShortcutBindings
 // Old custom bindings take precedence over defaults introduced by this release.
 for(const id of shortcutActions)if(['comic','chapter'].includes(shortcutDefinitions[id].scope)&&!Object.hasOwn(value,id)&&shortcutActions.some(other=>other!==id&&Object.hasOwn(value,other)&&(value as Record<string,unknown>)[other]===result[id]&&['global','reader','comic','chapter'].includes(shortcutDefinitions[other].scope)))result[id]=''
 for(const id of shortcutActions){const key=normalizeShortcut(result[id]);result[id]=key;if(!key)continue
  if(['Escape','Alt+F4','Ctrl+W','Ctrl+R','Ctrl+Shift+R','F5','Ctrl+Alt+Delete','Ctrl+Shift+Plus','Ctrl+Shift+Minus'].includes(key))throw Error('该按键保留给关闭、刷新或系统操作，请换一组按键。')
  const scope=shortcutDefinitions[id].scope
  if(scope!=='reader'&&scope!=='comic'&&!key.includes('Ctrl+')&&!key.includes('Alt+')&&!/^F\d+$/.test(key.split('+').at(-1)!)&&!(id==='editorIndent'&&key==='Tab'))throw Error('全局和正文快捷键需带Ctrl或Alt，或使用功能键，避免打字时误触。')
 }
 for(let i=0;i<shortcutActions.length;i++)for(let j=i+1;j<shortcutActions.length;j++){const a=shortcutActions[i],b=shortcutActions[j];if(result[a]&&result[a]===result[b]&&(shortcutDefinitions[a].scope===shortcutDefinitions[b].scope||(['reader','comic'].includes(shortcutDefinitions[a].scope)&&['reader','comic'].includes(shortcutDefinitions[b].scope))||shortcutDefinitions[a].scope==='global'||shortcutDefinitions[b].scope==='global'))throw Error('与“'+shortcutDefinitions[a].label+' / '+shortcutDefinitions[b].label+'”发生冲突，请更换按键。')}
 return result
}
export function shortcutFromEvent(e:{key:string;code?:string;ctrlKey?:boolean;metaKey?:boolean;altKey?:boolean;shiftKey?:boolean}):string|null{
 if(['Control','Alt','Shift','Meta','Process','Unidentified','Dead'].includes(e.key)||e.metaKey)return null
 let key=e.key===' '?'Space':e.key.length===1?e.key.toUpperCase():e.key,shift=Boolean(e.shiftKey)
 if(['+','='].includes(key)||e.code==='NumpadAdd'){key='Plus';shift=false}
 if(['-','_'].includes(key)||e.code==='NumpadSubtract'){key='Minus';shift=false}
 const punct:Record<string,string>={Comma:'Comma',Period:'Period',Slash:'Slash',Backslash:'Backslash',Quote:'Quote',Semicolon:'Semicolon',BracketLeft:'BracketLeft',BracketRight:'BracketRight'}
 if(e.code&&punct[e.code])key=punct[e.code]
 if(!validKey(key))return null
 return [e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',shift?'Shift':'',key].filter(Boolean).join('+')
}
export function shortcutLabel(key:string){return key?key.split('+').map(p=>({Plus:'＋',Minus:'−',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',PageUp:'Page Up',PageDown:'Page Down',Space:'空格',Escape:'Esc'} as Record<string,string>)[p]||p).join(' + '):'未设置'}
export function findShortcut(bindings:ShortcutBindings,chord:string|null,scopes:readonly string[]){return chord?shortcutActions.find(id=>bindings[id]===chord&&scopes.includes(shortcutDefinitions[id].scope)):undefined}
export function editorKey(key:string){const parts=key.split('+'),name=parts.pop()!,punct:Record<string,string>={Plus:'=',Minus:'-',Comma:',',Period:'.',Slash:'/',Backslash:'\\',Quote:"'",Semicolon:';',BracketLeft:'[',BracketRight:']'};return [...parts,punct[name]||(/^[A-Z]$/.test(name)?name.toLowerCase():name.replace(/^Arrow/,''))].join('-')}
