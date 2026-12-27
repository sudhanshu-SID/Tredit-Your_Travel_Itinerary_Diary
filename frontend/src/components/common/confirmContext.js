import { createContext,useContext } from 'react'

const ConfirmContext=createContext(null)
export { ConfirmContext }
export const useConfirm=()=>useContext(ConfirmContext) || (async ({title,description})=>window.confirm([title,description].filter(Boolean).join('\n\n')))
