import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider, useMutation } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { NotificationsResponse } from '@/hooks/useNotifications'

// SR-209/SR-211: "mesmo resolvendo, as notificações não somem". A pendência some na API
// assim que a equipe resolve (conferido no ambiente local), mas o sino só perguntava de novo
// no próximo ciclo de 60 s: nenhuma tela que resolve invalidava ['admin','notifications'].
// Estes testes usam o QueryClient DO APP (lib/query-client.ts), que agora atualiza o sino
// depois de toda ação do painel que dá certo.

const apiFetch = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}))

const { queryClient, ESPERA_DO_SINO_MS } = await import('@/lib/query-client')
const { NOTIFICATIONS_KEY, markReadLocally, useMarkNotificationsRead, useNotifications } =
  await import('@/hooks/useNotifications')
const { useStartCourse, useConfirmRegistration } = await import('@/hooks/useAdmin')
const { useCompleteCourse } = await import('@/hooks/useCourse')
const { useSaveDailyQuotes } = await import('@/hooks/useMarketQuotes')

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

const resposta = (body: unknown) => ({ ok: true, json: () => Promise.resolve(body) })

function comPendencia(): NotificationsResponse {
  return {
    unreadCount: 1,
    pendingCount: 1,
    events: [{ id: 'e1', type: 'COURSE_REGISTRATION', title: 'Nova inscrição em HORTA', body: null, link: null, createdAt: '2026-12-20T12:00:00.000Z', read: false }],
    pending: [{ type: 'COURSE_START_OVERDUE', title: 'Curso não iniciado no sistema: X', body: null, count: 1, link: null, severity: 'warning' }],
  }
}

// O "servidor": o GET devolve o estado de agora; o PATCH marca no servidor quando termina.
let servidor: NotificationsResponse
// PATCH segurado pelo teste (para ver o que acontece enquanto ele não volta).
let segurarPatch = false
let patch: { terminar: () => void; falhar: () => void } | null = null

const buscasDoSino = () => apiFetch.mock.calls.filter(([path]) => path === '/admin/notifications').length
const esperarOSino = () => new Promise(resolve => setTimeout(resolve, ESPERA_DO_SINO_MS + 100))

beforeEach(() => {
  vi.clearAllMocks()
  queryClient.clear()
  localStorage.setItem('token', 'token-de-teste')
  servidor = comPendencia()
  segurarPatch = false
  patch = null
  apiFetch.mockImplementation((path: string, options?: RequestInit) => {
    if (path === '/admin/notifications') return Promise.resolve(resposta(structuredClone(servidor)))
    if (path === '/admin/notifications/read') {
      const body = JSON.parse(String(options?.body ?? '{}')) as { ids?: string[] }
      const terminar = () => { servidor = markReadLocally(servidor, body.ids) }
      if (!segurarPatch) {
        terminar()
        return Promise.resolve(resposta({ updated: 1 }))
      }
      return new Promise((resolve, reject) => {
        patch = {
          terminar: () => { terminar(); resolve(resposta({ updated: 1 })) },
          falhar: () => reject(new Error('rede')),
        }
      })
    }
    return Promise.resolve(resposta([]))
  })
  // O sino já carregado, com uma pendência.
  queryClient.setQueryData(NOTIFICATIONS_KEY, comPendencia())
})

const sinoDesatualizado = () => queryClient.getQueryState(NOTIFICATIONS_KEY)?.isInvalidated
// O que está no cache (o que o sino desenha). O `result.current` do renderHook pode estar
// um passo atrás: o React Query avisa a tela depois, fora do `act`.
const dados = () => queryClient.getQueryData<NotificationsResponse>(NOTIFICATIONS_KEY)

