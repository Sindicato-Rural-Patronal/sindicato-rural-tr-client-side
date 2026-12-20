import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { RoomBooking, RoomScheduleItem } from '@/hooks/useRoomBookings'

// Quadro da semana (SR-207): a agenda das salas em salas × dias, para a equipe.
// Funções puras e a busca da semana (com as mesmas chaves dos hooks da agenda).

const apiFetch = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}))

const { agendaEntries } = await import('@/lib/agenda')
const {
  LINHA_FORA_DO_SINDICATO, LINHA_SEM_SALA, TITULO_DO_QUADRO_MAX, buscasDoQuadro, horaNoDia, periodoDoQuadro,
  quadroDaSemana, quadroFileName, semanaDoQuadro, tituloDoQuadro,
} = await import('@/lib/agenda-quadro')
const { useRoomBookings, useRoomSchedule } = await import('@/hooks/useRoomBookings')
const { useRooms } = await import('@/hooks/useRooms')

const SALAS = [
  { id: 'r1', name: 'AUDITORIO' },
  { id: 'r2', name: 'SALA 1' },
  { id: 'r3', name: 'SALA 2' },
]

/** Horário de curso (um item por horário, como manda a API nova). */
function curso(sessionId: string, dia: string, inicio: string, fim: string, sala: { id: string; name: string } | string): RoomScheduleItem {
  const externo = typeof sala === 'string'
  return {
    kind: 'COURSE', id: 'c1', sessionId, title: 'Operação de tratores',
    roomId: externo ? null : sala.id, roomName: externo ? null : sala.name, placeName: externo ? sala : null,
    startTime: `${dia}T${inicio}:00.000Z`, endTime: `${dia}T${fim}:00.000Z`,
    status: 'PUBLIC', seriesId: null, publicOnSite: false,
  }
}

function reserva(id: string, title: string, inicio: string, fim: string, roomId = 'r2', roomName = 'SALA 1'): RoomBooking {
  return {
    id, type: 'MEETING', title, description: null, publicOnSite: false, publicDescription: null, roomId, roomName,
    startTime: `${inicio}:00.000Z`, endTime: `${fim}:00.000Z`,
    responsible: { id: 'p1', name: 'MARIA DA SILVA' }, responsibleName: null, seriesId: null,
  }
}

const linha = (q: ReturnType<typeof quadroDaSemana>, nome: string) => q.linhas.find(l => l.nome === nome)!

