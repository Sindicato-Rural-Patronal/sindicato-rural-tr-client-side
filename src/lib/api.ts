import { loginHref } from '@/lib/auth-token'

// Base da API: '/api' na própria origem. Em dev o proxy do Vite encaminha pro
// backend local; em produção, o servidor do container (server/index.mjs) encaminha
// para a BACKEND_URL. VITE_API_URL (embutido no build) só para o navegador falar
// direto com o backend.
export const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')

export class ApiError extends Error {
  status: number
  /** O corpo JSON da resposta de erro, quando veio (ex.: `conflicts[]` da programação do curso). */
  data: unknown
  constructor(status: number, message: string, data: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

// Sessão vencida ou admin removido: limpa o token e vai para o login guardando
// a tela atual (volta para ela depois de entrar).
function handleUnauthorized(status: number) {
  if (status !== 401) return
  localStorage.removeItem('token')
  const { pathname, search } = window.location
  if (pathname === '/login') return
  window.location.href = loginHref(pathname + search)
}

async function throwApiError(res: Response): Promise<never> {
  handleUnauthorized(res.status)
  const data = await res.clone().json().catch(() => null)
  throw new ApiError(res.status, data?.error ?? data?.message ?? `HTTP ${res.status}`, data)
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const token = localStorage.getItem('token')
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  })
  if (!res.ok) await throwApiError(res)
  return res
}

export async function apiUpload(path: string, file: File, field = 'file'): Promise<Response> {
  const token = localStorage.getItem('token')
  const formData = new FormData()
  formData.append(field, file)
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  })
  if (!res.ok) await throwApiError(res)
  return res
}
