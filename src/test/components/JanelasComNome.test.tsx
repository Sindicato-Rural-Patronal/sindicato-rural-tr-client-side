import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MergeCandidate } from '@/components/cadastro/merge-people'
import '@/i18n'

// Janelas do painel que mostram o nome de uma pessoa (SR-204): o DialogContent é uma grade,
// e o conteúdo sem `min-w-0` cresce até o tamanho do nome inteiro, levando os botões para
// fora da janela. O jsdom não mede largura: aqui ficam as classes; a medida foi no navegador.
// A reserva e a Unimed têm o mesmo teste nos arquivos delas.

const NOME = 'ANTONIO CARLOS DE ALBUQUERQUE CAVALCANTI NETO DOS SANTOS FIGUEIREDO'

const mutacao = () => ({ mutateAsync: vi.fn(), isPending: false })
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true, isLoading: false, isError: false }) }))
vi.mock('@/hooks/usePublicContactsAdmin', () => ({
  useAdminPublicContacts: () => ({ data: [], isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useAddPublicContact: mutacao, useUpdatePublicContact: mutacao,
  useRemovePublicContact: mutacao, useReorderPublicContacts: mutacao,
}))
vi.mock('@/hooks/useAdmin', async importOriginal => ({
  ...(await importOriginal<typeof import('@/hooks/useAdmin')>()),
  useAdminUsers: () => ({
    data: { data: [{ id: 'p1', name: NOME, cpf: '18318300190', phone: '44991830001', email: null, avatar: null }] },
    isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
  }),
}))
let people: MergeCandidate[] = []
vi.mock('@/components/cadastro/merge-people', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/cadastro/merge-people')>()),
  useMergePreview: () => ({ data: { people }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useMergePeople: mutacao,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const { PublicContactsPanel } = await import('@/components/site-config/PublicContactsPanel')
const { MergePeopleDialog } = await import('@/components/cadastro/MergePeopleDialog')

const candidato = (id: string, name: string): MergeCandidate => ({
  id, name, cpf: null, email: null, phone: '44991830001', createdAt: '2026-12-18T12:00:00.000Z', hasLogin: false,
  counts: { registrations: 0, companies: 0, properties: 0, relations: 0 },
})

beforeEach(() => { people = [candidato('p0', 'JUNTA TESTE'), candidato('p1', NOME)] })

describe('janelas com nome de pessoa', () => {
  it('Adicionar contato público: o nome corta, na busca e depois de escolhida', async () => {
    const usuario = userEvent.setup()
    render(<PublicContactsPanel canEdit />)
    await usuario.click(screen.getAllByRole('button', { name: /Adicionar contato/ })[0])
    const formulario = screen.getByRole('dialog').querySelector('form')
    expect(formulario).toHaveClass('min-w-0')
    expect(screen.getByText(NOME)).toHaveClass('truncate')
    await usuario.click(screen.getByText(NOME))
    expect(screen.getByRole('button', { name: 'Trocar' })).toBeInTheDocument()
    expect(screen.getByText(NOME)).toHaveClass('truncate')
  })

  it('Juntar com outro cadastro: os dois cartões encolhem com a janela', () => {
    const props = { onOpenChange: vi.fn(), person: { id: 'p0', name: 'JUNTA TESTE' }, otherId: 'p1' }
    const { rerender } = render(<MergePeopleDialog open={false} {...props} />)
    rerender(<MergePeopleDialog open {...props} />)
    const cartao = screen.getByRole('button', { name: new RegExp(NOME) })
    expect(cartao).toHaveClass('min-w-0')
    const coluna = Array.from(screen.getByRole('dialog').children).find(e => e.contains(cartao))
    expect(coluna).toHaveClass('min-w-0')
  })

  it('Juntar com outro cadastro: rola só depois de escolhido o outro cadastro', async () => {
    const usuario = userEvent.setup()
    render(<MergePeopleDialog open onOpenChange={vi.fn()} person={{ id: 'p0', name: 'JUNTA TESTE' }} />)
    await usuario.type(screen.getByLabelText('Outro cadastro da mesma pessoa'), 'ANTONIO')
    const nome = await screen.findByText(NOME)
    // Na busca a janela é baixa e a lista de nomes sai por baixo dela: rolando, ficaria cortada.
    expect(screen.getByRole('dialog')).not.toHaveClass('overflow-y-auto')
    await usuario.click(nome)
    // Com os dois cadastros ela passa da altura do celular, e o "Juntar cadastros" ficava fora do alcance.
    expect(screen.getByText('Qual cadastro fica?')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveClass('max-h-[90vh]', 'overflow-y-auto')
  })
})
