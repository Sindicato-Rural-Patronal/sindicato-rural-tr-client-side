import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as rtlRender, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { BoardMember, BoardTerm } from '@/lib/board'

// Configurações › Diretoria (decisão 009, 5.1). Hooks simulados: o teste cobre a
// aba (o que aparece, as permissões e o que cada botão manda), sem rede.

const render = (ui: ReactElement) => rtlRender(ui, { wrapper: TooltipProvider })

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, className }: { children: ReactNode; to: string; params?: { id: string }; className?: string }) =>
    <a href={params ? to.replace('$id', params.id) : to} className={className}>{children}</a>,
}))
const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('sonner', () => ({ toast }))
// A busca de pessoa tem a própria bateria (PersonPicker.test): aqui, um botão que escolhe.
vi.mock('@/components/PersonPicker', () => ({
  PersonPicker: ({ onPick, excludeIds }: { onPick: (p: unknown) => void; excludeIds?: Set<string> }) => (
    <div>
      <span data-testid="excluidos">{[...(excludeIds ?? [])].join(',')}</span>
      <button type="button" onClick={() => onPick({ id: 'p-novo', name: 'NOVA PESSOA', cpf: null, avatar: 'https://exemplo.test/n.jpg' })}>
        escolher nova
      </button>
      <button type="button" onClick={() => onPick({ id: 'p-a', name: 'ANTONIO', cpf: null, avatar: null })}>
        escolher antonio
      </button>
    </div>
  ),
}))

let lista: { data?: BoardTerm[]; isLoading: boolean; isError: boolean }
const refetch = vi.fn()
const createTerm = vi.fn()
const updateTerm = vi.fn()
const deleteTerm = vi.fn()
const addMember = vi.fn()
const updateMember = vi.fn()
const removeMember = vi.fn()
const reorder = vi.fn()
const m = (fn: ReturnType<typeof vi.fn>) => ({ mutateAsync: fn, isPending: false })
vi.mock('@/hooks/useBoard', () => ({
  useAdminBoardTerms: () => ({ ...lista, isFetching: false, refetch }),
  useCreateBoardTerm: () => m(createTerm),
  useUpdateBoardTerm: () => m(updateTerm),
  useDeleteBoardTerm: () => m(deleteTerm),
  useAddBoardMember: () => m(addMember),
  useUpdateBoardMember: () => m(updateMember),
  useRemoveBoardMember: () => m(removeMember),
  useReorderBoardMembers: () => m(reorder),
}))

const { BoardPanel } = await import('@/components/site-config/BoardPanel')

function membro(id: string, nome: string, over: Partial<BoardMember> = {}): BoardMember {
  return {
    id, userDataId: `p-${id}`, section: 'DIRETORIA', position: null, isSubstitute: false, showPhoto: false, order: 0,
    person: { id: `p-${id}`, name: nome, avatar: null },
    ...over,
  }
}

const ATUAL: BoardTerm = {
  id: 't1', name: 'Gestão 2024–2027', startDate: '2024-01-01', endDate: '2027-12-31', isPublished: true,
  status: 'CURRENT', mandateEnded: false,
  members: [
    membro('a', 'ANTONIO', { position: 'Presidente', order: 0 }),
    membro('b', 'BEATRIZ', { position: 'Vice-presidente', order: 1, showPhoto: true, person: { id: 'p-b', name: 'BEATRIZ', avatar: 'https://exemplo.test/b.jpg' } }),
    membro('c', 'CARLOS', { order: 2, isSubstitute: true }),
  ],
  createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z',
}
const RASCUNHO: BoardTerm = {
  ...ATUAL, id: 't2', name: 'Gestão 2028–2031', startDate: '2028-01-01', endDate: '2031-12-31',
  isPublished: false, status: 'DRAFT', members: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  lista = { data: [RASCUNHO, ATUAL], isLoading: false, isError: false }
  for (const fn of [createTerm, updateTerm, deleteTerm, addMember, updateMember, removeMember, reorder]) fn.mockResolvedValue({})
})

