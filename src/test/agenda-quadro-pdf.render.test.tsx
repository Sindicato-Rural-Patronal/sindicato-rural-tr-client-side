// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer } from '@react-pdf/renderer'
import { QuadroDaSemanaDocument, partesDaLinha, ALTURA_MAXIMA_DA_LINHA } from '@/lib/agenda-quadro-pdf'
import { quadroDaSemana } from '@/lib/agenda-quadro'
import { agendaEntries } from '@/lib/agenda'
import type { RoomBooking, RoomScheduleItem } from '@/hooks/useRoomBookings'

// Quadro da semana em PDF (SR-207), com dados inventados: A4 deitada, uma folha
// numa semana comum, a linha dos dias repetida no alto de cada folha e a sala
// que não cabe numa folha dividida em "(continuação)".

type Pdf = Awaited<ReturnType<typeof renderToBuffer>>

const latin1 = (bytes: Uint8Array) => Array.from(bytes, b => String.fromCharCode(b)).join('')

/** Os trechos de texto do PDF, um por linha desenhada, na ordem da página. */
async function linhasDoPdf(buf: Pdf): Promise<string[]> {
  const bruto = buf.toString('latin1')
  const trechos: string[] = []
  for (const m of bruto.matchAll(/\/Length (\d+)[^]*?>>\s*stream\r?\n/g)) {
    const inicio = m.index + m[0].length
    const comprimido = new Uint8Array(buf.subarray(inicio, inicio + Number(m[1])))
    let conteudo: string
    try {
      const fluxo = new Blob([comprimido]).stream().pipeThrough(new DecompressionStream('deflate'))
      conteudo = latin1(new Uint8Array(await new Response(fluxo).arrayBuffer()))
    } catch {
      continue
    }
    for (const tj of conteudo.matchAll(/\[(.*?)\] TJ/g)) {
      const hex = [...tj[1].matchAll(/<([0-9a-f]*)>/g)].map(h => h[1]).join('')
      trechos.push((hex.match(/../g) ?? []).map(h => String.fromCharCode(parseInt(h, 16))).join(''))
    }
  }
  return trechos
}

const corrido = (linhas: string[]) => linhas.join(' ').replace(/\s+/g, ' ')
const pageCount = (buf: Pdf) => Number(buf.toString('latin1').match(/\/Count\s+(\d+)/)?.[1])

const SALAS = [
  { id: 'r1', name: 'AUDITORIO' }, { id: 'r2', name: 'SALA 1' }, { id: 'r3', name: 'SALA 2' },
  { id: 'r4', name: 'SALA DE VIDEO CONFERENCIA' }, { id: 'r5', name: 'COZINHA' }, { id: 'r6', name: 'SALA APL' },
]

function reserva(id: string, title: string, dia: string, inicio: string, fim: string, sala = SALAS[1]): RoomBooking {
  return {
    id, type: 'MEETING', title, description: null, publicOnSite: false, publicDescription: null,
    roomId: sala.id, roomName: sala.name,
    startTime: `${dia}T${inicio}:00.000Z`, endTime: `${dia}T${fim}:00.000Z`,
    responsible: { id: 'p1', name: 'MARIA DA SILVA' }, responsibleName: '(44) 99999-0000', seriesId: null,
  }
}

const noSitio: RoomScheduleItem = {
  kind: 'COURSE', id: 'c1', sessionId: 's1', title: 'Manejo de pastagem', roomId: null, roomName: null,
  placeName: 'Sítio São João', startTime: '2026-12-24T07:30:00.000Z', endTime: '2026-12-24T11:30:00.000Z',
  status: 'PUBLIC', seriesId: null, publicOnSite: false,
}

const semanaComum = quadroDaSemana(agendaEntries([noSitio], [
  reserva('b1', 'Reunião da diretoria', '2026-12-22', '09:00', '10:30'),
  reserva('b2', 'Atendimento do INSS', '2026-12-22', '14:00', '16:00'),
  reserva('b3', 'Horta caseira', '2026-12-23', '19:00', '22:00', SALAS[4]),
]), SALAS, '2026-12-23')

/** Cinco horários por dia em todas as salas: não cabe numa folha. */
const semanaCheia = quadroDaSemana(agendaEntries([], SALAS.flatMap(sala =>
  ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].flatMap(dia =>
    [['07:00', '09:30'], ['10:00', '12:30'], ['13:00', '15:30'], ['16:00', '18:30'], ['19:00', '21:30']].map(([i, f], n) =>
      reserva(`${sala.id}-${dia}-${n}`, `Atendimento ao produtor rural com título comprido ${n + 1}`, dia, i, f, sala))),
)), SALAS, '2026-12-23')

