import { createContext } from 'react'
import type { AuthUser } from './api'

export type AuthStatus = 'loading' | 'ready' | 'error'

export interface AuthContextValue {
  user: AuthUser | null
  status: AuthStatus
  authError: string | null
  login: (identifier: string, password: string) => Promise<AuthUser>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
