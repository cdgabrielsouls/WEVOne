import axios from 'axios'

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

export type UserRole = 'ADMIN' | 'STAFF' | 'RESIDENT'

export interface AuthUser {
  id: string
  role: UserRole
  fullName: string
  email: string | null
  phone: string | null
  mustChangePassword: boolean
}

export function getApiErrorMessage(error: unknown) {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    if (error.response?.data.error) return error.response.data.error
    if (error.request) return 'The WEVOne service is not available. Please try again shortly.'
  }
  return 'Something went wrong. Please try again.'
}
