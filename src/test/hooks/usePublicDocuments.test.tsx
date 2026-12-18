import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

// Documentos do site (decisão 012): o site lê sem token; o painel usa apiFetch e
// apiUpload; toda mudança pede de novo a lista do painel E a do site; "Ver PDF"
// abre a aba no clique e põe o PDF nela quando chega.

const apiFetch = vi.fn()
const apiUpload = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiUpload: (...args: unknown[]) => apiUpload(...args),
}))
const publicGet = vi.fn()
vi.mock('@/lib/public-fetch', () => ({ publicGet: (...args: unknown[]) => publicGet(...args) }))
const saveBlob = vi.fn()
vi.mock('@/utils/download', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/download')>()),
  saveBlob: (...args: unknown[]) => saveBlob(...args),
}))

const {
  ADMIN_DOCUMENTS_KEY, PUBLIC_DOCUMENTS_KEY, openAdminDocumentFile, useAdminPublicDocuments, useCreatePublicDocument,
  useDeletePublicDocument, usePublicDocumentsList, useUpdatePublicDocument, useUploadPublicDocumentFile,
} = await import('@/hooks/usePublicDocuments')

let qc: QueryClient
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}
const json = (body: unknown) => ({ json: () => Promise.resolve(body) })

beforeEach(() => {
  vi.clearAllMocks()
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
})

describe('consultas', () => {
  it('o site lê GET /public-documents sem token (publicGet)', async () => {
    publicGet.mockResolvedValue({ groups: [] })
    const { result } = renderHook(() => usePublicDocumentsList(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ groups: [] }))
    expect(publicGet).toHaveBeenCalledWith('/public-documents')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('o painel lê GET /admin/public-documents', async () => {
    apiFetch.mockResolvedValue(json([{ id: 'd1' }]))
    const { result } = renderHook(() => useAdminPublicDocuments(), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(apiFetch).toHaveBeenCalledWith('/admin/public-documents')
  })
})

describe('mudanças', () => {
  function invalidated(spy: { mock: { calls: unknown[][] } }) {
    return spy.mock.calls.map(c => (c[0] as { queryKey?: unknown } | undefined)?.queryKey)
  }

  it('criar é POST com o JSON (sem arquivo) e pede as duas listas de novo', async () => {
    apiFetch.mockResolvedValue(json({ id: 'novo', status: 'NO_FILE' }))
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const { result } = renderHook(() => useCreatePublicDocument(), { wrapper })
    const doc = await act(() => result.current.mutateAsync({ category: 'ESTATUTO', title: 'Estatuto' }))
    expect(doc).toEqual({ id: 'novo', status: 'NO_FILE' })
    expect(apiFetch).toHaveBeenCalledWith('/admin/public-documents', {
      method: 'POST', body: '{"category":"ESTATUTO","title":"Estatuto"}',
    })
    expect(invalidated(spy)).toEqual(expect.arrayContaining([ADMIN_DOCUMENTS_KEY, PUBLIC_DOCUMENTS_KEY]))
  })

  it('editar e publicar são PATCH; excluir é DELETE', async () => {
    apiFetch.mockResolvedValue(json({ id: 'd1' }))
    const upd = renderHook(() => useUpdatePublicDocument(), { wrapper })
    await act(() => upd.result.current.mutateAsync({ id: 'd1', body: { isPublished: true } }))
    expect(apiFetch).toHaveBeenCalledWith('/admin/public-documents/d1', { method: 'PATCH', body: '{"isPublished":true}' })
    const del = renderHook(() => useDeletePublicDocument(), { wrapper })
    await act(() => del.result.current.mutateAsync('d1'))
    expect(apiFetch).toHaveBeenCalledWith('/admin/public-documents/d1', { method: 'DELETE' })
  })

  it('o PDF vai por apiUpload no campo padrão (file) e pede as listas de novo', async () => {
    apiUpload.mockResolvedValue(json({ id: 'd1', status: 'DRAFT' }))
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const file = new File(['%PDF-1.4 %%EOF'], 'cct.pdf', { type: 'application/pdf' })
    const { result } = renderHook(() => useUploadPublicDocumentFile(), { wrapper })
    const doc = await act(() => result.current.mutateAsync({ id: 'd1', file }))
    expect(doc).toEqual({ id: 'd1', status: 'DRAFT' })
    expect(apiUpload).toHaveBeenCalledWith('/admin/public-documents/d1/file', file)
    expect(invalidated(spy)).toEqual(expect.arrayContaining([ADMIN_DOCUMENTS_KEY, PUBLIC_DOCUMENTS_KEY]))
  })
})

describe('"Ver PDF" do painel', () => {
  const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
  let aba: { opener: unknown; closed: boolean; close: ReturnType<typeof vi.fn>; location: { href: string }; document: Document }

  beforeEach(() => {
    aba = {
      opener: 'x', closed: false, close: vi.fn(), location: { href: '' },
      document: document.implementation.createHTMLDocument(''),
    }
    URL.createObjectURL = vi.fn(() => 'blob:pdf')
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => vi.restoreAllMocks())

  it('abre a aba no clique, com o texto de espera, e põe o PDF nela', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    apiFetch.mockResolvedValue({ blob: () => Promise.resolve(pdf) })
    const pending = openAdminDocumentFile({ id: 'd1', title: 'Estatuto' })
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(aba.opener).toBeNull()
    expect(aba.document.body.textContent).toMatch(/^Abrindo o PDF/)
    await pending
    expect(apiFetch).toHaveBeenCalledWith('/admin/public-documents/d1/file')
    expect(aba.location.href).toBe('blob:pdf')
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('navegador bloqueou a aba: baixa o PDF com o nome pelo título', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    apiFetch.mockResolvedValue({ blob: () => Promise.resolve(pdf) })
    await openAdminDocumentFile({ id: 'd1', title: 'Convenção coletiva 2026/2027' })
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'convencao-coletiva-2026-2027.pdf')
  })

  it('falhou: fecha a aba e o erro sobe para a tela', async () => {
    vi.spyOn(window, 'open').mockReturnValue(aba as unknown as Window)
    apiFetch.mockRejectedValue(new Error('O documento ainda não tem PDF.'))
    await expect(openAdminDocumentFile({ id: 'd1', title: 'X' })).rejects.toThrow('O documento ainda não tem PDF.')
    expect(aba.close).toHaveBeenCalled()
  })
})
