import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import '@/i18n'
import type { PublicDocumentItem, PublicDocumentsResponse } from '@/lib/public-documents'

// Página /documentos do site (decisão 012, A5). A consulta é simulada: o teste
// cobre o que aparece com cada resposta de GET /public-documents. Os dados e os
// PDFs são inventados.

type Estado = { data?: PublicDocumentsResponse; isLoading?: boolean; isError?: boolean }
let estado: Estado = {}
const refetch = vi.fn()
vi.mock('@/hooks/usePublicDocuments', () => ({
  usePublicDocumentsList: () => ({ isLoading: false, isError: false, isFetching: false, refetch, ...estado }),
}))
const useSeo = vi.fn()
vi.mock('@/hooks/useSeo', () => ({ useSeo: (...args: unknown[]) => useSeo(...args) }))

const { PublicDocumentsPage } = await import('@/components/documentos/PublicDocumentsPage')

function item(id: string, over: Partial<PublicDocumentItem> = {}): PublicDocumentItem {
  return {
    id, title: `Documento ${id}`, description: null, validFrom: null, validUntil: null, isCurrent: false,
    registrationNumber: null, protocolDate: null,
    file: { name: `${id}.pdf`, size: 265 * 1024, url: `/public-documents/${id}/file?v=${id}hash` },
    ...over,
  }
}

const VIGENTE = item('cct26', {
  title: 'Convenção coletiva 2026/2027', description: 'Pisos salariais e reajuste.',
  validFrom: '2026-05-01', validUntil: '2027-04-30', isCurrent: true,
  registrationNumber: 'MR000001/2026', protocolDate: '2026-06-10',
  file: { name: 'convencao-coletiva-2026-2027.pdf', size: 1234567, url: '/public-documents/cct26/file?v=abc123abc123' },
})
const ANTERIOR = item('cct25', {
  title: 'Convenção coletiva 2025/2026', validFrom: '2025-05-01', validUntil: '2026-04-30', registrationNumber: 'MR000002/2025',
})
const MAIS_ANTIGA = item('cct24', { title: 'Convenção coletiva 2024/2025', validFrom: '2024-05-01', validUntil: '2025-04-30' })
const ESTATUTO = item('est', { title: 'Estatuto social', validFrom: '2019-03-15', description: 'Aprovado em assembleia.' })

const conv = (documents: PublicDocumentItem[]) => ({ category: 'CONVENCOES', label: 'Convenções trabalhistas', documents })
const est = (documents: PublicDocumentItem[]) => ({ category: 'ESTATUTO', label: 'Estatuto', documents })

beforeEach(() => {
  vi.clearAllMocks()
  estado = { data: { groups: [conv([ANTERIOR, VIGENTE, MAIS_ANTIGA]), est([ESTATUTO])] } }
})

