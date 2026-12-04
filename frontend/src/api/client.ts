import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { SessionPayload } from '../auth/types'

const baseURL = import.meta.env.VITE_API_URL ?? '/api'

// The access token lives only in memory: it disappears on reload and cannot be
// read from localStorage by injected scripts. On reload the httpOnly refresh
// cookie is used to get a new one (see AuthContext).
let accessToken: string | null = null
export const setAccessToken = (token: string | null) => {
  accessToken = token
}

// Used for login / refresh / logout: no interceptors, so a failed refresh can
// never trigger another refresh.
const authApi = axios.create({ baseURL, withCredentials: true })

export const api = axios.create({ baseURL, withCredentials: true })

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

let onSessionExpired: (() => void) | null = null
export const setSessionExpiredHandler = (fn: (() => void) | null) => {
  onSessionExpired = fn
}

export async function loginRequest(email: string, password: string): Promise<SessionPayload> {
  const res = await authApi.post<{ data: SessionPayload }>('/auth/login', { email, password })
  setAccessToken(res.data.data.accessToken)
  return res.data.data
}

export async function logoutRequest(): Promise<void> {
  try {
    await authApi.post('/auth/logout')
  } finally {
    setAccessToken(null)
  }
}

// Single-flight: if several requests (or React StrictMode's double effect) ask
// for a refresh at once, they share one network call. Refresh tokens rotate,
// so two parallel refreshes with the same cookie would otherwise look like
// token theft to the server.
let inflight: Promise<SessionPayload> | null = null

export function refreshSession(): Promise<SessionPayload> {
  if (!inflight) {
    inflight = (async () => {
      try {
        return await doRefresh()
      } catch (err) {
        // One retry covers the multi-tab race, where another tab rotated the
        // cookie a moment before this request was sent.
        if (axios.isAxiosError(err) && err.response?.status === 401) return doRefresh()
        throw err
      }
    })().finally(() => {
      inflight = null
    })
  }
  return inflight
}

async function doRefresh(): Promise<SessionPayload> {
  const res = await authApi.post<{ data: SessionPayload }>('/auth/refresh')
  setAccessToken(res.data.data.accessToken)
  return res.data.data
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean }

// When an access token expires, transparently refresh once and replay the request.
api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined
    if (error.response?.status === 401 && original && !original._retried) {
      original._retried = true
      try {
        await refreshSession()
        return api(original)
      } catch {
        setAccessToken(null)
        onSessionExpired?.()
      }
    }
    return Promise.reject(error)
  },
)

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message ?? fallback
  }
  return fallback
}