describe('resolver uma pendência no painel atualiza o sino', () => {
  it('"Confirmar início" do curso', async () => {
    const { result } = renderHook(() => useStartCourse(), { wrapper })
    await result.current.mutateAsync('c1')
    await waitFor(() => expect(sinoDesatualizado()).toBe(true))
  })

  it('"Concluir curso"', async () => {
    const { result } = renderHook(() => useCompleteCourse(), { wrapper })
    await result.current.mutateAsync('c1')
    await waitFor(() => expect(sinoDesatualizado()).toBe(true))
  })

  it('confirmar uma inscrição', async () => {
    const { result } = renderHook(() => useConfirmRegistration('c1'), { wrapper })
    await result.current.mutateAsync({ id: 'r1', confirmed: true })
    await waitFor(() => expect(sinoDesatualizado()).toBe(true))
  })

  it('lançar as cotações do dia', async () => {
    const { result } = renderHook(() => useSaveDailyQuotes(), { wrapper })
    await result.current.mutateAsync({ period: 'MORNING', prices: [] } as never)
    await waitFor(() => expect(sinoDesatualizado()).toBe(true))
  })

  it('qualquer outra ação do painel que dá certo', async () => {
    const { result } = renderHook(() => useMutation({ mutationFn: () => Promise.resolve('ok') }), { wrapper })
    await result.current.mutateAsync()
    expect(sinoDesatualizado()).toBe(true)
  })

  it('ação que falha não mexe no sino', async () => {
    const { result } = renderHook(() => useMutation({ mutationFn: () => Promise.reject(new Error('400')) }), { wrapper })
    await expect(result.current.mutateAsync()).rejects.toThrow()
    expect(sinoDesatualizado()).toBe(false)
  })

  it('sem login (site público, convite): não busca nem marca o sino', async () => {
    localStorage.removeItem('token')
    const { result } = renderHook(() => useMutation({ mutationFn: () => Promise.resolve('ok') }), { wrapper })
    await result.current.mutateAsync()
    await esperarOSino()
    expect(sinoDesatualizado()).toBe(false)
    expect(buscasDoSino()).toBe(0)
  })
})

describe('com o sino na tela', () => {
  async function montarSino() {
    // Espera alguma busca agendada por um teste anterior, para não contar a mais.
    await esperarOSino()
    const hook = renderHook(
      () => ({ sino: useNotifications(), marcar: useMarkNotificationsRead() }),
      { wrapper },
    )
    await waitFor(() => expect(hook.result.current.sino.isFetching).toBe(false))
    return { ...hook, buscasAntes: buscasDoSino() }
  }

  it('a pendência resolvida some do sino logo depois da ação', async () => {
    const { buscasAntes } = await montarSino()
    expect(dados()?.pending).toHaveLength(1)

    servidor = { ...servidor, pendingCount: 0, pending: [] } // a API já não manda a pendência
    const acao = renderHook(() => useMutation({ mutationFn: () => Promise.resolve('ok') }), { wrapper })
    await act(() => acao.result.current.mutateAsync())

    await waitFor(() => expect(dados()?.pending).toHaveLength(0))
    expect(buscasDoSino()).toBe(buscasAntes + 1)
  })

  it('uma sequência de ações (excluir em lotes) vira uma busca só', async () => {
    const { buscasAntes } = await montarSino()
    const acao = renderHook(() => useMutation({ mutationFn: (n: number) => Promise.resolve(n) }), { wrapper })
    await act(async () => {
      await Promise.all([1, 2, 3, 4, 5].map(n => acao.result.current.mutateAsync(n)))
    })
    await esperarOSino()
    expect(buscasDoSino()).toBe(buscasAntes + 1)
  })

  it('marcar como lido busca uma vez só (não duas)', async () => {
    const { result, buscasAntes } = await montarSino()
    await act(() => result.current.marcar.mutateAsync(['e1']))
    await esperarOSino()
    expect(buscasDoSino()).toBe(buscasAntes + 1)
    expect(dados()?.events[0].read).toBe(true)
    expect(dados()?.unreadCount).toBe(0)
  })

  it('uma busca no meio do PATCH não desfaz a marcação feita na tela', async () => {
    const { result } = await montarSino()
    segurarPatch = true
    act(() => { result.current.marcar.mutate(['e1']) })
    await waitFor(() => expect(patch).not.toBeNull())
    expect(dados()?.events[0].read).toBe(true)

    // Abrir o sino, voltar à aba ou outra ação: a API ainda responde "não lido".
    await act(() => queryClient.refetchQueries({ queryKey: NOTIFICATIONS_KEY }))
    expect(dados()?.events[0].read).toBe(true)
    expect(dados()?.unreadCount).toBe(0)

    await act(async () => { patch!.terminar() })
    await waitFor(() => expect(result.current.marcar.isSuccess).toBe(true))
    expect(dados()?.events[0].read).toBe(true)
  })

  it('se o PATCH falha, o aviso volta a não lido (a marcação não fica presa)', async () => {
    const { result } = await montarSino()
    segurarPatch = true
    act(() => { result.current.marcar.mutate(['e1']) })
    await waitFor(() => expect(patch).not.toBeNull())

    await act(async () => { patch!.falhar() })
    await waitFor(() => expect(result.current.marcar.isError).toBe(true))
    await waitFor(() => expect(result.current.sino.isFetching).toBe(false))
    expect(dados()?.events[0].read).toBe(false)

    await act(() => queryClient.refetchQueries({ queryKey: NOTIFICATIONS_KEY }))
    expect(dados()?.events[0].read).toBe(false)
    expect(dados()?.unreadCount).toBe(1)
  })
})
