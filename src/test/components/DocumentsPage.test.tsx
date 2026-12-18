import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as rtlRender, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement, ReactNode } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { AdminPublicDocument } from '@/lib/public-documents'

// Painel › Documentos do site (decisão 012, A5). Hooks simulados: o teste cobre
// a tela (o que aparece, as permissões e o que cada botão manda), sem rede.
// Os dados são inventados.

const render = (ui: ReactElement) => rtlRender(ui, { wrapper: TooltipProvider })

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to: string; className?: string }) =>
    <a href={to} className={className}>{children}</a>,
}))
const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('sonner', () => ({ toast }))

let perms: string[] = []
vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: (p: string) => perms.includes(p), isLoading: false }),
}))

let lista: { data?: AdminPublicDocument[]; isLoading: boolean; isError: boolean }
const refetch = vi.fn()
const createDoc = vi.fn()
const updateDoc = vi.fn()
const uploadDoc = vi.fn()
const deleteDoc = vi.fn()
const openFile = vi.fn()
const m = (fn: ReturnType<typeof vi.fn>) => ({ mutateAsync: fn, isPending: false })
vi.mock('@/hooks/usePublicDocuments', () => ({
  useAdminPublicDocuments: () => ({ ...lista, isFetching: false, refetch }),
  useCreatePublicDocument: () => m(createDoc),
  useUpdatePublicDocument: () => m(updateDoc),
  useUploadPublicDocumentFile: () => m(uploadDoc),
  useDeletePublicDocument: () => m(deleteDoc),
  openAdminDocumentFile: (...args: unknown[]) => openFile(...args),
}))

// jsdom não tem ResizeObserver, e a dica dos botões da linha e o menu "Mais" medem
// a setinha com ele ao abrir (o mesmo do RegistrationsTab.test, SR-108).
class ResizeObserverFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

const { DocumentsPage } = await import('@/components/documentos/DocumentsPage')
const { ApiError } = await import('@/lib/api')

const TODAS = ['READ_BANNER', 'CREATE_BANNER', 'UPDATE_BANNER', 'DELETE_BANNER']

function doc(id: string, over: Partial<AdminPublicDocument> = {}): AdminPublicDocument {
  return {
    id, category: 'CONVENCOES', title: `Convenção ${id}`, description: null,
    validFrom: '2026-05-01', validUntil: '2027-04-30', registrationNumber: 'MR000001/2026', protocolDate: '2026-06-10',
    isPublished: true, status: 'PUBLISHED', isCurrent: true, validityEnded: false,
    file: { originalName: `${id}.pdf`, size: 1234567, uploadedAt: '2026-06-11T12:00:00.000Z' },
    createdById: 'u1', updatedById: null, createdAt: '2026-06-11T12:00:00.000Z', updatedAt: '2026-06-11T12:00:00.000Z',
    ...over,
  }
}

const VIGENTE = doc('2026', { title: 'Convenção coletiva 2026/2027' })
const ANTIGA = doc('2025', {
  title: 'Convenção coletiva 2025/2026', validFrom: '2025-05-01', validUntil: '2026-04-30', isCurrent: false, validityEnded: true,
})
const RASCUNHO = doc('estatuto', {
  category: 'ESTATUTO', title: 'Estatuto social', validFrom: '2019-03-15', validUntil: null, registrationNumber: null,
  protocolDate: null, isPublished: false, status: 'DRAFT', isCurrent: false,
})
const SEM_PDF = doc('folder', {
  category: 'INSTITUCIONAL', title: 'Folder institucional', validFrom: null, validUntil: null, registrationNumber: null,
  protocolDate: null, isPublished: false, status: 'NO_FILE', isCurrent: false, file: null,
})

function linha(titulo: string) {
  return screen.getByText(titulo).closest('li') as HTMLElement
}