describe('PublicDocumentsPage', () => {
  it('título, a frase e a linha de contexto com os números de verdade', () => {
    render(<PublicDocumentsPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Documentos' })).toBeInTheDocument()
    expect(useSeo).toHaveBeenCalledWith(expect.objectContaining({ title: 'Documentos' }))
    expect(screen.getByText((_, el) => el?.textContent === '3 convenções e 1 outro documento · a vigente vai até 30/04/2027'))
      .toBeInTheDocument()
  })

  it('uma seção por categoria, com âncora, e o "Ir para" com duas ou mais', () => {
    render(<PublicDocumentsPage />)
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Convenções trabalhistas', 'Estatuto'])
    expect(document.getElementById('convencoes')).toContainElement(screen.getByRole('heading', { name: 'Convenções trabalhistas' }))
    expect(document.getElementById('estatuto')).not.toBeNull()
    const nav = screen.getByRole('navigation', { name: 'Ir para' })
    expect(within(nav).getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Convenções trabalhistas', '#convencoes'], ['Estatuto', '#estatuto'],
    ])
  })

  it('a vigente em destaque, com a vigência, o registro e os dois links do PDF', () => {
    render(<PublicDocumentsPage />)
    const destaque = screen.getByRole('article', { name: 'Convenção coletiva 2026/2027' })
    expect(within(destaque).getByText('Vigente')).toBeInTheDocument()
    expect(within(destaque).getByText('Vigência de 01/05/2026 a 30/04/2027')).toBeInTheDocument()
    expect(within(destaque).getByText('Registro MR000001/2026 · protocolo 10/06/2026')).toBeInTheDocument()
    expect(within(destaque).getByText('Pisos salariais e reajuste.')).toBeInTheDocument()

    const baixar = within(destaque).getByRole('link', { name: 'Baixar PDF · 1,2 MB, Convenção coletiva 2026/2027' })
    expect(baixar).toHaveAttribute('href', '/api/public-documents/cct26/file?v=abc123abc123')
    expect(baixar).toHaveAttribute('download', 'convencao-coletiva-2026-2027.pdf')
    const abrir = within(destaque).getByRole('link', { name: 'Abrir, Convenção coletiva 2026/2027 (abre em nova aba)' })
    expect(abrir).toHaveAttribute('href', '/api/public-documents/cct26/file?v=abc123abc123')
    expect(abrir).toHaveAttribute('target', '_blank')
    expect(abrir).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('"Anteriores": as outras convenções, da mais nova para a mais antiga, com o período na frente', () => {
    render(<PublicDocumentsPage />)
    const anteriores = screen.getByRole('heading', { level: 3, name: 'Anteriores' }).parentElement as HTMLElement
    const itens = within(anteriores).getAllByRole('listitem')
    expect(itens.map(li => li.querySelector('.font-medium:not(.num)')?.textContent)).toEqual([
      'Convenção coletiva 2025/2026', 'Convenção coletiva 2024/2025',
    ])
    expect(within(itens[0]).getByText('2025/2026')).toBeInTheDocument()
    expect(within(itens[0]).getByText('Registro MR000002/2025')).toBeInTheDocument()
    expect(within(itens[0]).getByRole('link', { name: 'Baixar PDF · 265 KB, Convenção coletiva 2025/2026' }))
      .toHaveAttribute('href', '/api/public-documents/cct25/file?v=cct25hash')
  })

  it('sem vigente: a mais recente fica no destaque com "Vigência encerrada"', () => {
    estado = { data: { groups: [conv([MAIS_ANTIGA, ANTERIOR])] } }
    render(<PublicDocumentsPage />)
    const destaque = screen.getByRole('article', { name: 'Convenção coletiva 2025/2026' })
    expect(within(destaque).queryByText('Vigente')).not.toBeInTheDocument()
    expect(within(destaque).getByText('Vigência encerrada em 30/04/2026')).toBeInTheDocument()
    // Uma categoria só: sem o "Ir para"; contexto sem "a vigente vai até".
    expect(screen.queryByRole('navigation', { name: 'Ir para' })).not.toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '2 convenções')).toBeInTheDocument()
  })

  it('as outras categorias numa lista simples, com a data e a descrição', () => {
    render(<PublicDocumentsPage />)
    const secao = document.getElementById('estatuto') as HTMLElement
    expect(within(secao).getByRole('heading', { level: 3, name: 'Estatuto social' })).toBeInTheDocument()
    expect(within(secao).getByText('15/03/2019')).toBeInTheDocument()
    expect(within(secao).getByText('Aprovado em assembleia.')).toBeInTheDocument()
    expect(within(secao).getByRole('link', { name: 'Baixar PDF · 265 KB, Estatuto social' })).toHaveAttribute('download', 'est.pdf')
  })

  it('categoria sem documento publicado não aparece', () => {
    estado = { data: { groups: [est([ESTATUTO]), { category: 'DEMARCACAO', label: 'Demarcação de terras', documents: [] }] } }
    render(<PublicDocumentsPage />)
    expect(screen.queryByRole('heading', { name: 'Demarcação de terras' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Convenções trabalhistas' })).not.toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === '1 documento')).toBeInTheDocument()
  })

  it('nada publicado: o vazio', () => {
    estado = { data: { groups: [] } }
    render(<PublicDocumentsPage />)
    expect(screen.getByText('Nenhum documento publicado ainda.')).toBeInTheDocument()
  })

  it('erro ao carregar não é vazio: "Tentar de novo"', () => {
    estado = { isError: true }
    render(<PublicDocumentsPage />)
    expect(screen.getByText('Não foi possível carregar os documentos agora.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum documento publicado ainda.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }))
    expect(refetch).toHaveBeenCalled()
  })

  it('carregando: nem vazio nem erro', () => {
    estado = { isLoading: true }
    render(<PublicDocumentsPage />)
    expect(screen.queryByText('Nenhum documento publicado ainda.')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
  })
})
