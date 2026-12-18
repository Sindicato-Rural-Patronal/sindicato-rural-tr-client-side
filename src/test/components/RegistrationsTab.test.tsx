import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { Registration } from '@/hooks/useAdmin'
import { brasiliaToday } from '@/utils/course-status'
import { TooltipProvider } from '@/components/ui/tooltip'
import { CATALOGO_INSCRICOES_CRU } from '../lib/export-catalog.fixture'
import '@/i18n'

// Inscritos do curso: a API entrega da mais antiga para a mais nova (ordem de
// chegada) e a tela mostra nessa ordem, com a data e a hora de cada inscrição
// no relógio de Brasília.

const apiFetch = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// Os PDFs montados no navegador: nada de react-pdf no jsdom.
const downloadListaPresencaPdf = vi.fn()
vi.mock('@/lib/lista-presenca-pdf', () => ({
  downloadListaPresencaPdf: (...args: unknown[]) => downloadListaPresencaPdf(...args),
}))
const downloadFichaPdf = vi.fn()
vi.mock('@/lib/ficha-inscricao-pdf', () => ({ downloadFichaPdf: (...args: unknown[]) => downloadFichaPdf(...args) }))
const downloadTermoUsoImagemPdf = vi.fn()
vi.mock('@/lib/termo-uso-imagem-pdf', () => ({
  downloadTermoUsoImagemPdf: (...args: unknown[]) => downloadTermoUsoImagemPdf(...args),
}))
const downloadCrachasPdf = vi.fn()
vi.mock('@/lib/crachas-pdf', () => ({
  downloadCrachasPdf: (...args: unknown[]) => downloadCrachasPdf(...args),
}))
const downloadEtiquetasPdf = vi.fn()
vi.mock('@/lib/etiquetas-pdf', () => ({
  downloadEtiquetasPdf: (...args: unknown[]) => downloadEtiquetasPdf(...args),
}))
const downloadFichaVersoPdf = vi.fn()
vi.mock('@/lib/ficha-verso-pdf', () => ({
  downloadFichaVersoPdf: (...args: unknown[]) => downloadFichaVersoPdf(...args),
}))
// Os dados do Sindicato (Configurações) que vão no cabeçalho do termo de uso de imagem.
const ORG = {
  phone: '(44) 3000-0000', email: '', street: 'Rua das Palmeiras, 100', district: 'Centro',
  city: 'Terra Roxa', state: 'PR', zip: '85990-000', hours: [], mapQuery: '',
}
vi.mock('@/hooks/useSiteSettings', async importOriginal => ({
  ...(await importOriginal<typeof import('@/hooks/useSiteSettings')>()),
  useOrgInfo: () => ORG,
}))
// O montador de relatórios (menu Planilha) usa o tamanho da tela e o "?" da Ajuda.
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search, ...props }: { children: ReactNode; to: string; search?: { topico?: string } }) =>
    <a href={`${to}?topico=${search?.topico ?? ''}`} {...props}>{children}</a>,
}))
// jsdom não tem ResizeObserver, e a dica (Tooltip) dos botões de cada inscrição mede
// a setinha com ele ao abrir. O clique passa o mouse no botão antes, e a dica abre
// num setTimeout: se ela abrisse antes do clique chegar, o React derrubava a tela
// inteira ("ResizeObserver is not defined") e o clique se perdia (SR-108).
class ResizeObserverFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

const { RegistrationsTab } = await import('@/components/courses/RegistrationsTab')
const { ApiError } = await import('@/lib/api')
const { toast } = await import('sonner')

function inscricao(id: string, name: string, createdAt: string, over: Partial<Registration> = {}): Registration {
  return {
    id, courseId: 'c1', userDataId: `u-${id}`, confirmed: true, attended: null, createdAt,
    userData: {
      id: `u-${id}`, name, email: null, phone: '44999990000', cpf: '52998224725', avatar: null,
      birthDate: '1990-05-10', boardMember: false, boardPosition: null, memberStatus: null,
      membershipValidUntil: null, publicContact: null, companyMemberships: [],
    },
    ficha: null,
    ...over,
  }
}

// Da mais antiga para a mais nova, como o backend manda. De propósito NÃO está em
// ordem alfabética nem do fim para o começo, para pegar qualquer reordenação.
const ORDEM_DE_CHEGADA = [
  inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z'),
  inscricao('r2', 'Bruno Lima', '2026-10-30T02:35:00.000Z'),
  inscricao('r3', 'Ana Souza', '2026-10-30T17:35:00.000Z'),
]

function simular(
  regs: Registration[],
  curso: { startDate: string } = { startDate: '2026-12-01' },
  catalogo: unknown = {},
  permissions: string[] = ['READ_COURSE', 'UPDATE_COURSE', 'READ_USER'],
) {
  const pagina = { data: regs, total: regs.length, page: 1, limit: 20, totalPages: 1 }
  apiFetch.mockImplementation((path: string) => {
    const corpo = (() => {
      if (path === '/admin/me') return { permissions }
      if (path.startsWith('/admin/courses/c1/registrations')) return pagina
      if (path === '/admin/courses/c1') return { id: 'c1', title: 'Curso de Soja', status: 'PUBLIC', instructors: [], ...curso }
      if (path === '/admin/export/registrations/catalog') return catalogo
      return {}
    })()
    return Promise.resolve({ json: () => Promise.resolve(corpo) })
  })
}

function abrir(courseStatus = 'PUBLIC') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <RegistrationsTab courseId="c1" eventNumber={null} courseTitle="Curso de Soja" courseStatus={courseStatus} />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

const NOMES = /^(Zilda Alves|Bruno Lima|Ana Souza)$/

beforeEach(() => {
  vi.clearAllMocks()
})

