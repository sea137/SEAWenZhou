import type {Illustration,InkStroke,MediaMutation} from './manuscript-media'
import type {ImportReviewCommand} from './import-review-model'
import type {ReviewDecision, StoryRecord} from './story-analysis'
import type { ManuscriptSync, SyncReport } from './manuscript-sync'
import type {RecognitionCandidate} from './recognition-model'
import type {ActivityIndex,ActivityCommand,BookActivity} from './activity-model'
import type {EpubReading} from './epub-reading-model'
import {defaultShortcuts,type ShortcutBindings} from './shortcuts-model'
import {defaultReaderPreferences,type ReaderPreferences} from './reading-preferences'
import type {BookShelf,ShelfCommand,ShelfGroup} from './shelf-model'
import type { themes } from './themes'
import type { RelationshipKind } from './relationship-kinds'
import type { Annotation, AnnotationColor, KnowledgeItem, KnowledgeMutation, TextSource } from './knowledge-model'
import {inferChapterRole,displayChapterTitle,type ChapterRole} from './chapter-titles'
export type Theme = keyof typeof themes | 'system'
export const navigationTabs = ['write', 'read', 'outline', 'people', 'ideas', 'history'] as const
export type NavigationTab = typeof navigationTabs[number]
export interface Preferences {
  writerTheme?: keyof typeof themes | 'follow'
  shortcuts:ShortcutBindings
  reader:ReaderPreferences
  uiFontFamily: string; uiZoom: number
  theme: Theme; fontFamily: string; fontSize: number; lineHeight: number
  contentWidth: number; paragraphGap: number; indent: boolean; dailyGoal: number; backupMinutes: number
  /** Per-chapter cap on automatically recorded snapshots; 0 keeps every snapshot until the user deletes them. */
  snapshotLimit: number
  navigationPosition: 'top' | 'bottom' | 'left' | 'right'; navigationOrder: NavigationTab[]
  leftPanelWidth: number; rightPanelWidth: number; leftPanelHidden: boolean; rightPanelHidden: boolean
}
export const defaultPreferences: Preferences = {
  writerTheme:'follow',
  shortcuts:{...defaultShortcuts},
  reader:{...defaultReaderPreferences},
  uiFontFamily: 'Microsoft YaHei', uiZoom: 1,
  theme: 'paper', fontFamily: '宋体', fontSize: 20, lineHeight: 1.9,
  contentWidth: 760, paragraphGap: 14, indent: true, dailyGoal: 2000, backupMinutes: 15, snapshotLimit: 0,
  navigationPosition: 'top', navigationOrder: [...navigationTabs], leftPanelWidth: 258, rightPanelWidth: 286, leftPanelHidden: false, rightPanelHidden: false,
}
export interface Volume { id: string; title: string; deletedAt?: string }
export interface Person {
  id: string; name: string; role: string; age: string; identity: string; goal: string
  conflict: string; habits: string; confirmed: string; tentative: string; relations: string; deletedAt?: string; graphPosition?: { x: number; y: number }
}
export interface Scene { id: string; chapterId: string; title: string; summary: string; pov: string; place: string; time: string; conflict: string; deletedAt?: string }
export interface Relationship { id: string; from: string; to: string; label: string; kind: RelationshipKind; deletedAt?: string; direction?: 'both' | 'forward'; notes?: string }
export interface BookCover { tone: number; image: string; fit: 'contain' | 'cover' | 'fill';customColor?:string;transform?:{zoom:number;x:number;y:number} }
export interface Book {
  shelf?:BookShelf
  format: 'haijing-wenzhou'; version: 1; id: string; title: string; author: string; description: string
  targetWords: number; createdAt: string; updatedAt: string; volumes: Volume[]; chapterIds: string[]
  people: Person[]; scenes: Scene[]; world: string; ideas: string; relationships?: Relationship[]; cover?: BookCover
  inkStrokes?:InkStroke[]
  annotations?: Annotation[]; knowledge?: KnowledgeItem[]
  storyRecords?: StoryRecord[]
  manuscriptSync?: ManuscriptSync
}
export interface Chapter {
  illustrations?:Illustration[]
  reading?:EpubReading
  role?: ChapterRole
  id: string; volumeId: string; title: string; body: string; notes: string
  status: 'draft' | 'final'; revision: number; createdAt: string; updatedAt: string; deletedAt?: string; wordCount?: number; trashedWithVolume?: string
}
export interface Project { chapterUndo?:string; book: Book; chapters: Chapter[]; folder: string }
export interface LibraryItem { id: string; folder: string; title: string; author: string; description: string; updatedAt: string; wordCount: number; chapterCount: number; deletedAt?: string; cover?: BookCover;shelf?:BookShelf;manuscriptSyncId?:string }
export interface BootData { library: LibraryItem[]; preferences: Preferences; defaultFolder: string; backupFolder: string; todayWords: number; version: string;activity?:ActivityIndex;activityWarning?:string }
export interface Snapshot { illustrations?:Illustration[]; id: string; chapterId: string; title: string; body: string; notes: string; status: 'draft' | 'final'; createdAt: string; kind: 'auto' | 'manual' | 'restore'; revision: number }
export type ChapterBatch={kind:'chapter-batch';action:'move'|'copy'|'trash';chapterIds:string[];volumeId?:string;beforeId?:string}
export type BookMutation =
  | ChapterBatch
  | {kind:'chapter-undo';token:string}
  | MediaMutation
  | {kind:'offline-accept';sources:{chapterId:string;body:string}[];candidates:RecognitionCandidate[]}
  | {kind:'book-shelf';shelf:BookShelf}
  | {kind:'recognition-accept';chapterId:string;body:string;candidates:RecognitionCandidate[]}
  | {kind:'story-accept';chapterId:string;fingerprint:string;entries:StoryRecord[]}
  | {kind:'story-remove' | 'story-restore';id:string}
  | {kind:'chapter-role';chapterId:string;role:ChapterRole}
  | KnowledgeMutation
  | { kind: 'add-chapter'; volumeId: string; title: string }
  | { kind: 'add-volume'; title: string }
  | { kind: 'rename-volume'; volumeId: string; title: string }
  | { kind: 'trash-volume' | 'restore-volume'; volumeId: string }
  | { kind: 'move-chapter'; chapterId: string; direction: -1 | 1 }
  | { kind: 'trash-chapter' | 'restore-chapter'; chapterId: string }
  | { kind: 'edit-book'; patch: Partial<Pick<Book, 'title' | 'author' | 'description' | 'targetWords' | 'world' | 'ideas'>> }
  | { kind: 'edit-cover'; cover: BookCover; title: string; author: string }
  | { kind: 'person'; person: Person }
  | { kind: 'scene'; scene: Scene }
  | { kind: 'trash-person' | 'restore-person' | 'trash-scene' | 'restore-scene' | 'trash-relationship' | 'restore-relationship'; id: string }
  | { kind: 'relationship'; relationship: Relationship }
  | { kind: 'move-person'; id: string; x: number; y: number }
