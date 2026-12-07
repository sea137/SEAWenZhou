export type WorkMode='read'|'write'
export interface WritingPosition {chapterId:string;anchor:number;head:number;viewFrom:number;viewOffset:number}
export interface BookActivity {mode:WorkMode;lastUsedAt:string;writing?:WritingPosition}
export type ActivityIndex=Record<string,BookActivity>
export type ActivityCommand={kind:'open';mode:WorkMode}|{kind:'writing';position:WritingPosition}