describe('inscritos do curso: ordem de chegada', () => {
  it('mostra na ordem em que a API entrega: quem se inscreveu primeiro fica no topo', async () => {
    simular(ORDEM_DE_CHEGADA)
    abrir()
    await screen.findByText('Zilda Alves')
    expect(screen.getAllByText(NOMES).map(el => el.textContent)).toEqual(['Zilda Alves', 'Bruno Lima', 'Ana Souza'])
  })

  it('não reordena por nome nem inverte: a ordem recebida é a da tela', async () => {
    const invertida = [...ORDEM_DE_CHEGADA].reverse()
    simular(invertida)
    abrir()
    await screen.findByText('Ana Souza')
    // Se o front reordenasse, sairia sempre igual; aqui sai como veio.
    expect(screen.getAllByText(NOMES).map(el => el.textContent)).toEqual(['Ana Souza', 'Bruno Lima', 'Zilda Alves'])
  })

  it('pede a página sem parâmetro de ordenação (a ordem é do backend)', async () => {
    simular(ORDEM_DE_CHEGADA)
    abrir()
    await screen.findByText('Zilda Alves')
    const pedidosDaLista = apiFetch.mock.calls
      .map(c => c[0] as string)
      .filter(p => p.startsWith('/admin/courses/c1/registrations'))
    expect(pedidosDaLista.length).toBeGreaterThan(0)
    for (const p of pedidosDaLista) expect(p).not.toMatch(/sort|order/i)
  })
})

describe('inscritos do curso: data e hora da inscrição', () => {
  it('mostra dd/mm/aaaa hh:mm no horário de Brasília, na ordem da lista', async () => {
    simular(ORDEM_DE_CHEGADA)
    abrir()
    await screen.findByText('Zilda Alves')
    const horas = document.querySelectorAll('time')
    expect([...horas].map(t => t.textContent)).toEqual([
      '29/10/2026 11:05',
      // 02:35 em UTC ainda é 23:35 do dia anterior em Brasília.
      '29/10/2026 23:35',
      '30/10/2026 14:35',
    ])
    expect(horas[0].getAttribute('datetime')).toBe('2026-10-29T14:05:00.000Z')
  })

  it('a data fica junto da pessoa, com o rótulo "Inscrito em"', async () => {
    simular([ORDEM_DE_CHEGADA[2]])
    abrir()
    const linha = (await screen.findByText('Ana Souza')).closest('.rounded-lg') as HTMLElement
    expect(within(linha).getByText(/Inscrito em/)).toHaveTextContent('Inscrito em 30/10/2026 14:35')
  })

  it('aparece em qualquer largura: nenhum elemento acima da data está escondido no celular', async () => {
    simular([ORDEM_DE_CHEGADA[0]])
    abrir()
    await screen.findByText('Zilda Alves')
    const hora = document.querySelector('time') as HTMLElement
    for (let el: HTMLElement | null = hora; el && el !== document.body; el = el.parentElement) {
      expect(el.classList.contains('hidden')).toBe(false)
    }
  })

  it('inscrição sem data válida não mostra "Invalid Date"', async () => {
    simular([inscricao('r9', 'Carla Dias', 'sem-data')])
    abrir()
    await screen.findByText('Carla Dias')
    expect(document.body.textContent).not.toMatch(/Invalid Date|NaN/)
  })
})

describe('inscritos do curso: selo "Associado"', () => {
  // O mesmo MemberBadge do cadastro (lib/membership.ts): ATIVO e validade vazia ou de hoje em diante.
  function comSocio(id: string, name: string, memberStatus: 'ACTIVE' | 'INACTIVE' | null, membershipValidUntil: string | null) {
    const r = inscricao(id, name, '2026-10-29T14:05:00.000Z')
    return { ...r, userData: { ...r.userData, memberStatus, membershipValidUntil } }
  }

  it('associado em dia: selo "Associado" com a dica "Associado em dia", junto do nome', async () => {
    simular([comSocio('r1', 'Zilda Alves', 'ACTIVE', null), comSocio('r2', 'Bruno Lima', 'ACTIVE', '2099-12-31T00:00:00.000Z')])
    abrir()
    await screen.findByText('Zilda Alves')
    const selos = screen.getAllByText('Associado')
    expect(selos).toHaveLength(2)
    for (const selo of selos) expect(selo).toHaveAttribute('title', 'Associado em dia')
    const linha = screen.getByText('Zilda Alves').closest('.rounded-lg') as HTMLElement
    expect(within(linha).getByText('Associado')).toBeInTheDocument()
  })

  it('sem selo para quem não está em dia: inativo, validade vencida ou sem situação', async () => {
    simular([
      comSocio('r1', 'Zilda Alves', 'INACTIVE', null),
      comSocio('r2', 'Bruno Lima', 'ACTIVE', '2020-01-31T00:00:00.000Z'),
      comSocio('r3', 'Ana Souza', null, null),
    ])
    abrir()
    await screen.findByText('Ana Souza')
    expect(screen.queryByText('Associado')).not.toBeInTheDocument()
  })
})

describe('inscritos do curso: presença continua funcionando', () => {
  it('curso cujo dia de início chegou mostra a presença (é o que cai em Armazenados)', async () => {
    simular(ORDEM_DE_CHEGADA, { startDate: brasiliaToday() })
    abrir('PUBLIC')
    await screen.findByText('Zilda Alves')
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Presente/ }).length).toBe(3))
    expect(screen.getByText(/0 presentes · 0 faltas · 3 sem marcar/)).toBeInTheDocument()
  })

  it('marcar presença manda o PATCH da inscrição', async () => {
    simular(ORDEM_DE_CHEGADA, { startDate: brasiliaToday() })
    abrir('IN_PROGRESS')
    await screen.findByText('Zilda Alves')
    const botoes = await screen.findAllByRole('button', { name: /Presente/ })
    await userEvent.setup().click(botoes[0])
    await waitFor(() => {
      const chamada = apiFetch.mock.calls.find(c => c[0] === '/admin/registrations/r1/attendance')
      expect(chamada).toBeTruthy()
      expect(JSON.parse((chamada![1] as RequestInit).body as string)).toEqual({ attended: true })
    })
  })

  it('curso que ainda não começou não mostra presença', async () => {
    simular(ORDEM_DE_CHEGADA, { startDate: '2099-01-01' })
    abrir('PUBLIC')
    await screen.findByText('Zilda Alves')
    // Dá tempo de o detalhe do curso chegar antes de afirmar a ausência.
    await waitFor(() => expect(apiFetch.mock.calls.some(c => c[0] === '/admin/courses/c1')).toBe(true))
    expect(screen.queryByRole('button', { name: /Presente/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/Presença:/)).not.toBeInTheDocument()
  })
})

