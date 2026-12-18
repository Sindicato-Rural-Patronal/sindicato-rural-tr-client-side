// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer, renderToFile } from '@react-pdf/renderer'
import {
  TermoUsoImagemDocument, datasDoTermo, localDoTermo, nomeDoArquivoTermo, paragrafosDoTermo, sindicatoDoTermo,
  TERMO_USO_IMAGEM_PARAGRAFOS, type TermoUsoImagemCourse, type TermoUsoImagemParticipant,
} from '@/lib/termo-uso-imagem-pdf'

// Termo de autorização de uso de imagem e voz (SR-174), com dados inventados.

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

/** O texto corrido: as linhas juntas com espaço, sem espaço repetido. */
const corrido = (linhas: string[]) => linhas.join(' ').replace(/\s+/g, ' ')

function pageCount(buf: Pdf): number {
  return Number(buf.toString('latin1').match(/\/Count\s+(\d+)/)?.[1])
}

// Com PDF_OUT=<pasta existente> os PDFs também são gravados para a conferência visual.
const PDF_OUT = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PDF_OUT
async function save(name: string, doc: React.ReactElement) {
  if (PDF_OUT) await renderToFile(doc as Parameters<typeof renderToFile>[0], `${PDF_OUT}/${name}`)
}

const sindicato = sindicatoDoTermo({
  street: 'Rua das Palmeiras, 100', district: 'Centro', city: 'Terra Roxa', state: 'PR', zip: '85990-000', phone: '(44) 3000-0000',
})

const course: TermoUsoImagemCourse = {
  title: 'PANIFICAÇÃO RURAL',
  eventNumber: '267468',
  startDate: '2026-09-21',
  endDate: '2026-09-23',
  location: 'AUDITORIO',
}

const poucos: TermoUsoImagemParticipant[] = [
  { name: 'JOÃO DA SILVA', cpf: '52998224725' },
  { name: 'ANA SOUZA', cpf: null },
  { name: 'MARIA APARECIDA DOS SANTOS OLIVEIRA', cpf: '11144477735' },
]

const NOMES = ['ADRIANA', 'BEATRIZ', 'CARLOS', 'DANIEL', 'EDUARDA', 'FERNANDO', 'GABRIELA', 'HELENA', 'IVAN', 'JULIANA']
const muitos: TermoUsoImagemParticipant[] = Array.from({ length: 60 }, (_, i) => ({
  name: `${NOMES[i % NOMES.length]} PESSOA DE TESTE ${String(i + 1).padStart(2, '0')}`,
  cpf: i % 7 === 3 ? null : '52998224725',
}))

const render = (participants: TermoUsoImagemParticipant[], c: TermoUsoImagemCourse = course) =>
  <TermoUsoImagemDocument course={c} participants={participants} sindicato={sindicato} emitidoEm="2026-12-17" />