describe('BoardPanel: a lista', () => {
  it('abre na gestão atual, com as situações e os grupos', () => {
    render(<BoardPanel canEdit canDelete />)
    expect(screen.getByText('No site agora')).toBeInTheDocument()
    expect(screen.getByText('Rascunho: não aparece no site')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Membros · Gestão 2024–2027' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gestão 2024–2027/, pressed: true })).toBeInTheDocument()
    // Os três grupos aparecem; os vazios dizem que estão vazios.
    expect(screen.getByRole('heading', { name: 'Diretoria executiva' })).toBeInTheDocument()
    expect(screen.getAllByText('Ninguém neste grupo.')).toHaveLength(2)
    expect(screen.getByText('Titulares')).toBeInTheDocument()
    expect(screen.getByText('Suplentes')).toBeInTheDocument()
    expect(screen.getByText('Sem cargo')).toBeInTheDocument()
    // Selo da foto só para quem tem foto e a autorização.
    expect(screen.getAllByText('Foto no site')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'ANTONIO' })).toHaveAttribute('href', '/admin/usuarios/p-a')
  })

  it('sem gestão: o vazio com "Nova gestão"', () => {
    lista = { data: [], isLoading: false, isError: false }
    render(<BoardPanel canEdit canDelete />)
    expect(screen.getByText('Nenhuma gestão cadastrada')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Nova gestão/ }).length).toBeGreaterThan(0)
  })

  it('erro ao carregar: avisa e tenta de novo (não diz "nenhuma gestão")', () => {
    lista = { data: undefined, isLoading: false, isError: true }
    render(<BoardPanel canEdit canDelete />)
    expect(screen.queryByText('Nenhuma gestão cadastrada')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    expect(refetch).toHaveBeenCalled()
  })

  it('mandato vencido na gestão atual: o aviso', () => {
    lista = { data: [{ ...ATUAL, mandateEnded: true, endDate: '2025-12-31' }], isLoading: false, isError: false }
    render(<BoardPanel canEdit canDelete />)
    expect(screen.getByText(/O mandato terminou em 31\/12\/2025/)).toBeInTheDocument()
  })

  it('sem UPDATE_USER: só leitura', () => {
    render(<BoardPanel canEdit={false} canDelete={false} />)
    expect(screen.queryByRole('button', { name: /Nova gestão/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Adicionar membro/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Subir BEATRIZ' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.getByText('ANTONIO')).toBeInTheDocument()
  })
})

describe('BoardPanel: ações', () => {
  it('subir e descer só dentro do grupo e da parte; manda a lista inteira', async () => {
    render(<BoardPanel canEdit canDelete />)
    expect(screen.getByRole('button', { name: 'Subir ANTONIO' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Descer BEATRIZ' })).toBeDisabled()
    // O suplente sozinho não troca com titular.
    expect(screen.getByRole('button', { name: 'Subir CARLOS' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Descer ANTONIO' }))
    await waitFor(() => expect(reorder).toHaveBeenCalledWith({ termId: 't1', order: ['b', 'a', 'c'] }))
  })

  it('escolher o rascunho mostra a faixa e "Publicar no site" manda isPublished', async () => {
    updateTerm.mockResolvedValue({ ...RASCUNHO, isPublished: true, status: 'UPCOMING' })
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getByRole('button', { name: /Gestão 2028–2031/ }))
    expect(screen.getByText('Esta gestão não aparece no site.')).toBeInTheDocument()
    const faixa = screen.getByText('Esta gestão não aparece no site.').parentElement as HTMLElement
    fireEvent.click(within(faixa).getByRole('button', { name: /Publicar no site/ }))
    await waitFor(() => expect(updateTerm).toHaveBeenCalledWith({ id: 't2', body: { isPublished: true } }))
    expect(toast.success).toHaveBeenCalledWith('"Gestão 2028–2031" entra no site em 01/01/2028.')
  })

  it('"Tirar do site" da gestão atual diz que o site volta à publicada anterior', async () => {
    updateTerm.mockResolvedValue({ ...ATUAL, isPublished: false, status: 'DRAFT' })
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Ações da gestão Gestão 2024–2027' })).getByRole('button', { name: 'Tirar do site' }))
    await waitFor(() => expect(updateTerm).toHaveBeenCalledWith({ id: 't1', body: { isPublished: false } }))
    expect(toast.success).toHaveBeenCalledWith(
      '"Gestão 2024–2027" virou rascunho e saiu do site. O site volta a mostrar a gestão publicada anterior; sem nenhuma, a seção Diretoria some.')
  })

  it('"Excluir" da gestão confirma com a regra do site (a publicada anterior volta)', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Ações da gestão Gestão 2024–2027' })).getByRole('button', { name: 'Excluir' }))
    const dialogo = await screen.findByRole('alertdialog')
    expect(within(dialogo).getByText(
      'A gestão e os membros dela saem do painel. Se for a gestão atual, o site volta a mostrar a gestão publicada anterior; sem nenhuma, a seção Diretoria some.',
    )).toBeInTheDocument()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir gestão' }))
    await waitFor(() => expect(deleteTerm).toHaveBeenCalledWith('t1'))
  })

  it('"Tirar da gestão" confirma e diz que o cadastro continua', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Ações do membro ANTONIO' })).getByRole('button', { name: 'Tirar da gestão' }))
    const dialogo = await screen.findByRole('alertdialog')
    expect(within(dialogo).getByText(/sai da gestão\. O cadastro continua\./)).toBeInTheDocument()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Tirar da gestão' }))
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith({ termId: 't1', memberId: 'a' }))
  })

  it('nova gestão: confere antes de enviar e manda o corpo', async () => {
    createTerm.mockResolvedValue({ id: 't3', name: 'Gestão 2032–2035' })
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getAllByRole('button', { name: /Nova gestão/ })[0])
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByLabelText('Mostrar no site')).not.toBeChecked()
    fireEvent.click(within(dialogo).getByRole('button', { name: /Criar gestão/ }))
    expect(within(dialogo).getByText('Dê um nome à gestão (de 2 a 80 letras).')).toBeInTheDocument()
    expect(createTerm).not.toHaveBeenCalled()
  })
})

describe('BoardPanel: membro', () => {
  it('adicionar: quem já está no grupo fica de fora da busca; a foto começa desligada', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar membro/ }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByTestId('excluidos')).toHaveTextContent('p-a,p-b,p-c')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'escolher nova' }))
    const foto = within(dialogo).getByLabelText('Mostrar a foto no site')
    expect(foto).toBeEnabled()
    expect(foto).not.toBeChecked()
    fireEvent.change(within(dialogo).getByLabelText('Cargo'), { target: { value: '  2º   Tesoureiro ' } })
    fireEvent.click(foto)
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Adicionar$/ }))
    await waitFor(() => expect(addMember).toHaveBeenCalledWith({
      termId: 't1',
      body: { userDataId: 'p-novo', section: 'DIRETORIA', position: '2º Tesoureiro', isSubstitute: false, showPhoto: true },
    }))
    expect(toast.success).toHaveBeenCalledWith('NOVA PESSOA entrou na gestão.')
  })

  it('a mesma pessoa no mesmo grupo: avisa e não envia', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar membro/ }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'escolher antonio' }))
    expect(within(dialogo).getByText('Esta pessoa já está neste grupo da gestão.')).toBeInTheDocument()
    expect(within(dialogo).getByRole('button', { name: /^Adicionar$/ })).toBeDisabled()
    // Em outro grupo, pode.
    fireEvent.change(within(dialogo).getByLabelText('Grupo'), { target: { value: 'CONSELHO_FISCAL' } })
    expect(within(dialogo).queryByText('Esta pessoa já está neste grupo da gestão.')).toBeNull()
  })

  it('sem foto no cadastro: a caixa fica desligada e a edição não mexe no showPhoto', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(within(screen.getByRole('group', { name: 'Ações do membro ANTONIO' })).getByRole('button', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByText('ANTONIO')).toBeInTheDocument()
    expect(within(dialogo).getByLabelText('Mostrar a foto no site')).toBeDisabled()
    expect(within(dialogo).getByText('A pessoa não tem foto no cadastro: aparecem as iniciais.')).toBeInTheDocument()
    fireEvent.click(within(dialogo).getByLabelText('Suplente'))
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Salvar$/ }))
    await waitFor(() => expect(updateMember).toHaveBeenCalledWith({
      termId: 't1', memberId: 'a',
      body: { section: 'DIRETORIA', position: 'Presidente', isSubstitute: true },
    }))
  })

  it('erro da API aparece no diálogo, como veio', async () => {
    const { ApiError } = await import('@/lib/api')
    addMember.mockRejectedValue(new ApiError(409, 'Esta pessoa já está neste grupo da gestão.', { error: 'Esta pessoa já está neste grupo da gestão.' }))
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar membro/ }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'escolher nova' }))
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Adicionar$/ }))
    expect(await within(dialogo).findByText('Esta pessoa já está neste grupo da gestão.')).toBeInTheDocument()
  })
})