describe('inscritos do curso: Montar relatório', () => {
  it('o montador diz o nome do curso e conta as confirmadas da lista', async () => {
    simular([
      ORDEM_DE_CHEGADA[0],
      { ...ORDEM_DE_CHEGADA[1], confirmed: false },
      ORDEM_DE_CHEGADA[2],
    ], undefined, CATALOGO_INSCRICOES_CRU)
    abrir()
    await screen.findByText('Zilda Alves')
    const usuario = userEvent.setup()
    await usuario.click(screen.getByRole('button', { name: 'Planilha' }))
    await usuario.click(await screen.findByRole('menuitem', { name: 'Montar relatório…' }))
    expect(await screen.findByText('Filtros: Curso: Curso de Soja')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Todos (3)' })).toBeChecked()
    await usuario.click(screen.getByRole('checkbox', { name: 'Só confirmadas (2)' }))
    expect(screen.getByRole('button', { name: 'Baixar planilha (2)' })).toBeEnabled()
  })
})

/**
 * O item "Baixar ficha de inscrição" de uma inscrição. No redesign as ações da linha
 * são o `RowActions`: com telefone, WhatsApp e Ligar ficam à vista e a ficha vai para
 * o menu "Mais ações" da linha.
 */
async function itemDaFicha(usuario: ReturnType<typeof userEvent.setup>, nome = 'Zilda Alves') {
  const acoes = screen.getByRole('group', { name: `Ações da inscrição de ${nome}` })
  await usuario.click(within(acoes).getByRole('button', { name: 'Mais ações' }))
  return screen.findByRole('menuitem', { name: 'Baixar ficha de inscrição' })
}

describe('documentos do curso na auditoria antes de gerar (SR-106)', () => {
  /** A simulação de sempre, mais a ficha da pessoa e o registro do documento (`documento` = a resposta dele). */
  function comDocumentos(
    documento: () => Promise<unknown> = () => Promise.resolve({ status: 204 }),
    regs: Registration[] = ORDEM_DE_CHEGADA,
  ) {
    simular(regs)
    const base = apiFetch.getMockImplementation()!
    apiFetch.mockImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith('/admin/export/documents/')) return documento()
      const pessoa = path.match(/^\/admin\/users\/u-(r\d)$/)
      if (pessoa) {
        const nome = ORDEM_DE_CHEGADA.find(r => r.id === pessoa[1])!.userData.name
        return Promise.resolve({ json: () => Promise.resolve({ id: `u-${pessoa[1]}`, name: nome }) })
      }
      return base(path, init)
    })
  }

  function registros(kind: string) {
    return apiFetch.mock.calls
      .filter(c => c[0] === `/admin/export/documents/${kind}`)
      .map(c => JSON.parse((c[1] as RequestInit).body as string))
  }

  it('lista de presença: uma linha com o curso e as confirmadas, antes do PDF', async () => {
    const ordem: string[] = []
    comDocumentos(() => { ordem.push('auditoria'); return Promise.resolve({ status: 204 }) })
    downloadListaPresencaPdf.mockImplementation(() => { ordem.push('pdf'); return Promise.resolve() })
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: /Lista de presença/ }))
    await waitFor(() => expect(downloadListaPresencaPdf).toHaveBeenCalled())
    expect(ordem).toEqual(['auditoria', 'pdf'])
    expect(registros('lista-presenca')).toEqual([{ linhas: 3, alvo: 'Curso de Soja', ids: ['r1', 'r2', 'r3'] }])
  })

  it('se o registro falhar, a lista não sai e a mensagem aparece', async () => {
    comDocumentos(() => Promise.reject(new ApiError(429, 'Muitos documentos seguidos. Aguarde um minuto e tente de novo.')))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: /Lista de presença/ }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Muitos documentos seguidos. Aguarde um minuto e tente de novo.'))
    expect(downloadListaPresencaPdf).not.toHaveBeenCalled()
  })

  it('termo de uso de imagem (SR-174): uma linha com o curso e as confirmadas, antes do PDF', async () => {
    const ordem: string[] = []
    comDocumentos(() => { ordem.push('auditoria'); return Promise.resolve({ status: 204 }) }, [
      ORDEM_DE_CHEGADA[0],
      { ...ORDEM_DE_CHEGADA[1], confirmed: false },
      ORDEM_DE_CHEGADA[2],
    ])
    downloadTermoUsoImagemPdf.mockImplementation(() => { ordem.push('pdf'); return Promise.resolve() })
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Termo de uso de imagem' }))
    await waitFor(() => expect(downloadTermoUsoImagemPdf).toHaveBeenCalled())
    expect(ordem).toEqual(['auditoria', 'pdf'])
    // Só as confirmadas, como na lista de presença (a ordem alfabética é do PDF).
    expect(registros('termo-uso-imagem')).toEqual([{ linhas: 2, alvo: 'Curso de Soja', ids: ['r1', 'r3'] }])
    expect(registros('lista-presenca')).toEqual([])
    const [curso, participantes, org] = downloadTermoUsoImagemPdf.mock.calls[0]
    expect(curso).toMatchObject({ title: 'Curso de Soja', eventNumber: null, startDate: '2026-12-01' })
    expect(participantes).toEqual([
      { name: 'Zilda Alves', cpf: '52998224725' },
      { name: 'Ana Souza', cpf: '52998224725' },
    ])
    expect(org).toBe(ORG)
  })

  it('termo sem nenhuma inscrição confirmada: avisa e não registra nem gera', async () => {
    comDocumentos(undefined, ORDEM_DE_CHEGADA.map(r => ({ ...r, confirmed: false })))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Termo de uso de imagem' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nenhuma inscrição confirmada para o termo de uso de imagem.'))
    expect(registros('termo-uso-imagem')).toEqual([])
    expect(downloadTermoUsoImagemPdf).not.toHaveBeenCalled()
  })

  it('se o registro do termo falhar, o termo não sai e a mensagem aparece', async () => {
    comDocumentos(() => Promise.reject(new ApiError(403, 'Forbidden')))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Termo de uso de imagem' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Você não tem permissão para gerar este documento.'))
    expect(downloadTermoUsoImagemPdf).not.toHaveBeenCalled()
  })

  it('crachás (SR-189): uma linha com o curso e as confirmadas, antes do PDF', async () => {
    const ordem: string[] = []
    comDocumentos(() => { ordem.push('auditoria'); return Promise.resolve({ status: 204 }) }, [
      ORDEM_DE_CHEGADA[0],
      { ...ORDEM_DE_CHEGADA[1], confirmed: false },
      ORDEM_DE_CHEGADA[2],
    ])
    downloadCrachasPdf.mockImplementation(() => { ordem.push('pdf'); return Promise.resolve() })
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Crachás' }))
    await waitFor(() => expect(downloadCrachasPdf).toHaveBeenCalled())
    expect(ordem).toEqual(['auditoria', 'pdf'])
    // Só as confirmadas, como na lista de presença e no termo (a ordem alfabética é do PDF).
    expect(registros('crachas')).toEqual([{ linhas: 2, alvo: 'Curso de Soja', ids: ['r1', 'r3'] }])
    expect(registros('lista-presenca')).toEqual([])
    expect(registros('termo-uso-imagem')).toEqual([])
    const [curso, participantes] = downloadCrachasPdf.mock.calls[0]
    expect(curso).toEqual({ title: 'Curso de Soja' })
    // Só o nome e o apelido: nem CPF nem telefone chegam ao PDF. A API ainda não manda o
    // apelido na lista de inscrições, e ele vai null (o crachá usa o primeiro nome).
    expect(participantes).toEqual([
      { name: 'Zilda Alves', nickname: null },
      { name: 'Ana Souza', nickname: null },
    ])
  })

  it('crachás: quando a API mandar o apelido na inscrição, ele vai para o crachá', async () => {
    const comApelido = {
      ...ORDEM_DE_CHEGADA[0],
      userData: { ...ORDEM_DE_CHEGADA[0].userData, nickname: 'ZILDINHA' } as Registration['userData'],
    }
    comDocumentos(undefined, [comApelido])
    downloadCrachasPdf.mockResolvedValue(undefined)
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Crachás' }))
    await waitFor(() => expect(downloadCrachasPdf).toHaveBeenCalled())
    expect(downloadCrachasPdf.mock.calls[0][1]).toEqual([{ name: 'Zilda Alves', nickname: 'ZILDINHA' }])
  })

  it('crachás sem nenhuma inscrição confirmada: avisa e não registra nem gera', async () => {
    comDocumentos(undefined, ORDEM_DE_CHEGADA.map(r => ({ ...r, confirmed: false })))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Crachás' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nenhuma inscrição confirmada para os crachás.'))
    expect(registros('crachas')).toEqual([])
    expect(downloadCrachasPdf).not.toHaveBeenCalled()
  })

  it('crachás: com o 403 do registro, não sai PDF e a mensagem aparece', async () => {
    comDocumentos(() => Promise.reject(new ApiError(403, 'Forbidden')))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Crachás' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Você não tem permissão para gerar este documento.'))
    expect(downloadCrachasPdf).not.toHaveBeenCalled()
  })

  it('crachás: API sem o tipo ainda (antes da SR-190) responde 400, e não sai PDF', async () => {
    comDocumentos(() => Promise.reject(new ApiError(400, 'Valor não aceito em "kind".')))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Crachás' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Valor não aceito em "kind".'))
    expect(downloadCrachasPdf).not.toHaveBeenCalled()
  })

  it('etiquetas (SR-194): uma linha com o curso e as confirmadas, antes do PDF', async () => {
    const ordem: string[] = []
    comDocumentos(() => { ordem.push('auditoria'); return Promise.resolve({ status: 204 }) }, [
      ORDEM_DE_CHEGADA[0],
      { ...ORDEM_DE_CHEGADA[1], confirmed: false },
      ORDEM_DE_CHEGADA[2],
    ])
    downloadEtiquetasPdf.mockImplementation(() => { ordem.push('pdf'); return Promise.resolve() })
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Etiquetas' }))
    await waitFor(() => expect(downloadEtiquetasPdf).toHaveBeenCalled())
    expect(ordem).toEqual(['auditoria', 'pdf'])
    expect(registros('etiquetas')).toEqual([{ linhas: 2, alvo: 'Curso de Soja', ids: ['r1', 'r3'] }])
    expect(registros('crachas')).toEqual([])
    const [curso, participantes] = downloadEtiquetasPdf.mock.calls[0]
    expect(curso).toEqual({ title: 'Curso de Soja' })
    // Só o nome e o apelido: nem CPF nem telefone chegam ao PDF.
    expect(participantes).toEqual([
      { name: 'Zilda Alves', nickname: null },
      { name: 'Ana Souza', nickname: null },
    ])
  })

  it('etiquetas: quando a API mandar o apelido na inscrição, ele vai para a etiqueta', async () => {
    const comApelido = {
      ...ORDEM_DE_CHEGADA[0],
      userData: { ...ORDEM_DE_CHEGADA[0].userData, nickname: 'ZILDINHA' } as Registration['userData'],
    }
    comDocumentos(undefined, [comApelido])
    downloadEtiquetasPdf.mockResolvedValue(undefined)
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Etiquetas' }))
    await waitFor(() => expect(downloadEtiquetasPdf).toHaveBeenCalled())
    expect(downloadEtiquetasPdf.mock.calls[0][1]).toEqual([{ name: 'Zilda Alves', nickname: 'ZILDINHA' }])
  })

  it('etiquetas sem nenhuma inscrição confirmada: avisa e não registra nem gera', async () => {
    comDocumentos(undefined, ORDEM_DE_CHEGADA.map(r => ({ ...r, confirmed: false })))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Etiquetas' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Nenhuma inscrição confirmada para as etiquetas.'))
    expect(registros('etiquetas')).toEqual([])
    expect(downloadEtiquetasPdf).not.toHaveBeenCalled()
  })

  it('etiquetas: com o 403 do registro, não sai PDF e a mensagem aparece', async () => {
    comDocumentos(() => Promise.reject(new ApiError(403, 'Forbidden')))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Etiquetas' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Você não tem permissão para gerar este documento.'))
    expect(downloadEtiquetasPdf).not.toHaveBeenCalled()
  })

  it('verso da ficha (SR-195): o curso com o período e a programação, sem passar pela auditoria', async () => {
    const programacao = [{
      id: 's1', startTime: '2026-12-01T08:00:00.000Z', endTime: '2026-12-01T12:00:00.000Z',
      place: { kind: 'ROOM', id: 'r1', name: 'AUDITORIO', description: null },
    }]
    const curso = { startDate: '2026-12-01', endDate: '2026-12-03', schedule: programacao }
    simular(ORDEM_DE_CHEGADA, curso)
    downloadFichaVersoPdf.mockResolvedValue(undefined)
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Verso da ficha' }))
    await waitFor(() => expect(downloadFichaVersoPdf).toHaveBeenCalled())
    expect(downloadFichaVersoPdf.mock.calls[0][0]).toEqual({
      title: 'Curso de Soja', eventNumber: null, startDate: '2026-12-01', endDate: '2026-12-03', schedule: programacao,
    })
    // Folha sem dado de pessoa: nenhuma linha na auditoria.
    expect(apiFetch.mock.calls.filter(c => String(c[0]).startsWith('/admin/export/documents/'))).toEqual([])
  })

  it('verso da ficha: se o curso não carregar, a mensagem da API aparece e nada é gerado', async () => {
    simular(ORDEM_DE_CHEGADA)
    const base = apiFetch.getMockImplementation()!
    apiFetch.mockImplementation((path: string, init?: RequestInit) =>
      path === '/admin/courses/c1' ? Promise.reject(new ApiError(404, 'Course not found')) : base(path, init))
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Verso da ficha' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Curso não encontrado.'))
    expect(downloadFichaVersoPdf).not.toHaveBeenCalled()
  })

  it('"Exportar todas": uma chamada só, com todas as inscrições', async () => {
    comDocumentos()
    downloadFichaPdf.mockResolvedValue(undefined)
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.click(screen.getByRole('button', { name: 'Exportar todas' }))
    await waitFor(() => expect(downloadFichaPdf).toHaveBeenCalled())
    expect(registros('ficha-inscricao')).toEqual([
      { linhas: 3, alvo: 'Curso de Soja', ids: ['r1', 'r2', 'r3'], escopo: 'todos' },
    ])
  })

  it('uma ficha: o curso e a pessoa no alvo, a inscrição nos ids', async () => {
    comDocumentos()
    downloadFichaPdf.mockResolvedValue(undefined)
    abrir()
    await screen.findByText('Zilda Alves')
    const usuario = userEvent.setup()
    await usuario.click(await itemDaFicha(usuario))
    await waitFor(() => expect(downloadFichaPdf).toHaveBeenCalled())
    expect(registros('ficha-inscricao')).toEqual([{ linhas: 1, alvo: 'Curso de Soja · Zilda Alves', ids: ['r1'] }])
  })

  it('ficha sem permissão: não gera e diz por quê', async () => {
    comDocumentos(() => Promise.reject(new ApiError(403, 'Forbidden')))
    abrir()
    await screen.findByText('Zilda Alves')
    const usuario = userEvent.setup()
    await usuario.click(await itemDaFicha(usuario))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Você não tem permissão para gerar este documento.'))
    expect(downloadFichaPdf).not.toHaveBeenCalled()
  })
})