/** Vinte e dois horários na mesma sala e no mesmo dia: a sala sozinha passa de uma folha. */
const salaGigante = quadroDaSemana(agendaEntries([], Array.from({ length: 22 }, (_, n) =>
  reserva(`g${n}`, `Atendimento individual com hora marcada número ${n + 1}`, '2026-12-22',
    `${String(6 + Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}`, '23:00'))), SALAS, '2026-12-23')

describe('quadro da semana em PDF', { timeout: 30_000 }, () => {
  it('gera um PDF válido, em A4 deitada, numa folha só para uma semana comum', async () => {
    const buf = await renderToBuffer(<QuadroDaSemanaDocument quadro={semanaComum} />)
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(buf.toString('latin1')).toMatch(/\/MediaBox \[0 0 841\.89\d* 595\.28\d*\]/)
    expect(pageCount(buf)).toBe(1)
  })

  it('traz o cabeçalho, os dias, todas as salas e a linha "Fora do Sindicato" com o lugar', async () => {
    const texto = corrido(await linhasDoPdf(await renderToBuffer(<QuadroDaSemanaDocument quadro={semanaComum} />)))
    expect(texto).toContain('Sindicato Rural de Terra Roxa')
    expect(texto).toContain('Agenda da semana')
    expect(texto).toContain('21 a 27/12/2026')
    expect(texto).toContain('gerado em')
    for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom', '21/12', '27/12']) expect(texto).toContain(d)
    for (const s of SALAS) expect(texto).toContain(s.name)
    expect(texto).toContain('Fora do Sindicato')
    expect(texto).toContain('Sítio São João')
    expect(texto).toContain('Reunião da diretoria')
    expect(texto).toContain('09:00')
    expect(texto).toContain('Página 1 de 1')
  })

  it('não mostra responsável, telefone nem tipo', async () => {
    const texto = corrido(await linhasDoPdf(await renderToBuffer(<QuadroDaSemanaDocument quadro={semanaComum} />)))
    expect(texto).not.toContain('MARIA')
    expect(texto).not.toContain('99999')
    expect(texto).not.toContain('Reunião ·')
    expect(texto).not.toMatch(/Respons[aá]vel/)
  })

  it('a semana cheia quebra a folha entre salas, com a linha dos dias em toda folha', async () => {
    const buf = await renderToBuffer(<QuadroDaSemanaDocument quadro={semanaCheia} />)
    const paginas = pageCount(buf)
    expect(paginas).toBeGreaterThan(1)
    const linhas = await linhasDoPdf(buf)
    // "Sala" é o cabeçalho da primeira coluna: um por folha.
    expect(linhas.filter(l => l === 'Sala')).toHaveLength(paginas)
    expect(corrido(linhas)).toContain(`Página ${paginas} de ${paginas}`)
  })

  it('a sala que passa de uma folha vira mais linhas, "(continuação)", cada uma inteira numa folha', async () => {
    const sala1 = salaGigante.linhas.find(l => l.nome === 'SALA 1')!
    const partes = partesDaLinha(sala1)
    expect(partes.length).toBeGreaterThan(1)
    expect(partes.map(p => p.continuacao)).toEqual(partes.map((_, i) => i > 0))
    // Nenhum horário se perde nem se repete, e a ordem fica.
    expect(partes.flatMap(p => p.dias[1].map(h => h.key))).toEqual(sala1.dias[1].map(h => h.key))

    const buf = await renderToBuffer(<QuadroDaSemanaDocument quadro={salaGigante} />)
    const linhas = await linhasDoPdf(buf)
    // O react-pdf desenha o "(" num trecho e o resto noutro.
    expect(corrido(linhas).match(/continuação\)/g)).toHaveLength(partes.length - 1)
    expect(linhas.filter(l => l === 'Sala')).toHaveLength(pageCount(buf))
  })

  it('a sala com poucos horários fica numa linha só', () => {
    const sala1 = semanaComum.linhas.find(l => l.nome === 'SALA 1')!
    expect(partesDaLinha(sala1)).toEqual([{ ...sala1, continuacao: false }])
    expect(partesDaLinha(sala1, ALTURA_MAXIMA_DA_LINHA)).toHaveLength(1)
  })

  it('sem sala nenhuma e sem nada marcado, diz isso', async () => {
    const vazio = quadroDaSemana([], [], '2026-12-23')
    const texto = corrido(await linhasDoPdf(await renderToBuffer(<QuadroDaSemanaDocument quadro={vazio} />)))
    expect(texto).toContain('Nenhuma sala cadastrada e nada marcado nesta semana.')
  })
})