export type ChapterInput = Pick<Chapter, 'id' | 'volumeId' | 'title' | 'body' | 'notes' | 'status'>
export interface SaveReceipt { chapter: Chapter; warning?: string; todayWords: number }
export interface ExportOptions { chapterIds: string[]; format: 'txt' | 'md'; version: 'current' | 'final'; titles: boolean; indent: boolean; description: boolean }
export interface BackupItem { name: string; path: string; createdAt: string; size: number }
export interface FontInfo { family: string; label: string }
export interface PurgeTarget { kind: 'book' | 'volume' | 'chapter' | 'scene' | 'person' | 'relationship' | 'annotation' | 'knowledge'; bookId: string; id: string }
export interface AiConnection { id: string; name: string; provider: 'deepseek' | 'openai' | 'custom'; baseUrl: string; model: string; maxTokens: number; hasKey: boolean }
export type AiConnectionInput = Omit<AiConnection, 'hasKey'> & { apiKey?: string }
export interface AiRequest { requestId: string; connectionId: string; task: string; instruction: string; text: string; context: string }
export interface AiResult { text: string; model: string; truncated: boolean }
export interface ReadingPosition { chapterId: string; ratio: number; anchor?:TextSource; anchorTop?:number }
export interface ReadingBookmark extends ReadingPosition { id: string; label: string; createdAt: string;note?:string }
export type ColorLabels=Partial<Record<AnnotationColor,string>>
export interface ReadingState { position?: ReadingPosition; bookmarks: ReadingBookmark[];preferences?:ReaderPreferences;colorLabels?:ColorLabels }
export type ReadingCommand={kind:'position';position:ReadingPosition}|{kind:'bookmark';bookmark:ReadingBookmark}|{kind:'remove';id:string}|{kind:'bookmark-edit';id:string;label:string;note:string}|{kind:'preferences';preferences:ReaderPreferences|null}|{kind:'color-labels';labels:ColorLabels}
export interface NovelImportPreview { token: string; fileName: string; format: string; title: string; chapterCount: number; wordCount: number; warnings: string[]; chapters: { title: string; wordCount: number;role?:ChapterRole }[]; excerpt: string; selected?:{index:number;body:string};canUndo?:boolean }
export interface ConfirmationPrompt { id:string; title:string; message:string; detail?:string; confirmLabel?:string; danger?:boolean }
export interface DropCandidate {token:string;name:string;kind:'novel'|'comic'|'choose';duplicateId?:string;duplicateKind?:'novel'|'comic'}
export type DropPreview={kind:'novel';preview:NovelImportPreview}|{kind:'comic';preview:import('./comic-model').ComicPreview}
export interface WenzhouApi {
  registerDrop(file:File):Promise<DropCandidate>
  dropPreview(token:string,kind:'novel'|'comic'):Promise<DropPreview>
  saveDraft(bookId:string,input:ChapterInput,revision:number):Promise<void>
  recoveryDrafts(bookId:string):Promise<RecoveryDraft[]>
  comics:import('./comic-model').ComicApi
  activity(bookId:string,command:ActivityCommand):Promise<BookActivity>
  attachEpub(bookId:string):Promise<Project|null>
  exportAnnotations(bookId:string,format:'md'|'json',filter?:{color?:string;query?:string;chapterId?:string}):Promise<string|null>
  onConfirmation(listener:(prompt:ConfirmationPrompt)=>void):()=>void
  answerConfirmation(id:string,accepted:boolean):Promise<void>
  shelfCatalog(command?:ShelfCommand):Promise<ShelfGroup[]>
  boot(): Promise<BootData>
  openBook(id: string): Promise<Project>
  createBook(input: { title: string; author: string; description: string; targetWords: number; folder?: string }): Promise<Project>
  saveChapter(bookId: string, input: ChapterInput, expectedRevision: number): Promise<SaveReceipt>
  mutateBook(bookId: string, mutation: BookMutation): Promise<Project>
  trashBook(bookId: string, restore?: boolean): Promise<LibraryItem[]>
  purge(targets: PurgeTarget[]): Promise<boolean>
  fonts(): Promise<FontInfo[]>
  chooseFolder(): Promise<string | null>
  importText(bookId: string): Promise<Project | null>
  previewNovelImport(): Promise<NovelImportPreview | null>
  reviseNovelImport(token:string,command:ImportReviewCommand):Promise<NovelImportPreview>
  commitNovelImport(token: string, input: { title: string; author: string }): Promise<Project>
  discardNovelImport(token: string): Promise<void>
  readingState(bookId: string, command?:ReadingCommand): Promise<ReadingState>
  importMaterial(): Promise<string | null>
  importCover(): Promise<string | null>
  exportBook(bookId: string, options: ExportOptions): Promise<string | null>
  history(bookId: string, chapterId: string): Promise<Snapshot[]>
  snapshot(bookId: string, chapterId: string): Promise<Snapshot[]>
  /** Permanently removes the named snapshots (or, with `keep`, everything except the newest `keep` of that chapter). */
  deleteSnapshots(bookId: string, chapterId: string, command: { ids?: string[]; keep?: number }): Promise<Snapshot[]>
  restoreSnapshot(bookId: string, chapterId: string, snapshotId: string): Promise<Project>
  backup(bookId: string): Promise<string>
  backups(bookId: string): Promise<BackupItem[]>
  restoreBackup(): Promise<Project | null>
  exportManuscriptSync(bookId: string): Promise<string | null>
  importManuscriptSync(bookId?: string): Promise<{ project: Project; report: SyncReport } | null>
  preferences(patch: Partial<Preferences>): Promise<Preferences>
  revealBook(bookId?: string): Promise<void>
  confirm(message: string): Promise<boolean>
  onCloseRequest(callback: () => void): () => void
  closeReady(): void
  openSource(): Promise<void>
  appearance(theme: keyof typeof themes): Promise<void>
  onPreferencesChanged(callback: (prefs: Preferences) => void): () => void
  aiConnections(): Promise<AiConnection[]>
  aiSave(input: AiConnectionInput): Promise<AiConnection[]>
  aiDelete(id: string): Promise<AiConnection[]>
  aiModels(id: string): Promise<string[]>
  aiGenerate(input: AiRequest): Promise<AiResult>
  aiCancel(requestId: string): Promise<void>
  aiJournal: {
    list(bookId: string, before?: string): Promise<import('./ai-writing-model').AiJobPage>
    get(bookId: string, id: string): Promise<import('./ai-writing-model').AiJobRecord>
    start(input: import('./ai-writing-model').AiJobStart): Promise<import('./ai-writing-model').AiJobSummary>
    stop(bookId: string, id: string): Promise<void>
    markApplied(bookId: string, id: string): Promise<import('./ai-writing-model').AiJobSummary>
    decideReview(bookId: string, id: string, issueId: string, decision: ReviewDecision): Promise<import('./ai-writing-model').AiJobSummary>
    acceptStory(bookId: string, id: string, entries: string[]): Promise<Project>
    retrySave(bookId: string, id: string): Promise<import('./ai-writing-model').AiJobSummary>
    remove(bookId: string, id: string): Promise<void>
    onChange(listener: (event: import('./ai-writing-model').AiJournalEvent) => void): () => void
  }
}
declare global { interface Window { wenzhou?: WenzhouApi } }
export interface RecoveryDraft {bookId:string;input:ChapterInput;revision:number;savedAt:string}

/** Chinese characters and English words are counted; whitespace and punctuation are excluded. */
export function countWords(text: string): number {
  return (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]+(?:['’][\p{Script=Latin}\p{N}]+)*/gu) ?? []).length
}
export function activeChapters(project: Project): Chapter[] { return project.chapters.filter(ch => !ch.deletedAt) }
export function projectWords(project: Project): number { return activeChapters(project).reduce((sum, chapter) => sum + (chapter.wordCount ?? countWords(chapter.body)), 0) }
export function chapterLabel(project: Project, chapter: Chapter): string {
  const role=chapterRole(project,chapter),body=activeChapters(project).filter(c=>chapterRole(project,c)==='body')
  return displayChapterTitle(chapter.title,Math.max(1,body.findIndex(c=>c.id===chapter.id)+1),role)
}
export function chapterRole(project:Project,chapter:Chapter):ChapterRole{return chapter.role??inferChapterRole(chapter.title,project.book.title,chapter.body)}