describe('ficha de inscrição sem "Visualizar usuários" (SR-111)', () => {
  it('as fichas ficam desligadas, com o motivo na dica, e nada é pedido à API', async () => {
    simular(ORDEM_DE_CHEGADA, undefined, {}, ['READ_COURSE', 'UPDATE_COURSE'])
    abrir()
    await screen.findByText('Zilda Alves')
    // As permissões podem chegar depois da lista: até lá, os botões ficam ligados.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar todas' })).toBeDisabled())
    const usuario = userEvent.setup()
    // A ficha de cada inscrição fica no menu "Mais ações", desligada e com o motivo escrito
    // embaixo do nome (o item desligado não recebe o mouse, então uma dica não apareceria).
    for (const { userData: { name } } of ORDEM_DE_CHEGADA) {
      const item = await itemDaFicha(usuario, name)
      expect(item).toHaveAttribute('aria-disabled', 'true')
      expect(item).toHaveTextContent('Baixar ficha de inscriçãoPede a permissão Visualizar usuários')
      expect(item).toHaveAccessibleDescription('Pede a permissão Visualizar usuários')
      // Clicar no item desligado não faz nada.
      await usuario.click(item)
      await usuario.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Baixar ficha de inscrição' })).not.toBeInTheDocument())
    }

    // No "Exportar todas", o motivo aparece na dica, pelo teclado (o botão desligado não recebe o mouse).
    act(() => { (screen.getByRole('button', { name: 'Exportar todas' }).parentElement as HTMLElement).focus() })
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Pede a permissão Visualizar usuários')

    expect(apiFetch.mock.calls.some(c => String(c[0]).startsWith('/admin/users/'))).toBe(false)
    expect(downloadFichaPdf).not.toHaveBeenCalled()
  })

  it('com a permissão tirada depois de abrir a tela, o 403 da pessoa diz que falta permissão', async () => {
    simular(ORDEM_DE_CHEGADA)
    const base = apiFetch.getMockImplementation()!
    apiFetch.mockImplementation((path: string, init?: RequestInit) =>
      path.startsWith('/admin/users/') ? Promise.reject(new ApiError(403, 'Forbidden')) : base(path, init))
    abrir()
    await screen.findByText('Zilda Alves')
    const usuario = userEvent.setup()
    await usuario.click(await itemDaFicha(usuario))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Você não tem permissão para gerar este documento.'))
    expect(downloadFichaPdf).not.toHaveBeenCalled()
  })
})