async function abrirMais(titulo: string) {
  await userEvent.click(within(linha(titulo)).getByRole('button', { name: 'Mais ações' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  perms = TODAS
  lista = { data: [SEM_PDF, ANTIGA, RASCUNHO, VIGENTE], isLoading: false, isError: false }
  for (const fn of [createDoc, updateDoc, uploadDoc, deleteDoc, openFile]) fn.mockResolvedValue({})
})

describe('DocumentsPage: a lista', () => {
  it('título, texto do topo, "Ver no site" e "Novo documento"', () => {
    render(<DocumentsPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Documentos do site' })).toBeInTheDocument()
    expect(screen.getByText('PDFs que qualquer pessoa pode baixar na página Documentos do site.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver no site/ })).toHaveAttribute('href', '/documentos')
    expect(screen.getAllByRole('button', { name: /Novo documento/ }).length).toBeGreaterThan(0)
  })

  it('agrupa por categoria na ordem do site, com os selos, a vigência, o registro e o arquivo', () => {
    render(<DocumentsPage />)
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual([
      'Convenções trabalhistas', 'Estatuto', 'Institucional',
    ])
    const vigente = linha('Convenção coletiva 2026/2027')
    expect(within(vigente).getByText('No site')).toBeInTheDocument()
    expect(within(vigente).getByText('Vigente')).toBeInTheDocument()
    expect(within(vigente).getByText('01/05/2026 a 30/04/2027')).toBeInTheDocument()
    expect(within(vigente).getByText('Registro MR000001/2026')).toBeInTheDocument()
    expect(within(vigente).getByText('2026.pdf · 1,2 MB')).toBeInTheDocument()
    // A antiga vem embaixo da vigente e não ganha "Vigente".
    const itens = within(vigente.closest('ul')!).getAllByRole('listitem')
    expect(itens.map(li => li.querySelector('.font-medium')?.textContent)).toEqual([
      'Convenção coletiva 2026/2027', 'Convenção coletiva 2025/2026',
    ])
    expect(within(linha('Convenção coletiva 2025/2026')).queryByText('Vigente')).not.toBeInTheDocument()
    expect(within(linha('Estatuto social')).getByText('Rascunho')).toBeInTheDocument()
    expect(within(linha('Estatuto social')).getByText('15/03/2019')).toBeInTheDocument()
    expect(within(linha('Folder institucional')).getByText('Sem PDF')).toBeInTheDocument()
  })

  it('o filtro de categoria deixa só a escolhida', () => {
    render(<DocumentsPage />)
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'ESTATUTO' } })
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Estatuto'])
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'DEMARCACAO' } })
    expect(screen.getByText('Nenhum documento em Demarcação de terras')).toBeInTheDocument()
  })

  it('a faixa da convenção vencida só aparece quando a mais recente venceu e nenhuma está vigente', () => {
    const { unmount } = render(<DocumentsPage />)
    expect(screen.queryByText(/A convenção mais recente venceu/)).not.toBeInTheDocument()
    unmount()
    lista = { data: [ANTIGA], isLoading: false, isError: false }
    render(<DocumentsPage />)
    expect(screen.getByText('A convenção mais recente venceu em 30/04/2026. Quando a nova for registrada, cadastre aqui.'))
      .toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Nova convenção/ }))
    expect(screen.getByLabelText('Categoria', { selector: '#doc-category' })).toHaveValue('CONVENCOES')
  })

  it('sem nenhum documento: o vazio com "Novo documento"', () => {
    lista = { data: [], isLoading: false, isError: false }
    render(<DocumentsPage />)
    expect(screen.getByText('Nenhum documento cadastrado')).toBeInTheDocument()
    expect(screen.queryByLabelText('Categoria')).not.toBeInTheDocument()
  })

  it('erro ao carregar não é vazio: "Tentar de novo"', () => {
    lista = { data: undefined, isLoading: false, isError: true }
    render(<DocumentsPage />)
    expect(screen.getByText('Não foi possível carregar os documentos.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum documento cadastrado')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    expect(refetch).toHaveBeenCalled()
  })
})