describe('semanaDoQuadro', () => {
  it('é sempre de segunda a domingo da semana do dia em foco', () => {
    expect(semanaDoQuadro('2026-12-23')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(semanaDoQuadro('2026-12-21')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(semanaDoQuadro('2026-12-27')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
  })
})

describe('quadroDaSemana', () => {
  it('tem uma coluna por dia, de segunda a domingo, com o dia da semana curto e a data', () => {
    const q = quadroDaSemana([], SALAS, '2026-12-23')
    expect(q.from).toBe('2026-12-21')
    expect(q.to).toBe('2026-12-27')
    expect(q.dias.map(d => `${d.semana} ${d.data}`)).toEqual([
      'Seg 21/12', 'Ter 22/12', 'Qua 23/12', 'Qui 24/12', 'Sex 25/12', 'Sáb 26/12', 'Dom 27/12',
    ])
  })

  it('traz todas as salas, na ordem da lista, inclusive as vazias', () => {
    const q = quadroDaSemana([], SALAS, '2026-12-23')
    expect(q.linhas.map(l => l.nome)).toEqual(['AUDITORIO', 'SALA 1', 'SALA 2'])
    expect(q.linhas.every(l => l.tipo === 'sala' && l.dias.length === 7 && l.dias.every(d => d.length === 0))).toBe(true)
    expect(q.horarios).toBe(0)
  })

  it('põe os horários de cada célula em ordem, mesmo vindo fora de ordem', () => {
    const entries = agendaEntries([], [
      reserva('b2', 'Atendimento do INSS', '2026-12-22T14:00', '2026-12-22T16:00'),
      reserva('b1', 'Reunião da diretoria', '2026-12-22T09:00', '2026-12-22T10:30'),
    ])
    const q = quadroDaSemana(entries, SALAS, '2026-12-21')
    // Duas reservas na mesma sala no mesmo dia: as duas na mesma célula.
    expect(linha(q, 'SALA 1').dias[1]).toEqual([
      { key: 'booking-b1', hora: '09:00–10:30', titulo: 'Reunião da diretoria', lugar: null },
      { key: 'booking-b2', hora: '14:00–16:00', titulo: 'Atendimento do INSS', lugar: null },
    ])
    expect(linha(q, 'SALA 1').dias.filter(d => d.length > 0)).toHaveLength(1)
    expect(q.horarios).toBe(2)
  })

  it('o curso com horários em vários dias aparece em cada dia, na sala de cada um', () => {
    const entries = agendaEntries([
      curso('s1', '2026-12-21', '08:00', '12:00', SALAS[0]),
      curso('s2', '2026-12-21', '13:00', '17:00', SALAS[0]),
      curso('s3', '2026-12-22', '08:00', '12:00', SALAS[0]),
      curso('s4', '2026-12-23', '08:00', '17:00', SALAS[2]),
    ], [])
    const q = quadroDaSemana(entries, SALAS, '2026-12-21')
    const auditorio = linha(q, 'AUDITORIO')
    expect(auditorio.dias[0].map(h => h.hora)).toEqual(['08:00–12:00', '13:00–17:00'])
    expect(auditorio.dias[1].map(h => h.hora)).toEqual(['08:00–12:00'])
    expect(auditorio.dias[2]).toEqual([])
    expect(linha(q, 'SALA 2').dias[2]).toEqual([
      { key: 'course-s4', hora: '08:00–17:00', titulo: 'Operação de tratores', lugar: null },
    ])
    expect(q.horarios).toBe(4)
  })

  it('a linha "Fora do Sindicato" só aparece com horário em local externo, por último e com o lugar', () => {
    const semFora = quadroDaSemana(agendaEntries([curso('s1', '2026-12-21', '08:00', '12:00', SALAS[0])], []), SALAS, '2026-12-21')
    expect(semFora.linhas.map(l => l.nome)).not.toContain(LINHA_FORA_DO_SINDICATO)

    const comFora = quadroDaSemana(agendaEntries([
      curso('s1', '2026-12-24', '07:30', '11:30', 'Sítio São João'),
      curso('s2', '2026-12-26', '08:00', '16:00', ''),
    ], []), SALAS, '2026-12-21')
    const fora = comFora.linhas.at(-1)!
    expect(fora).toMatchObject({ nome: LINHA_FORA_DO_SINDICATO, tipo: 'fora' })
    expect(fora.dias[3]).toEqual([{ key: 'course-s1', hora: '07:30–11:30', titulo: 'Operação de tratores', lugar: 'Sítio São João' }])
    // Lugar sem nome (não deveria vir): "Local externo", nunca vazio.
    expect(fora.dias[5][0].lugar).toBe('Local externo')
  })

  it('não leva responsável, tipo nem nenhum dado pessoal', () => {
    const q = quadroDaSemana(agendaEntries([], [reserva('b1', 'Reunião', '2026-12-22T09:00', '2026-12-22T10:00')]), SALAS, '2026-12-21')
    expect(JSON.stringify(q)).not.toContain('MARIA')
    expect(Object.keys(linha(q, 'SALA 1').dias[1][0]).sort()).toEqual(['hora', 'key', 'lugar', 'titulo'])
  })

  it('a reserva numa sala que não está na lista (sala excluída) ganha uma linha depois das salas', () => {
    const q = quadroDaSemana(agendaEntries([], [
      reserva('b1', 'Reunião antiga', '2026-12-22T09:00', '2026-12-22T10:00', 'r9', 'SALA VELHA'),
    ]), SALAS, '2026-12-21')
    expect(q.linhas.map(l => l.nome)).toEqual(['AUDITORIO', 'SALA 1', 'SALA 2', 'SALA VELHA'])
    expect(linha(q, 'SALA VELHA').dias[1][0].titulo).toBe('Reunião antiga')
  })

  it('sem a lista de salas, as salas saem dos horários (em ordem de nome)', () => {
    const q = quadroDaSemana(agendaEntries([], [
      reserva('b1', 'Reunião', '2026-12-22T09:00', '2026-12-22T10:00', 'r2', 'SALA 1'),
      reserva('b2', 'Palestra', '2026-12-23T09:00', '2026-12-23T10:00', 'r1', 'AUDITORIO'),
    ]), [], '2026-12-21')
    expect(q.linhas.map(l => l.nome)).toEqual(['AUDITORIO', 'SALA 1'])
  })

  it('o horário sem sala e sem lugar (a API não manda: RoomBooking.roomId é obrigatório) cai na linha "Sem sala"', () => {
    const semSala = { ...reserva('b1', 'Reunião', '2026-12-22T09:00', '2026-12-22T10:00'), roomId: '' }
    const q = quadroDaSemana(agendaEntries([], [semSala]), SALAS, '2026-12-21')
    expect(q.linhas.at(-1)).toMatchObject({ nome: LINHA_SEM_SALA, tipo: 'sem-sala' })
    expect(q.linhas.at(-1)!.dias[1]).toHaveLength(1)
  })

  it('o item de vários dias aparece em cada dia com a parte do dia e conta uma vez', () => {
    const q = quadroDaSemana(agendaEntries([], [
      reserva('b1', 'Montagem da feira', '2026-12-24T20:00', '2026-12-26T10:00', 'r3', 'SALA 2'),
    ]), SALAS, '2026-12-21')
    expect(linha(q, 'SALA 2').dias.map(d => d.map(h => h.hora))).toEqual([
      [], [], [], ['20:00–24:00'], ['Dia todo'], ['00:00–10:00'], [],
    ])
    expect(q.horarios).toBe(1)
  })

  it('só entra o que é da semana', () => {
    const q = quadroDaSemana(agendaEntries([], [
      reserva('b1', 'Semana passada', '2026-12-18T09:00', '2026-12-18T10:00'),
      reserva('b2', 'Semana que vem', '2026-12-28T09:00', '2026-12-28T10:00'),
    ]), SALAS, '2026-12-21')
    expect(q.horarios).toBe(0)
    expect(q.linhas.flatMap(l => l.dias.flat())).toEqual([])
  })

  it('corta o título comprido com "…"', () => {
    const longo = 'Palestra sobre a nova convenção coletiva dos trabalhadores rurais e os direitos da safra 2027'
    const q = quadroDaSemana(agendaEntries([], [reserva('b1', longo, '2026-12-22T09:00', '2026-12-22T10:00')]), SALAS, '2026-12-21')
    const titulo = linha(q, 'SALA 1').dias[1][0].titulo
    expect(titulo.length).toBeLessThanOrEqual(TITULO_DO_QUADRO_MAX)
    expect(titulo.endsWith('…')).toBe(true)
  })
})

describe('tituloDoQuadro', () => {
  it('deixa o título curto como está, numa linha só', () => {
    expect(tituloDoQuadro('  Horta   caseira ')).toBe('Horta caseira')
  })

  it('corta entre palavras, sem pontuação antes do "…"', () => {
    expect(tituloDoQuadro('Reunião da diretoria, com os delegados e os suplentes', 30)).toBe('Reunião da diretoria, com os…')
    expect(tituloDoQuadro('Reunião da diretoria, com os delegados', 24)).toBe('Reunião da diretoria…')
  })

  it('palavra muito comprida no fim é cortada no meio, para não perder o título', () => {
    const t = tituloDoQuadro('Curso de bovinocultura-de-leite-intensiva-avançada', 30)
    expect(t).toBe('Curso de bovinocultura-de-lei…')
    expect(t).toHaveLength(30)
  })
})

describe('horaNoDia', () => {
  it('mostra "24:00" no fim à meia-noite', () => {
    expect(horaNoDia({ startTime: '2026-12-25T19:00:00.000Z', endTime: '2026-12-26T00:00:00.000Z' }, '2026-12-25'))
      .toBe('19:00–24:00')
  })
})

describe('periodoDoQuadro e quadroFileName', () => {
  it('diz o período sem repetir o mês e o ano', () => {
    expect(periodoDoQuadro('2026-12-21', '2026-12-27')).toBe('21 a 27/12/2026')
    expect(periodoDoQuadro('2026-09-28', '2026-10-04')).toBe('28/09 a 04/10/2026')
    expect(periodoDoQuadro('2026-12-28', '2027-01-03')).toBe('28/12/2026 a 03/01/2027')
  })

  it('o arquivo leva as duas datas', () => {
    expect(quadroFileName('2026-12-21', '2026-12-27')).toBe('quadro-da-semana-2026-12-21-a-2026-12-27')
  })
})

describe('buscasDoQuadro', () => {
  const json = (body: unknown) => ({ json: () => Promise.resolve(body) })
  let qc: QueryClient
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  }

  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation(() => Promise.resolve(json([])))
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })

  it('pede a semana inteira, com os locais externos, nas rotas da agenda', async () => {
    const b = buscasDoQuadro({ from: '2026-12-21', to: '2026-12-27' })
    apiFetch.mockResolvedValueOnce(json({ data: [curso('s1', '2026-12-21', '08:00', '12:00', SALAS[0])] }))
    expect(await qc.fetchQuery(b.horarios)).toHaveLength(1)
    await qc.fetchQuery(b.reservas)
    await qc.fetchQuery(b.salas)
    expect(apiFetch.mock.calls.map(c => c[0])).toEqual([
      '/admin/room-schedule?from=2026-12-21&to=2026-12-27&includeExternal=true',
      '/admin/room-bookings?from=2026-12-21&to=2026-12-27',
      '/rooms?limit=1000',
    ])
  })

  it('usa as mesmas chaves de cache dos hooks da agenda (a vista Semana sem filtros não busca de novo)', async () => {
    renderHook(() => {
      useRoomSchedule({ from: '2026-12-21', to: '2026-12-27', roomId: undefined, includeExternal: true })
      useRoomBookings({ from: '2026-12-21', to: '2026-12-27', roomId: undefined, type: undefined, search: undefined })
      useRooms()
    }, { wrapper })
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(3))
    const b = buscasDoQuadro({ from: '2026-12-21', to: '2026-12-27' })
    for (const busca of [b.horarios, b.reservas, b.salas]) {
      expect(qc.getQueryCache().find({ queryKey: busca.queryKey, exact: true })).toBeDefined()
    }
  })
})