describe('filtro Todas / Confirmadas / A confirmar (SR-158)', () => {
  function resposta(corpo: unknown) {
    return Promise.resolve({ status: 200, json: () => Promise.resolve(corpo) })
  }

  /**
   * A API da SR-157: `confirmed=true|false` filtra `data`, `total` e `totalPages`; sem ele
   * vêm todas. Confirmar (PATCH …/confirm) muda a inscrição no "banco", como na API.
   * `ignoraFiltro` é a API da produção de hoje, que não conhece o parâmetro e devolve todas;
   * `semListaCompleta` deixa a lista completa (limit=500) carregando para sempre.
   */
  function simularApi(
    regs: Registration[],
    { ignoraFiltro = false, semListaCompleta = false, startDate = '2099-01-01' } = {},
  ) {
    const banco = regs.map(r => ({ ...r }))
    apiFetch.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/admin/me') return resposta({ permissions: ['READ_COURSE', 'UPDATE_COURSE', 'READ_USER'] })
      const confirmar = path.match(/^\/admin\/registrations\/([^/]+)\/confirm$/)
      if (confirmar) {
        const reg = banco.find(r => r.id === confirmar[1])!
        reg.confirmed = JSON.parse(init!.body as string).confirmed
        return resposta({})
      }
      if (path.startsWith('/admin/courses/c1/registrations?')) {
        const q = new URLSearchParams(path.split('?')[1])
        const page = Number(q.get('page'))
        const limit = Number(q.get('limit'))
        if (semListaCompleta && limit === 500) return new Promise(() => {})
        const confirmed = q.get('confirmed')
        const filtradas = ignoraFiltro || confirmed === null ? banco : banco.filter(r => r.confirmed === (confirmed === 'true'))
        return resposta({
          data: filtradas.slice((page - 1) * limit, page * limit),
          total: filtradas.length, page, limit, totalPages: Math.ceil(filtradas.length / limit),
        })
      }
      if (path === '/admin/courses/c1') return resposta({ id: 'c1', title: 'Curso de Soja', status: 'PUBLIC', instructors: [], startDate })
      if (path.startsWith('/admin/export/documents/')) return Promise.resolve({ status: 204 })
      const pessoa = path.match(/^\/admin\/users\/u-(.+)$/)
      if (pessoa) return resposta({ id: `u-${pessoa[1]}`, name: banco.find(r => r.id === pessoa[1])!.userData.name })
      return resposta({})
    })
    return banco
  }

  /** As páginas da lista pedidas (limit=20), na ordem, sem a lista completa (limit=500). */
  function pedidosDaLista() {
    return apiFetch.mock.calls
      .map(c => c[0] as string)
      .filter(p => p.startsWith('/admin/courses/c1/registrations?') && p.includes('limit=20'))
  }

  function nomesNaLista() {
    return [...document.querySelectorAll('p.font-medium')].map(el => el.textContent)
  }

  const MISTA = [
    inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { userData: { ...ORDEM_DE_CHEGADA[0].userData, phone: '44999990001' } }),
    inscricao('r2', 'Bruno Lima', '2026-10-30T02:35:00.000Z', { confirmed: false, userData: { ...ORDEM_DE_CHEGADA[1].userData, phone: '44999990002' } }),
    inscricao('r3', 'Ana Souza', '2026-10-30T17:35:00.000Z', { userData: { ...ORDEM_DE_CHEGADA[2].userData, phone: '44999990003' } }),
  ]

  function muitas(n: number, confirmada: (i: number) => boolean) {
    return Array.from({ length: n }, (_, k) => {
      const i = k + 1
      return inscricao(`r${i}`, `Pessoa ${String(i).padStart(2, '0')}`, '2026-10-29T14:05:00.000Z', { confirmed: confirmada(i) })
    })
  }

  it('mostra as três opções com as contagens da lista completa, e "Todas" ligada', async () => {
    simularApi(MISTA)
    abrir()
    const filtro = await screen.findByRole('group', { name: 'Mostrar inscrições' })
    const todas = await within(filtro).findByRole('button', { name: 'Todas (3)' })
    expect(todas).toHaveAttribute('aria-pressed', 'true')
    expect(within(filtro).getByRole('button', { name: 'Confirmadas (2)' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(filtro).getByRole('button', { name: 'A confirmar (1)' })).toHaveAttribute('aria-pressed', 'false')
    // As contagens saem da lista completa: nenhum pedido com `confirmed` até a pessoa escolher.
    expect(pedidosDaLista()).toEqual(['/admin/courses/c1/registrations?page=1&limit=20'])
  })

  it('enquanto a lista completa carrega, as opções aparecem só com o rótulo', async () => {
    simularApi(MISTA, { semListaCompleta: true })
    abrir()
    await screen.findByText('Zilda Alves')
    const filtro = screen.getByRole('group', { name: 'Mostrar inscrições' })
    expect(within(filtro).getAllByRole('button').map(b => b.textContent)).toEqual(['Todas', 'Confirmadas', 'A confirmar'])
  })

  it('trocar a opção pede a página 1 com o `confirmed` certo; "Todas" não manda o parâmetro', { timeout: 15_000 }, async () => {
    simularApi(muitas(25, i => i <= 22))
    abrir()
    const usuario = userEvent.setup()
    await screen.findByText('Pessoa 01')
    // Vai para a página 2 de "Todas".
    await usuario.click(screen.getByRole('button', { name: 'Próxima página' }))
    await screen.findByText('Pessoa 21')
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=2&limit=20')

    await usuario.click(await screen.findByRole('button', { name: 'Confirmadas (22)' }))
    await screen.findByText('Pessoa 01')
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=1&limit=20&confirmed=true')
    expect(screen.getByRole('button', { name: 'Confirmadas (22)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '1' })).toHaveAttribute('aria-current', 'page')

    await usuario.click(screen.getByRole('button', { name: 'A confirmar (3)' }))
    await waitFor(() => expect(nomesNaLista()).toEqual(['Pessoa 23', 'Pessoa 24', 'Pessoa 25']))
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=1&limit=20&confirmed=false')
    // Três inscrições cabem numa página: sem paginação.
    expect(screen.queryByRole('navigation', { name: 'Páginas' })).not.toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Todas (25)' }))
    await screen.findByText('Pessoa 01')
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=1&limit=20')
    // Nenhum valor diferente de true/false vai para a API.
    for (const p of pedidosDaLista()) expect(p).not.toMatch(/confirmed=(?!true$|false$)/)
  })

  it.each([
    ['A confirmar (0)', 'Nenhuma inscrição a confirmar.', MISTA.map(r => ({ ...r, confirmed: true }))],
    ['Confirmadas (0)', 'Nenhuma inscrição confirmada.', MISTA.map(r => ({ ...r, confirmed: false }))],
  ])('filtro sem nenhuma inscrição (%s): "%s"', async (opcao, mensagem, regs) => {
    simularApi(regs)
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.setup().click(await screen.findByRole('button', { name: opcao }))
    expect(await screen.findByText(mensagem)).toBeInTheDocument()
    expect(screen.queryByText('Zilda Alves')).not.toBeInTheDocument()
    // O filtro continua na tela para voltar a "Todas".
    expect(screen.getByRole('button', { name: 'Todas (3)' })).toBeInTheDocument()
  })

  it('curso sem inscrição nenhuma não mostra o filtro', async () => {
    simularApi([])
    abrir()
    expect(await screen.findByText('Nenhuma inscrição encontrada.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Mostrar inscrições' })).not.toBeInTheDocument()
  })

  it('confirmar com "A confirmar" ligado tira a inscrição da lista; a página que fica vazia volta uma', { timeout: 15_000 }, async () => {
    simularApi(muitas(22, i => i === 22))
    abrir()
    const usuario = userEvent.setup()
    await screen.findByText('Pessoa 01')
    await usuario.click(await screen.findByRole('button', { name: 'A confirmar (21)' }))
    await usuario.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(nomesNaLista()).toEqual(['Pessoa 21']))

    await usuario.click(screen.getByRole('button', { name: 'Confirmar inscrição' }))
    // A página 2 ficou vazia (20 a confirmar = uma página): volta para a 1, com as 20.
    await waitFor(() => expect(nomesNaLista()).toHaveLength(20))
    expect(nomesNaLista()).not.toContain('Pessoa 21')
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=1&limit=20&confirmed=false')
    expect(await screen.findByRole('button', { name: 'A confirmar (20)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Nenhuma inscrição a confirmar.')).not.toBeInTheDocument()
  })

  it('a API sem o filtro (produção de hoje) devolve todas, e a lista mostra só as pedidas', async () => {
    simularApi(MISTA, { ignoraFiltro: true })
    abrir()
    await screen.findByText('Zilda Alves')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'A confirmar (1)' }))
    await waitFor(() => expect(nomesNaLista()).toEqual(['Bruno Lima']))
    expect(pedidosDaLista().at(-1)).toBe('/admin/courses/c1/registrations?page=1&limit=20&confirmed=false')
  })

  it('com o filtro ligado, as ações em massa continuam valendo para todas as inscrições', async () => {
    simularApi(MISTA, { startDate: brasiliaToday() })
    downloadFichaPdf.mockResolvedValue(undefined)
    downloadListaPresencaPdf.mockResolvedValue(undefined)
    abrir()
    const usuario = userEvent.setup()
    await screen.findByText('Zilda Alves')
    await usuario.click(await screen.findByRole('button', { name: 'A confirmar (1)' }))
    await waitFor(() => expect(nomesNaLista()).toEqual(['Bruno Lima']))

    // O topo, "Confirmar todas" e "Todos presentes" contam o curso inteiro.
    expect(screen.getByText('3 inscrições')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirmar todas \(1\)/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Todos presentes \(2\)/ })).toBeInTheDocument()
    expect(screen.getByText(/0 presentes · 0 faltas · 2 sem marcar/)).toBeInTheDocument()

    // Copiar telefones: os três, não só o da lista.
    await usuario.click(screen.getByRole('button', { name: 'Copiar telefones' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('3 telefones copiados.'))
    expect((await navigator.clipboard.readText()).split('\n')).toHaveLength(3)

    // "Exportar todas": as fichas das três inscrições.
    await usuario.click(screen.getByRole('button', { name: 'Exportar todas' }))
    await waitFor(() => expect(downloadFichaPdf).toHaveBeenCalled())
    expect(downloadFichaPdf.mock.calls[0][0]).toHaveLength(3)

    // Lista de presença: as confirmadas do curso (que nem aparecem com este filtro).
    await usuario.click(screen.getByRole('button', { name: /Lista de presença/ }))
    await waitFor(() => expect(downloadListaPresencaPdf).toHaveBeenCalled())
    expect((downloadListaPresencaPdf.mock.calls[0][1] as { name: string }[]).map(p => p.name)).toEqual(['Zilda Alves', 'Ana Souza'])

    // Só a página da lista leva o `confirmed`; as buscas de todas (limit=500) não.
    const comFiltro = apiFetch.mock.calls.map(c => c[0] as string).filter(p => p.includes('confirmed='))
    expect(comFiltro.length).toBeGreaterThan(0)
    for (const p of comFiltro) expect(p).toContain('limit=20')
  })
})