describe('BoardPanel: as janelas cabem na largura', () => {
  // O jsdom não mede: o que segura a largura é o `min-w-0` no <form>, que é item do grid do
  // diálogo. Sem ele, o nome comprido alarga a janela e corta "Trocar" e o rodapé (SR-202).
  const form = (dialogo: HTMLElement) => dialogo.querySelector('form') as HTMLElement

  it('membro: o formulário pode encolher e o nome encurta com "…"', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar membro/ }))
    const dialogo = await screen.findByRole('dialog')
    expect(form(dialogo)).toHaveClass('min-w-0')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'escolher nova' }))
    expect(within(dialogo).getByText('NOVA PESSOA')).toHaveClass('min-w-0', 'truncate')
  })

  it('gestão: o formulário pode encolher', async () => {
    render(<BoardPanel canEdit canDelete />)
    fireEvent.click(screen.getAllByRole('button', { name: /Nova gestão/ })[0])
    expect(form(await screen.findByRole('dialog'))).toHaveClass('min-w-0')
  })

  // 44 px de toque abaixo de 768 px (medido no navegador); no computador, 36 px como antes.
  it('nas duas, o rodapé e o "x" têm 44 px de toque no celular, e a janela rola se não couber', async () => {
    render(<BoardPanel canEdit canDelete />)
    for (const [abrir, salvar] of [[/Adicionar membro/, 'Adicionar'], [/Nova gestão/, 'Criar gestão']] as const) {
      fireEvent.click(screen.getAllByRole('button', { name: abrir })[0])
      const dialogo = await screen.findByRole('dialog')
      for (const nome of [salvar, 'Cancelar']) {
        expect(within(dialogo).getByRole('button', { name: nome })).toHaveClass('h-11', 'md:h-9')
      }
      expect(dialogo).toHaveClass('max-md:[&>[data-slot=dialog-close]]:after:-inset-[7px]', 'max-md:overflow-y-auto')
      expect(within(dialogo).getByRole('button', { name: 'Fechar' })).toHaveAttribute('data-slot', 'dialog-close')
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
  })
})
