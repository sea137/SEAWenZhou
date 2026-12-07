import type {ChapterRole} from './chapter-titles'
export type ImportReviewCommand = {kind:'select';index:number}|{kind:'rename';index:number;title:string}|{kind:'role';index:number;role:ChapterRole}|{kind:'merge';index:number}|{kind:'split';index:number;offset:number}|{kind:'undo'}|{kind:'reset'}
