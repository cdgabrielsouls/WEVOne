import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import axios from 'axios'
import { api, getApiErrorMessage, type AuthUser } from './api'
import { AuthContext, type AuthStatus } from './auth-context'
import { clearOfflineDeadlineSchedule } from '../notifications/offline-deadlines'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [authError, setAuthError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const response = await api.get<{ user: AuthUser }>('/auth/me')
      setUser(response.data.user)
      setAuthError(null)
      setStatus('ready')
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        setUser(null)
        setAuthError(null)
        setStatus('ready')
        return
      }
      setUser(null)
      setAuthError('Could not check your sign-in status. Please try again.')
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get<{ user: AuthUser }>('/auth/me')
      .then((response) => {
        if (!active) return
        setUser(response.data.user)
        setAuthError(null)
        setStatus('ready')
      })
      .catch((error: unknown) => {
        if (!active) return
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          setUser(null)
          setAuthError(null)
          setStatus('ready')
          return
        }
        setUser(null)
        setAuthError('Could not check your sign-in status. Please try again.')
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (identifier: string, password: string) => {
    const response = await api.post<{ user: AuthUser }>('/auth/login', {
      identifier,
      password,
    })
    setUser(response.data.user)
    setAuthError(null)
    setStatus('ready')
    return response.data.user
  }, [])

  const logout = useCallback(async () => {
    const userId = user?.id
    try {
      await api.post('/auth/logout')
      setAuthError(null)
    } catch (error) {
      setAuthError(getApiErrorMessage(error))
    } finally {
      if (userId) clearOfflineDeadlineSchedule(userId)
      setUser(null)
      setStatus('ready')
    }
  }, [user?.id])

  return (
    <AuthContext.Provider
      value={{ user, status, authError, login, logout, refresh }}
    >
      {children}
    </AuthContext.Provider>
  )
}
