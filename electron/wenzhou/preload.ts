import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { WenzhouApi } from '../../src/wenzhou/types'

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke('wz:' + channel, ...args)
const api: WenzhouApi = {registerDrop:file=>{const source=webUtils.getPathForFile(file);if(!source)throw Error('请从文件管理器拖入本机文件。');return invoke('register-drop',source)},dropPreview:(token,kind)=>invoke('drop-preview',token,kind), saveDraft:(id,input,revision)=>invoke('save-draft',id,input,revision),recoveryDrafts:id=>invoke('recovery-drafts',id), activity:(id,command)=>invoke('activity',id,command),shelfCatalog:command=>invoke('shelf-catalog',command),
  comics:{onProgress:listener=>{const handler=(_event:unknown,progress:Parameters<typeof listener>[0])=>listener(progress);ipcRenderer.on('wz:comic-progress',handler);return()=>ipcRenderer.removeListener('wz:comic-progress',handler)},list:()=>invoke('comics-list'),preview:kind=>invoke('comics-preview',kind),discard:token=>invoke('comics-discard',token),commit:input=>invoke('comics-commit',input),update:(id,command)=>invoke('comics-update',id,command),relink:id=>invoke('comics-relink',id),purge:id=>invoke('comics-purge',id),exportState:id=>invoke('comics-export',id)},
  attachEpub:id=>invoke('attach-epub',id),exportAnnotations:(id,format,filter)=>invoke('export-annotations',id,format,filter),
  onConfirmation:listener=>{const handler=(_event:unknown,prompt:Parameters<typeof listener>[0])=>listener(prompt);ipcRenderer.on('wz:confirmation',handler);return()=>{ipcRenderer.removeListener('wz:confirmation',handler)}},
  answerConfirmation:(id,accepted)=>invoke('answer-confirmation',id,accepted),
  boot: () => invoke('boot'), openBook: id => invoke('open', id), createBook: input => invoke('create', input),
  saveChapter: (id, chapter, revision) => invoke('save', id, chapter, revision),
  mutateBook: (id, mutation) => invoke('mutate', id, mutation), trashBook: (id, restore = false) => invoke('trash', id, restore),
  purge: targets => invoke('purge', targets), fonts: () => invoke('fonts'), importCover: () => invoke('import-cover'),
  chooseFolder: () => invoke('folder'), importText: id => invoke('import', id), importMaterial: () => invoke('import-material'), exportBook: (id, options) => invoke('export', id, options),
  reviseNovelImport:(token,command)=>invoke('revise-novel-import',token,command), previewNovelImport: () => invoke('preview-novel-import'), commitNovelImport: (token, input) => invoke('commit-novel-import', token, input), discardNovelImport: token => invoke('discard-novel-import', token), readingState: (id, command) => invoke('reading-state', id, command),
  history: (id, chapter) => invoke('history', id, chapter), snapshot: (id, chapter) => invoke('snapshot', id, chapter), deleteSnapshots: (id, chapter, command) => invoke('delete-snapshots', id, chapter, command),
  restoreSnapshot: (id, chapter, snapshot) => invoke('restore-snapshot', id, chapter, snapshot),
  exportManuscriptSync: id => invoke('manuscript-sync-export', id),
  importManuscriptSync: id => invoke('manuscript-sync-import', id),
  backup: id => invoke('backup', id), backups: id => invoke('backups', id), restoreBackup: () => invoke('restore-backup'),
  preferences: patch => invoke('preferences', patch), revealBook: id => invoke('reveal', id), confirm: message => invoke('confirm', message),
  onCloseRequest: callback => { const listener = () => callback(); ipcRenderer.on('wz:close-request', listener); return () => ipcRenderer.removeListener('wz:close-request', listener) },
  closeReady: () => ipcRenderer.send('wz:close-ready'), openSource: () => invoke('source'),
  appearance: theme => invoke('appearance', theme),
  onPreferencesChanged: callback => { const listener = (_: unknown, prefs: any) => callback(prefs); ipcRenderer.on('wz:preferences-changed', listener); return () => ipcRenderer.removeListener('wz:preferences-changed', listener) },
  aiJournal: {
    list: (bookId, before) => invoke('ai-journal-list', bookId, before),
    get: (bookId, id) => invoke('ai-journal-get', bookId, id),
    start: input => invoke('ai-journal-start', input),
    stop: (bookId, id) => invoke('ai-journal-stop', bookId, id),
    markApplied: (bookId, id) => invoke('ai-journal-applied', bookId, id),
    decideReview: (bookId, id, issueId, decision) => invoke('ai-journal-review-decision', bookId, id, issueId, decision),
    acceptStory: (bookId, id, entries) => invoke('ai-journal-story-accept', bookId, id, entries),
    retrySave: (bookId, id) => invoke('ai-journal-save', bookId, id),
    remove: (bookId, id) => invoke('ai-journal-remove', bookId, id),
    onChange: listener => {
      const receive = (_event: unknown, change: Parameters<typeof listener>[0]) => listener(change)
      ipcRenderer.on('wz:ai-journal-change', receive)
      return () => ipcRenderer.removeListener('wz:ai-journal-change', receive)
    },
  },
  aiConnections: () => invoke('ai-list'), aiSave: input => invoke('ai-save', input), aiDelete: id => invoke('ai-delete', id), aiModels: id => invoke('ai-models', id), aiGenerate: input => invoke('ai-generate', input), aiCancel: id => invoke('ai-cancel', id),
}
contextBridge.exposeInMainWorld('wenzhou', api)