describe('observação da inscrição (SR-198)', () => {
  /**
   * A simulação de sempre, mais o PATCH /admin/registrations/:id da observação. `resposta`
   * recebe o corpo enviado e devolve o que a API responde (por padrão, o texto gravado).
   */
  function comObservacao(
    regs: Registration[],
    resposta: (corpo: { notes: string | null }, id: string) => Promise<unknown> =
      (corpo, id) => Promise.resolve({ json: () => Promise.resolve({ id, notes: corpo.notes }) }),
    permissions?: string[],
  ) {
    simular(regs, undefined, undefined, permissions)
    const base = apiFetch.getMockImplementation()!
    apiFetch.mockImplementation((path: string, init?: { method?: string; body?: string }) => {
      const m = /^\/admin\/registrations\/([^/]+)$/.exec(path)
      if (m && init?.method === 'PATCH') return resposta(JSON.parse(init.body ?? '{}'), m[1])
      return base(path, init)
    })
  }
  const patchesDaObservacao = () => apiFetch.mock.calls.filter(
    ([path, init]) => /^\/admin\/registrations\/[^/]+$/.test(path as string) && (init as { method?: string } | undefined)?.method === 'PATCH',
  )
  const acoesDe = (nome: string) => screen.getByRole('group', { name: `Ações da inscrição de ${nome}` })

  it('mostra a observação na linha, como foi digitada, e o botão vira "Editar observação"', async () => {
    comObservacao([
      inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { notes: 'Chega às 9h.\nPrecisa de rampa.' }),
      inscricao('r2', 'Bruno Lima', '2026-10-30T02:35:00.000Z'),
    ])
    abrir()
    const nota = await screen.findByText(/Chega às 9h\./)
    expect(nota).toHaveTextContent('Observação: Chega às 9h. Precisa de rampa.')
    expect(nota.textContent).toContain('Chega às 9h.\nPrecisa de rampa.')
    expect(within(acoesDe('Zilda Alves')).getByRole('button', { name: 'Editar observação' })).toBeInTheDocument()
    expect(within(acoesDe('Bruno Lima')).getByRole('button', { name: 'Adicionar observação' })).toBeInTheDocument()
  })

  it('adiciona: o campo abre com o foco, manda o texto sem os espaços das pontas e fecha', async () => {
    const usuario = userEvent.setup()
    comObservacao(ORDEM_DE_CHEGADA)
    abrir()
    await screen.findByText('Bruno Lima')
    await usuario.click(within(acoesDe('Bruno Lima')).getByRole('button', { name: 'Adicionar observação' }))
    const campo = screen.getByRole('textbox', { name: 'Observação' })
    expect(campo).toHaveFocus()
    expect(campo).toHaveAttribute('maxLength', '500')
    expect(screen.getByText('Só a equipe vê: não sai no site nem nos documentos.')).toBeInTheDocument()
    await usuario.type(campo, '  Precisa de rampa  ')
    expect(screen.getByText('20/500')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Salvar observação' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Observação salva.'))
    expect(patchesDaObservacao()).toEqual([
      ['/admin/registrations/r2', { method: 'PATCH', body: JSON.stringify({ notes: 'Precisa de rampa' }) }],
    ])
    expect(screen.queryByRole('textbox', { name: 'Observação' })).not.toBeInTheDocument()
  })

  it('no celular, 44 px de toque nos botões do campo e na faixa dos documentos (SR-202)', async () => {
    const usuario = userEvent.setup()
    comObservacao(ORDEM_DE_CHEGADA)
    abrir()
    await screen.findByText('Bruno Lima')
    await usuario.click(within(acoesDe('Bruno Lima')).getByRole('button', { name: 'Adicionar observação' }))
    for (const nome of ['Salvar observação', 'Cancelar']) {
      expect(screen.getByRole('button', { name: nome })).toHaveClass('h-11', 'md:h-9', 'lg:h-8')
    }
    const faixa = screen.getByRole('button', { name: 'Crachás' }).parentElement as HTMLElement
    expect(faixa).toHaveClass('max-md:[&_button]:h-11')
    for (const nome of ['Verso da ficha', 'Lista de presença', 'Termo de uso de imagem', 'Etiquetas']) {
      expect(faixa).toContainElement(screen.getByRole('button', { name: nome }))
    }
  })

  it('apagar o texto e salvar manda null ("Observação apagada.")', async () => {
    const usuario = userEvent.setup()
    comObservacao([inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { notes: 'Chega às 9h.' })])
    abrir()
    await screen.findByText(/Chega às 9h\./)
    await usuario.click(within(acoesDe('Zilda Alves')).getByRole('button', { name: 'Editar observação' }))
    const campo = screen.getByRole('textbox', { name: 'Observação' })
    expect(campo).toHaveValue('Chega às 9h.')
    await usuario.clear(campo)
    await usuario.type(campo, '   ')
    await usuario.click(screen.getByRole('button', { name: 'Salvar observação' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Observação apagada.'))
    expect(patchesDaObservacao()).toEqual([
      ['/admin/registrations/r1', { method: 'PATCH', body: JSON.stringify({ notes: null }) }],
    ])
  })

  it('sem mudança (só espaços a mais), Salvar só fecha o campo, sem chamar a API', async () => {
    const usuario = userEvent.setup()
    comObservacao([inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { notes: 'Chega às 9h.' })])
    abrir()
    await screen.findByText(/Chega às 9h\./)
    await usuario.click(within(acoesDe('Zilda Alves')).getByRole('button', { name: 'Editar observação' }))
    await usuario.type(screen.getByRole('textbox', { name: 'Observação' }), ' ')
    await usuario.click(screen.getByRole('button', { name: 'Salvar observação' }))
    expect(screen.queryByRole('textbox', { name: 'Observação' })).not.toBeInTheDocument()
    expect(patchesDaObservacao()).toEqual([])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('Esc cancela o campo sem salvar, e a observação continua a de antes', async () => {
    const usuario = userEvent.setup()
    comObservacao([inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { notes: 'Chega às 9h.' })])
    abrir()
    await screen.findByText(/Chega às 9h\./)
    await usuario.click(within(acoesDe('Zilda Alves')).getByRole('button', { name: 'Editar observação' }))
    await usuario.type(screen.getByRole('textbox', { name: 'Observação' }), 'x')
    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Observação' })).not.toBeInTheDocument()
    expect(screen.getByText(/Chega às 9h\./)).toBeInTheDocument()
    expect(patchesDaObservacao()).toEqual([])
  })

  it('erro da API aparece no campo, como veio, e o campo fica aberto com o texto', async () => {
    const usuario = userEvent.setup()
    comObservacao(ORDEM_DE_CHEGADA, () => Promise.reject(new ApiError(400, 'A observação pode ter até 500 letras.')))
    abrir()
    await screen.findByText('Ana Souza')
    await usuario.click(within(acoesDe('Ana Souza')).getByRole('button', { name: 'Adicionar observação' }))
    await usuario.type(screen.getByRole('textbox', { name: 'Observação' }), 'Vem de carona')
    await usuario.click(screen.getByRole('button', { name: 'Salvar observação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('A observação pode ter até 500 letras.')
    expect(screen.getByRole('textbox', { name: 'Observação' })).toHaveValue('Vem de carona')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('inscrição que sumiu (404): "Inscrição não encontrada."', async () => {
    const usuario = userEvent.setup()
    comObservacao(ORDEM_DE_CHEGADA, () => Promise.reject(new ApiError(404, 'Registration not found')))
    abrir()
    await screen.findByText('Ana Souza')
    await usuario.click(within(acoesDe('Ana Souza')).getByRole('button', { name: 'Adicionar observação' }))
    await usuario.type(screen.getByRole('textbox', { name: 'Observação' }), 'x')
    await usuario.click(screen.getByRole('button', { name: 'Salvar observação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Inscrição não encontrada.')
  })

  it('sem "Alterar cursos" a observação aparece, mas não há botão para mudar', async () => {
    comObservacao(
      [inscricao('r1', 'Zilda Alves', '2026-10-29T14:05:00.000Z', { notes: 'Chega às 9h.' })],
      undefined,
      ['READ_COURSE', 'READ_USER'],
    )
    abrir()
    await screen.findByText(/Chega às 9h\./)
    await waitFor(() => expect(within(acoesDe('Zilda Alves')).queryByRole('button', { name: 'Editar observação' })).not.toBeInTheDocument())
    expect(within(acoesDe('Zilda Alves')).getByRole('button', { name: 'Mais ações' })).toBeInTheDocument()
  })
})
