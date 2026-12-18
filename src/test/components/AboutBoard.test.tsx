import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import '@/i18n'
import type { PublicBoard } from '@/lib/board'

// Seção "Diretoria" da página Sobre (decisão 009, 5.2). A consulta é simulada:
// o teste cobre o que aparece (e o que não aparece) com cada resposta de GET /board.

type Estado = { data?: PublicBoard; isLoading?: boolean; isError?: boolean }
let estado: Estado = {}
const refetch = vi.fn()
vi.mock('@/hooks/useBoard', () => ({
  usePublicBoard: () => ({ isLoading: false, isError: false, isFetching: false, refetch, ...estado }),
}))

const { AboutBoard } = await import('@/components/board/AboutBoard')

const TERM = { name: 'Gestão 2024–2027', startDate: '2024-01-01', endDate: '2027-12-31' }

beforeEach(() => {
  vi.clearAllMocks()
  estado = {}
})

describe('AboutBoard: quando a seção existe', () => {
  it('sem gestão atual, não desenha nada', () => {
    estado = { data: { term: null, groups: [] } }
    const { container } = render(<AboutBoard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('gestão sem nenhum membro também não desenha nada', () => {
    estado = { data: { term: TERM, groups: [{ section: 'DIRETORIA', label: 'Diretoria executiva', members: [] }] } }
    const { container } = render(<AboutBoard />)
    expect(container).toBeEmptyDOMElement()
  })

  it('carregando: o título e o esqueleto', () => {
    estado = { isLoading: true }
    render(<AboutBoard />)
    expect(screen.getByRole('heading', { name: 'Diretoria' })).toBeInTheDocument()
  })

  it('erro: avisa e oferece "Tentar de novo" (não some calado)', () => {
    estado = { isError: true }
    render(<AboutBoard />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    expect(refetch).toHaveBeenCalled()
  })
})

describe('AboutBoard: a gestão atual', () => {
  beforeEach(() => {
    estado = {
      data: {
        term: TERM,
        groups: [
          {
            section: 'DIRETORIA', label: 'Diretoria executiva', members: [
              { name: 'JOAO DA SILVA', position: 'Presidente', isSubstitute: false, photo: 'https://exemplo.test/joao.jpg' },
              { name: 'MARIA SOUZA', position: 'Vice-presidente', isSubstitute: false, photo: null },
            ],
          },
          { section: 'CONSELHO_FISCAL', label: 'Conselho fiscal', members: [] },
          {
            section: 'DELEGADOS', label: 'Delegados representantes', members: [
              { name: 'PEDRO LIMA', position: null, isSubstitute: false, photo: null },
              { name: 'ANA COSTA', position: 'Delegada', isSubstitute: true, photo: null },
            ],
          },
        ],
      },
    }
  })

  it('a âncora #diretoria e a linha do mandato', () => {
    const { container } = render(<AboutBoard />)
    expect(container.querySelector('section#diretoria')).toBeInTheDocument()
    expect(screen.getByText('Gestão 2024–2027 · mandato de 01/01/2024 a 31/12/2027')).toBeInTheDocument()
  })

  it('os grupos na ordem da API; grupo vazio não aparece', () => {
    render(<AboutBoard />)
    const grupos = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    expect(grupos).toEqual(['Diretoria executiva', 'Delegados representantes'])
    expect(screen.queryByText('Conselho fiscal')).toBeNull()
  })

  it('"Suplentes" só no grupo que tem suplente', () => {
    render(<AboutBoard />)
    const suplentes = screen.getAllByRole('heading', { name: 'Suplentes' })
    expect(suplentes).toHaveLength(1)
    const bloco = suplentes[0].parentElement as HTMLElement
    expect(within(bloco).getByText('ANA COSTA')).toBeInTheDocument()
    expect(within(bloco).queryByText('PEDRO LIMA')).toBeNull()
  })

  it('foto só quando a API manda (lazy, com o nome no alt); sem foto, as iniciais', () => {
    render(<AboutBoard />)
    const foto = screen.getByRole('img', { name: 'JOAO DA SILVA' })
    expect(foto).toHaveAttribute('src', 'https://exemplo.test/joao.jpg')
    expect(foto).toHaveAttribute('loading', 'lazy')
    expect(screen.queryByRole('img', { name: 'MARIA SOUZA' })).toBeNull()
    expect(screen.getByText('MS')).toBeInTheDocument()
  })

  it('o cargo aparece como veio; sem cargo, só o nome', () => {
    render(<AboutBoard />)
    expect(screen.getByText('Presidente')).toBeInTheDocument()
    const pedro = screen.getByText('PEDRO LIMA').parentElement as HTMLElement
    expect(pedro.querySelectorAll('p')).toHaveLength(1)
  })

  it('nunca mostra contato nem documento (a API nem manda)', () => {
    const { container } = render(<AboutBoard />)
    expect(container.textContent).not.toMatch(/@|CPF|\(\d{2}\)/)
  })
})