describe('DocumentsPage: as ações', () => {
  it('"Ver PDF" abre o PDF do painel; sem PDF a ação não aparece', async () => {
    render(<DocumentsPage />)
    fireEvent.click(within(linha('Convenção coletiva 2026/2027')).getByRole('button', { name: 'Ver PDF' }))
    await waitFor(() => expect(openFile).toHaveBeenCalledWith(VIGENTE))
    expect(within(linha('Folder institucional')).queryByRole('button', { name: 'Ver PDF' })).not.toBeInTheDocument()
  })

  it('"Ver PDF" que falha mostra o erro da API', async () => {
    openFile.mockRejectedValue(new Error('O documento ainda não tem PDF.'))
    render(<DocumentsPage />)
    fireEvent.click(within(linha('Estatuto social')).getByRole('button', { name: 'Ver PDF' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('O documento ainda não tem PDF.'))
  })

  it('o documento sem PDF mostra "Enviar PDF" à vista; o PDF escolhido vai para a API', async () => {
    uploadDoc.mockResolvedValue(doc('folder'))
    render(<DocumentsPage />)
    const enviar = within(linha('Folder institucional')).getByRole('button', { name: 'Enviar PDF' })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    fireEvent.click(enviar)
    expect(click).toHaveBeenCalled()
    const file = new File(['%PDF-1.4 %%EOF'], 'folder.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(uploadDoc).toHaveBeenCalledWith({ id: 'folder', file }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('PDF de "Folder institucional" enviado.'))
  })

  it('arquivo que não é PDF não vai para a API', () => {
    render(<DocumentsPage />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    vi.spyOn(input, 'click').mockImplementation(() => {})
    fireEvent.click(within(linha('Folder institucional')).getByRole('button', { name: 'Enviar PDF' }))
    fireEvent.change(input, { target: { files: [new File(['x'], 'foto.jpg', { type: 'image/jpeg' })] } })
    expect(uploadDoc).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('O arquivo não é um PDF. Envie o documento em PDF.')
  })

  it('"Publicar no site" e "Tirar do site" mandam isPublished; sem PDF fica desligado com o motivo', async () => {
    render(<DocumentsPage />)
    // No rascunho com PDF, "Publicar no site" fica no menu "Mais".
    await abrirMais('Estatuto social')
    await userEvent.click(await screen.findByRole('menuitem', { name: /Publicar no site/ }))
    await waitFor(() => expect(updateDoc).toHaveBeenCalledWith({ id: 'estatuto', body: { isPublished: true } }))
    expect(toast.success).toHaveBeenCalledWith('"Estatuto social" está no site.')

    await abrirMais('Convenção coletiva 2026/2027')
    await userEvent.click(await screen.findByRole('menuitem', { name: /Tirar do site/ }))
    await waitFor(() => expect(updateDoc).toHaveBeenCalledWith({ id: '2026', body: { isPublished: false } }))

    await abrirMais('Folder institucional')
    const publicar = await screen.findByRole('menuitem', { name: /Publicar no site/ })
    expect(publicar).toHaveAttribute('data-disabled')
    expect(publicar).toHaveTextContent('Envie o PDF antes de publicar o documento.')
  })

  it('excluir pede confirmação e manda o DELETE', async () => {
    render(<DocumentsPage />)
    await abrirMais('Estatuto social')
    await userEvent.click(await screen.findByRole('menuitem', { name: /Excluir/ }))
    expect(screen.getByText('O documento sai do site e do painel.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir documento' }))
    await waitFor(() => expect(deleteDoc).toHaveBeenCalledWith('estatuto'))
    expect(toast.success).toHaveBeenCalledWith('Documento "Estatuto social" excluído.')
  })

  it('só com "ver": sem Novo, Editar, Trocar, Publicar nem Excluir', () => {
    perms = ['READ_BANNER']
    render(<DocumentsPage />)
    expect(screen.queryByRole('button', { name: /Novo documento/ })).not.toBeInTheDocument()
    const vigente = linha('Convenção coletiva 2026/2027')
    expect(within(vigente).getByRole('button', { name: 'Ver PDF' })).toBeInTheDocument()
    expect(within(vigente).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(within(vigente).queryByRole('button', { name: /Mais ações/ })).not.toBeInTheDocument()
  })

  it('só com "criar": envia o primeiro PDF, mas não troca, não edita nem publica', () => {
    perms = ['READ_BANNER', 'CREATE_BANNER']
    render(<DocumentsPage />)
    const nomes = (titulo: string) =>
      within(linha(titulo)).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)
    expect(nomes('Folder institucional')).toEqual(['Enviar PDF'])
    // Com PDF, publicado ou rascunho, sobra só o "Ver PDF" (sem o menu "Mais").
    expect(nomes('Convenção coletiva 2026/2027')).toEqual(['Ver PDF'])
    expect(nomes('Estatuto social')).toEqual(['Ver PDF'])
    // No documento novo, "Mostrar no site" fica desligada: publicar é de quem edita.
    fireEvent.click(screen.getAllByRole('button', { name: /Novo documento/ })[0])
    expect(screen.getByLabelText('Mostrar no site')).toBeDisabled()
  })

  it('só com "editar": "Enviar PDF" no documento sem arquivo e "Trocar PDF" no que já tem', async () => {
    perms = ['READ_BANNER', 'UPDATE_BANNER']
    render(<DocumentsPage />)
    expect(within(linha('Folder institucional')).getByRole('button', { name: 'Enviar PDF' })).toBeInTheDocument()
    await abrirMais('Estatuto social')
    expect(await screen.findByRole('menuitem', { name: /Trocar PDF/ })).toBeInTheDocument()
  })

  it('a API recusou a troca do PDF: aparece a mensagem dela', async () => {
    // O documento ganhou PDF por outra pessoa enquanto a tela ainda mostrava "Enviar PDF".
    perms = ['READ_BANNER', 'CREATE_BANNER']
    uploadDoc.mockRejectedValue(new ApiError(403, 'Trocar o PDF exige a permissão de editar banners.'))
    render(<DocumentsPage />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    vi.spyOn(input, 'click').mockImplementation(() => {})
    fireEvent.click(within(linha('Folder institucional')).getByRole('button', { name: 'Enviar PDF' }))
    fireEvent.change(input, { target: { files: [new File(['%PDF-1.4 %%EOF'], 'folder.pdf', { type: 'application/pdf' })] } })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Trocar o PDF exige a permissão de editar banners.'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('"Editar" abre o diálogo com o documento', () => {
    render(<DocumentsPage />)
    fireEvent.click(within(linha('Convenção coletiva 2026/2027')).getByRole('button', { name: 'Editar' }))
    expect(screen.getByRole('heading', { name: 'Editar documento' })).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Convenção coletiva 2026/2027')
  })
})
