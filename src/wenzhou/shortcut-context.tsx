import {createContext,useContext,type ReactNode} from 'react'
import {defaultShortcuts,shortcutLabel,type ShortcutAction,type ShortcutBindings} from './shortcuts-model'
const Context=createContext<ShortcutBindings>(defaultShortcuts)
export function ShortcutProvider({bindings,children}:{bindings:ShortcutBindings;children:ReactNode}){return <Context.Provider value={bindings}>{children}</Context.Provider>}
export function useShortcutTitle(action:ShortcutAction|undefined,label:string){const bindings=useContext(Context),key=action&&bindings[action];return{title:key?label+'（'+shortcutLabel(key)+'）':label,ariaKey:key?key.replaceAll('Ctrl','Control').replaceAll('Plus','+').replaceAll('Minus','-'):undefined}}