describe('termo de uso de imagem pdf', { timeout: 30_000 }, () => {
  it('o texto do termo aparece inteiro, com o CNPJ do Sindicato no lugar de {cnpj}', async () => {
    const doc = render(poucos)
    const buf = await renderToBuffer(doc)
    await save('termo-uso-imagem-poucos.pdf', doc)
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pageCount(buf)).toBe(1)
    const texto = corrido(await linhasDoPdf(buf))
    for (const p of paragrafosDoTermo('77.419.505/0001-10')) expect(texto).toContain(p)
    expect(texto).not.toContain('{cnpj}')
    expect(texto).toContain('TERMO DE AUTORIZAÇÃO DE USO DE IMAGEM E VOZ')
  })

  it('cabeçalho do Sindicato, data de emissão e os dados do curso', async () => {
    const texto = corrido(await linhasDoPdf(await renderToBuffer(render(poucos))))
    expect(texto).toContain('SINDICATO RURAL DE TERRA ROXA / PR')
    expect(texto).toContain('CNPJ 77.419.505/0001-10')
    expect(texto).toContain('Rua das Palmeiras, 100, Centro')
    expect(texto).toContain('Telefone: (44) 3000-0000')
    expect(texto).toContain('Emitido em 17/12/2026')
    expect(texto).toContain('PANIFICAÇÃO RURAL')
    expect(texto).toContain('Nº EVENTO: 267468')
    expect(texto).toContain('PERÍODO: 21/09/2026 a 23/09/2026')
    expect(texto).toContain('LOCAL: AUDITORIO')
  })

  it('a tabela tem Nº, Nome, CPF (com máscara) e Assinatura, em ordem alfabética', async () => {
    const linhas = await linhasDoPdf(await renderToBuffer(render(poucos)))
    const cabeca = linhas.indexOf('Nº')
    expect(linhas.slice(cabeca, cabeca + 4)).toEqual(['Nº', 'NOME', 'CPF', 'ASSINATURA'])
    // Ordem alfabética, como a lista de presença; sem CPF, a célula fica vazia.
    const nomes = linhas.filter(l => poucos.some(p => p.name === l))
    expect(nomes).toEqual(['ANA SOUZA', 'JOÃO DA SILVA', 'MARIA APARECIDA DOS SANTOS OLIVEIRA'])
    expect(linhas).toContain('529.982.247-25')
    expect(linhas).toContain('111.444.777-35')
    expect(linhas).not.toContain('52998224725')
  })

  it('muitos inscritos: várias folhas, o texto só na primeira e o cabeçalho da tabela em todas', async () => {
    const doc = render(muitos)
    const buf = await renderToBuffer(doc)
    await save('termo-uso-imagem-muitos.pdf', doc)
    const paginas = pageCount(buf)
    expect(paginas).toBeGreaterThanOrEqual(3)
    const linhas = await linhasDoPdf(buf)
    const texto = corrido(linhas)
    // Todos os 60, numerados.
    for (const p of muitos) expect(linhas).toContain(p.name)
    expect(linhas).toContain('60')
    // O curso e o cabeçalho da tabela no alto de cada folha; "(continuação)" só nas
    // seguintes (o react-pdf desenha o "(" num trecho à parte).
    expect(linhas.filter(l => l === 'ASSINATURA')).toHaveLength(paginas)
    expect(linhas.filter(l => l === 'PARTICIPANTES')).toHaveLength(paginas)
    expect(texto.split('continuação)').length - 1).toBe(paginas - 1)
    // O texto (e o cabeçalho completo) só uma vez.
    const primeiro = TERMO_USO_IMAGEM_PARAGRAFOS[0].slice(0, 60)
    expect(texto.split(primeiro).length - 1).toBe(1)
    expect(texto.split('Emitido em').length - 1).toBe(1)
    expect(texto).toContain(`Página ${paginas} de ${paginas}`)
  })

  it('curso BY_DAY: as datas e os lugares saem da programação', async () => {
    const sessions = [
      { id: 's1', startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-05T12:00:00.000Z', place: { kind: 'ROOM' as const, id: 'r1', name: 'Auditório', description: null } },
      { id: 's2', startTime: '2026-10-05T13:30:00.000Z', endTime: '2026-10-05T17:00:00.000Z', place: { kind: 'EXTERNAL' as const, id: 'p1', name: 'Sítio São João', description: null } },
      { id: 's3', startTime: '2026-10-07T08:00:00.000Z', endTime: '2026-10-07T12:00:00.000Z', place: { kind: 'ROOM' as const, id: 'r1', name: 'Auditório', description: null } },
    ]
    const porDia = { ...course, startDate: '2026-10-01', endDate: '2026-10-09', location: 'Vários locais', sessions }
    expect(datasDoTermo(porDia)).toEqual({ rotulo: 'PERÍODO', valor: '05/10/2026 a 07/10/2026' })
    expect(localDoTermo(porDia)).toBe('Auditório; Sítio São João')
    const doc = render([...poucos, { name: 'JOSÉ ANTÔNIO DE ALBUQUERQUE CAVALCANTI FERREIRA DOS SANTOS NETO', cpf: '39053344705' }], porDia)
    await save('termo-uso-imagem-por-dia.pdf', doc)
    const texto = corrido(await linhasDoPdf(await renderToBuffer(doc)))
    expect(texto).toContain('LOCAL: Auditório; Sítio São João')
  })

  it('curso de um dia, sem Nº do evento e sem local: só a data', async () => {
    const umDia = { title: 'HORTA', startDate: '2026-09-21', endDate: '2026-09-21', eventNumber: null, location: null }
    expect(datasDoTermo(umDia)).toEqual({ rotulo: 'DATA', valor: '21/09/2026' })
    const texto = corrido(await linhasDoPdf(await renderToBuffer(render(poucos, umDia))))
    expect(texto).toContain('DATA: 21/09/2026')
    expect(texto).not.toContain('Nº EVENTO')
    expect(texto).not.toContain('LOCAL:')
  })

  it('o nome do arquivo leva o curso', () => {
    expect(nomeDoArquivoTermo('Panificação Rural — Turma 2')).toBe('termo-uso-imagem-panificacao-rural-turma-2.pdf')
  })
})
