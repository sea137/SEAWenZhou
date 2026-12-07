import {createContext,useContext} from 'react'
import type {ReaderPreferences} from './reading-preferences'
import type {ColorLabels} from './types'
export interface ReaderContextValue {preferences:ReaderPreferences;scope:'global'|'book';change:(patch:Partial<ReaderPreferences>)=>void;setScope:(scope:'global'|'book')=>void;reset:()=>void;colorLabels:ColorLabels;setColorLabels:(labels:ColorLabels)=>Promise<boolean>}
export const ReaderContext=createContext<ReaderContextValue|null>(null)
export const useReaderContext=()=>useContext(ReaderContext)
