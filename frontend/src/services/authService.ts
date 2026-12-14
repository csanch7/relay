import {
  parseRegisteredUserResponse,
  parseRotateApiKeyResponse,
  parseSessionResponse,
  type RegistrationRequest,
} from '../api/contracts'
import { api } from './api'

export async function checkSession(signal?: AbortSignal) {
  const response = await api.get('/session', { signal })
  return parseSessionResponse(response.data)
}

export async function signIn(email: string, password: string) {
  await api.post('/login', { email, password })
}

export async function signOut() {
  await api.post('/logout')
}

export async function registerAccount(request: RegistrationRequest) {
  const response = await api.post('/register', request)
  return parseRegisteredUserResponse(response.data)
}

export async function rotateApiKey() {
  const response = await api.post('/user/api-key')
  return parseRotateApiKeyResponse(response.data)
}
