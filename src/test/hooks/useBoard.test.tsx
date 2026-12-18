import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { BoardMember, BoardTerm } from '@/lib/board'

// Diretoria (decisão 009): o site lê sem token; o painel usa apiFetch; toda
// mudança pede de novo as gestões E a diretoria do site; reordenar muda a tela
// na hora e volta se a API recusar.

const apiFetch = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}))
const publicGet = vi.fn()
vi.mock('@/lib/public-fetch', () => ({ publicGet: (...args: unknown[]) => publicGet(...args) }))

const {
  ADMIN_BOARD_KEY, PUBLIC_BOARD_KEY, useAddBoardMember, useAdminBoardTerms, useDeleteBoardTerm, usePublicBoard,
  useReorderBoardMembers, useUpdateBoardTerm,
} = await import('@/hooks/useBoard')

let qc: QueryClient
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}
const json = (body: unknown) => ({ json: () => Promise.resolve(body) })

function membro(id: string, order: number): BoardMember {
  return {
    id, userDataId: `p-${id}`, section: 'DIRETORIA', position: null, isSubstitute: false, showPhoto: false, order,
    person: { id: `p-${id}`, name: id, avatar: null },
  }
}
const TERM: BoardTerm = {
  id: 't1', name: 'Gestão 2024–2027', startDate: '2024-01-01', endDate: '2027-12-31', isPublished: true,
  status: 'CURRENT', mandateEnded: false, members: [membro('a', 0), membro('b', 1)],
  createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
})

describe('consultas', () => {
  it('o site lê GET /board sem token (publicGet)', async () => {
    publicGet.mockResolvedValue({ term: null, groups: [] })
    const { result } = renderHook(() => usePublicBoard(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ term: null, groups: [] }))
    expect(publicGet).toHaveBeenCalledWith('/board')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('o painel lê GET /admin/board-terms; desligado, não pede', async () => {
    apiFetch.mockResolvedValue(json([TERM]))
    const off = renderHook(() => useAdminBoardTerms({ enabled: false }), { wrapper })
    await new Promise(r => setTimeout(r, 20))
    expect(apiFetch).not.toHaveBeenCalled()
    off.unmount()
    const { result } = renderHook(() => useAdminBoardTerms(), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(apiFetch).toHaveBeenCalledWith('/admin/board-terms')
  })
})

describe('mudanças', () => {
  it('publicar manda PATCH com isPublished e pede as duas listas de novo', async () => {
    apiFetch.mockResolvedValue(json({ ...TERM, isPublished: false }))
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateBoardTerm(), { wrapper })
    await act(() => result.current.mutateAsync({ id: 't1', body: { isPublished: false } }))
    expect(apiFetch).toHaveBeenCalledWith('/admin/board-terms/t1', { method: 'PATCH', body: '{"isPublished":false}' })
    const keys = spy.mock.calls.map(c => c[0]?.queryKey)
    expect(keys).toContainEqual(ADMIN_BOARD_KEY)
    expect(keys).toContainEqual(PUBLIC_BOARD_KEY)
  })

  it('excluir é DELETE na gestão; adicionar membro é POST com o corpo', async () => {
    apiFetch.mockResolvedValue(json({}))
    const del = renderHook(() => useDeleteBoardTerm(), { wrapper })
    await act(() => del.result.current.mutateAsync('t1'))
    expect(apiFetch).toHaveBeenLastCalledWith('/admin/board-terms/t1', { method: 'DELETE' })

    const add = renderHook(() => useAddBoardMember(), { wrapper })
    const body = { userDataId: 'p9', section: 'DIRETORIA', position: 'Presidente', isSubstitute: false, showPhoto: false }
    await act(() => add.result.current.mutateAsync({ termId: 't1', body }))
    expect(apiFetch).toHaveBeenLastCalledWith('/admin/board-terms/t1/members', { method: 'POST', body: JSON.stringify(body) })
  })
})

describe('reordenar', () => {
  it('a ordem nova vai para a tela antes da resposta e para a API', async () => {
    qc.setQueryData(ADMIN_BOARD_KEY, [TERM])
    let responder!: (v: unknown) => void
    apiFetch.mockImplementation((path: string) =>
      path.endsWith('/reorder') ? new Promise(r => { responder = r }) : Promise.resolve(json([TERM])))
    const { result } = renderHook(() => useReorderBoardMembers(), { wrapper })
    act(() => { result.current.mutate({ termId: 't1', order: ['b', 'a'] }) })
    await waitFor(() => {
      const t = qc.getQueryData<BoardTerm[]>(ADMIN_BOARD_KEY)![0]
      expect(t.members.map(m => m.id)).toEqual(['b', 'a'])
    })
    expect(apiFetch).toHaveBeenCalledWith('/admin/board-terms/t1/members/reorder',
      { method: 'PATCH', body: '{"order":["b","a"]}' })
    responder(json({ message: 'ok' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('a API recusou: a ordem de antes volta', async () => {
    qc.setQueryData(ADMIN_BOARD_KEY, [TERM])
    apiFetch.mockImplementation((path: string) =>
      path.endsWith('/reorder') ? Promise.reject(new Error('HTTP 400')) : new Promise(() => {}))
    const { result } = renderHook(() => useReorderBoardMembers(), { wrapper })
    act(() => { result.current.mutate({ termId: 't1', order: ['b', 'a'] }) })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(qc.getQueryData<BoardTerm[]>(ADMIN_BOARD_KEY)![0].members.map(m => m.id)).toEqual(['a', 'b'])
  })
})
