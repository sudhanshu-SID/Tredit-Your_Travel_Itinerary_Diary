import { createContext, useContext } from 'react'

export const AuthActions = createContext({})
export const useAuthActions = () => useContext(AuthActions)
