// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer, renderToFile } from '@react-pdf/renderer'
import type { CourseSession } from '@/@types/course'
import {
  FichaVersoDocument, dataDaLinha, diasDaFicha, folhasDoVerso, nomeDoArquivoVerso,
  LINHAS_POR_FOLHA, type FichaVersoCourse,
} from '@/lib/ficha-verso-pdf'

// Verso da ficha de inscrição (SR-195), com dados inventados.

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

function pageCount(buf: Pdf): number {
  return Number(buf.toString('latin1').match(/\/Count\s+(\d+)/)?.[1])
}

/** O tamanho de cada folha (largura × altura, em pt). */
function tamanhosDasFolhas(buf: Pdf): string[] {
  return [...buf.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => `${Math.round(Number(m[1]))}x${Math.round(Number(m[2]))}`)
}

// Com PDF_OUT=<pasta existente> os PDFs também são gravados para a conferência visual.
const PDF_OUT = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PDF_OUT
async function save(name: string, doc: React.ReactElement) {
  if (PDF_OUT) await renderToFile(doc as Parameters<typeof renderToFile>[0], `${PDF_OUT}/${name}`)
}

function horario(id: string, dia: string, ini: string, fim: string): CourseSession {
  return {
    id, startTime: `${dia}T${ini}:00.000Z`, endTime: `${dia}T${fim}:00.000Z`,
    place: { kind: 'ROOM', id: 'r1', name: 'AUDITORIO', description: null },
  }
}

// Curso por dia (BY_DAY): três dias com horário, com um buraco no meio (dia 06 sem aula).
const porDia: FichaVersoCourse = {
  title: 'Horta  Orgânica',
  eventNumber: '2026/0457',
  startDate: '2026-10-05',
  endDate: '2026-10-08',
  schedule: [
    horario('s1', '2026-10-05', '08:00', '12:00'),
    horario('s2', '2026-10-05', '13:00', '17:00'),
    horario('s3', '2026-10-07', '19:00', '22:00'),
    horario('s4', '2026-10-08', '08:00', '12:00'),
  ],
}

const render = (c: FichaVersoCourse) => <FichaVersoDocument course={c} />

describe('verso da ficha pdf', { timeout: 30_000 }, () => {
  it('os dias saem da programação; sem ela, do período; sem nada, nenhum', () => {
    expect(diasDaFicha(porDia)).toEqual(['2026-10-05', '2026-10-07', '2026-10-08'])
    expect(diasDaFicha({ title: 'X', startDate: '2026-10-05T08:00:00.000Z', endDate: '2026-10-07T17:00:00.000Z' }))
      .toEqual(['2026-10-05', '2026-10-06', '2026-10-07'])
    expect(diasDaFicha({ title: 'X', startDate: '2026-10-05', endDate: '2026-10-05', schedule: [] })).toEqual(['2026-10-05'])
    expect(diasDaFicha({ title: 'X' })).toEqual([])
    expect(dataDaLinha('2026-10-05')).toBe('05/10/2026')
  })

  it('20 linhas por folha: os dias em cima, o resto em branco; passa de 20 dias, outra folha', () => {
    expect(folhasDoVerso([])).toEqual([Array(LINHAS_POR_FOLHA).fill(null)])
    const tres = folhasDoVerso(['2026-10-05', '2026-10-07', '2026-10-08'])
    expect(tres).toHaveLength(1)
    expect(tres[0].slice(0, 4)).toEqual(['2026-10-05', '2026-10-07', '2026-10-08', null])
    const dias = Array.from({ length: 23 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
    const duas = folhasDoVerso(dias)
    expect(duas.map(f => f.length)).toEqual([20, 20])
    expect(duas[1].filter(Boolean)).toEqual(dias.slice(20))
  })

  it('uma folha A4 deitada com o título, o curso, o aviso, a tabela e o resultado', async () => {
    const buf = await renderToBuffer(render(porDia))
    await save('verso-ficha-por-dia.pdf', render(porDia))
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pageCount(buf)).toBe(1)
    expect(tamanhosDasFolhas(buf)).toEqual(['842x595'])
    const linhas = await linhasDoPdf(buf)
    const texto = corrido(linhas)
    expect(texto).toContain('FICHA DE INSCRIÇÃO')
    expect(texto).toContain('SINDICATO RURAL DE TERRA ROXA')
    expect(texto).toContain('CURSO: HORTA ORGÂNICA')
    expect(texto).toContain('Nº DO EVENTO: 2026/0457')
    expect(texto).toContain('FICHA DE INSCRIÇÃO: As assinaturas devem ser idênticas em ambas as páginas da Ficha de Inscrição')
    for (const c of ['DATA', 'MANHÃ', 'TARDE', 'NOITE', 'APROVADO', 'NÃO APROVADO', 'DESISTENTE', 'ASSINATURA DO INSTRUTOR:']) {
      expect(linhas).toContain(c)
    }
    // Os três dias do curso na coluna DATA, em ordem; as outras 17 linhas em branco, "/ /20".
    expect(linhas.filter(l => /^\d{2}\/\d{2}\/\d{4}$/.test(l))).toEqual(['05/10/2026', '07/10/2026', '08/10/2026'])
    expect(linhas.filter(l => l === '/20')).toHaveLength(LINHAS_POR_FOLHA - 3)
    expect(texto).not.toContain('Continua na próxima folha.')
  })

  it('curso sem programação: os dias do período; sem Nº do evento, o espaço para escrever', async () => {
    const c: FichaVersoCourse = { title: 'Tratorista', startDate: '2026-10-05T08:00:00.000Z', endDate: '2026-10-09T17:00:00.000Z' }
    const buf = await renderToBuffer(render(c))
    await save('verso-ficha-periodo.pdf', render(c))
    const linhas = await linhasDoPdf(buf)
    expect(linhas.filter(l => /^\d{2}\/\d{2}\/\d{4}$/.test(l))).toEqual(['05/10/2026', '06/10/2026', '07/10/2026', '08/10/2026', '09/10/2026'])
    expect(corrido(linhas)).toContain('Nº DO EVENTO: ________')
  })

  it('curso de mais de 20 dias: duas folhas, com o resultado e a assinatura só na última', async () => {
    const c: FichaVersoCourse = {
      title: 'Programa de Gestão de Propriedades Rurais e Liderança para Jovens do Campo — Turma de Verão',
      eventNumber: 9876, startDate: '2026-11-01', endDate: '2026-11-25',
    }
    const buf = await renderToBuffer(render(c))
    await save('verso-ficha-longo.pdf', render(c))
    expect(pageCount(buf)).toBe(2)
    expect(tamanhosDasFolhas(buf)).toEqual(['842x595', '842x595'])
    const linhas = await linhasDoPdf(buf)
    expect(linhas.filter(l => l === 'FICHA DE INSCRIÇÃO')).toHaveLength(2)
    expect(linhas.filter(l => l === 'ASSINATURA DO INSTRUTOR:')).toHaveLength(1)
    expect(corrido(linhas)).toContain('Continua na próxima folha.')
    expect(linhas.filter(l => /^\d{2}\/11\/2026$/.test(l))).toHaveLength(25)
  })

  it('o nome do arquivo', () => {
    expect(nomeDoArquivoVerso('Horta Orgânica')).toBe('verso-ficha-horta-organica.pdf')
  })
})
