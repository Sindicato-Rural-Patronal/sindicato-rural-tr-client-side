// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer, renderToFile } from '@react-pdf/renderer'
import type { CourseSession } from '@/@types/course'
import {
  CartazDocument, instrutoresDoCartaz, juntarComE, nomeDoArquivoCartaz, objetivoDoCartaz, prazoDoCartaz,
  precoDoCartaz, quandoDoCartaz, textoDoObjetivo, DIAS_MAX, OBJETIVO_MAX, type CartazCourse, type CartazOrg,
} from '@/lib/cartaz-pdf'
import { SINDICATO_EMBLEMA_PNG } from '@/lib/unimed-pdf-assets'

// Cartaz do curso (SR-196), com dados inventados.

type Pdf = Awaited<ReturnType<typeof renderToBuffer>>

const latin1 = (bytes: Uint8Array) => Array.from(bytes, b => String.fromCharCode(b)).join('')

// As fontes padrão do PDF usam a codificação WinAnsi: travessão, reticências e aspas
// ficam entre 0x80 e 0x9F, onde o Latin-1 não tem letra.
const WIN_ANSI: Record<number, string> = { 0x80: '€', 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—' }
const doWinAnsi = (c: number) => WIN_ANSI[c] ?? String.fromCharCode(c)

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
      trechos.push((hex.match(/../g) ?? []).map(h => doWinAnsi(parseInt(h, 16))).join(''))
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

const org: CartazOrg = {
  phone: '(44) 3645-2199', street: 'Rua das Flores, 80', district: 'Centro', city: 'Terra Roxa', state: 'PR', zip: '85990-000',
}
const SITE = 'www.sindicato-de-teste.com.br/cursos'

const base: CartazCourse = {
  title: 'Liderança Rural',
  description: 'O curso **Liderança Rural** ajuda o produtor a organizar o grupo e a conduzir reuniões.\n\n- Comunicação\n- Planejamento',
  startDate: '2026-10-05', endDate: '2026-10-07', startTime: '08:00', endTime: '17:00',
  location: 'AUDITORIO', price: 0, registrationDeadline: '2026-10-01', registrationDeadlineTime: null,
  instructorName: 'JOÃO DA SILVA', instructors: [{ name: 'JOÃO DA SILVA' }],
  scheduleKind: 'DAILY',
}

function horario(id: string, dia: string, ini: string, fim: string, lugar = 'AUDITORIO'): CourseSession {
  return {
    id, startTime: `${dia}T${ini}:00.000Z`, endTime: `${dia}T${fim}:00.000Z`,
    place: { kind: lugar === 'AUDITORIO' ? 'ROOM' : 'EXTERNAL', id: lugar, name: lugar, description: null },
  }
}

const render = (course: CartazCourse, capa: string | null = null) =>
  <CartazDocument course={course} org={org} site={SITE} capa={capa} />

describe('cartaz pdf', { timeout: 30_000 }, () => {
  it('uma folha A4 em pé com a faixa, o curso, as datas, o local, o prazo, o site e o Sindicato', async () => {
    const buf = await renderToBuffer(render(base, SINDICATO_EMBLEMA_PNG))
    await save('cartaz-gratuito.pdf', render(base, SINDICATO_EMBLEMA_PNG))
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pageCount(buf)).toBe(1)
    expect(tamanhosDasFolhas(buf)).toEqual(['595x842'])
    const linhas = await linhasDoPdf(buf)
    const texto = corrido(linhas)
    for (const t of [
      'PROGRAMAÇÃO', 'CURSOS GRATUITOS', 'LIDERANÇA RURAL', 'INSTRUTOR: JOÃO DA SILVA', 'OBJETIVO',
      'INÍCIO DO CURSO', '05/10/2026', 'TÉRMINO DO CURSO', '07/10/2026', 'HORÁRIO', '08:00 às 17:00',
      'LOCAL: AUDITORIO', 'INSCRIÇÕES ATÉ: 01/10/2026', 'FAÇA SUA PRÉ-INSCRIÇÃO ON-LINE', SITE,
      'SINDICATO RURAL DE TERRA ROXA', 'Rua das Flores, 80, Centro', 'Terra Roxa – PR, 85990-000', 'Telefone: (44) 3645-2199',
    ]) expect(texto).toContain(t)
    // O objetivo sai sem markdown.
    expect(texto).toContain('O curso Liderança Rural ajuda o produtor')
    expect(texto).not.toContain('**')
    // Gratuito: sem a linha do valor.
    expect(texto).not.toContain('VALOR:')
  })

  it('com valor: a faixa não diz "gratuitos" e o valor aparece', async () => {
    const c = { ...base, price: 150 }
    const texto = corrido(await linhasDoPdf(await renderToBuffer(render(c))))
    expect(texto.replace(/\u00a0/g, ' ')).toContain('VALOR: R$ 150,00')
    expect(texto).not.toContain('GRATUITOS')
    expect(texto).toContain('CURSOS')
  })

  it('curso por dia: os dias e os horários da programação, com o lugar quando há mais de um', async () => {
    const c: CartazCourse = {
      ...base, scheduleKind: 'BY_DAY', location: 'Vários locais',
      schedule: [
        horario('s1', '2026-10-05', '08:00', '12:00'),
        horario('s2', '2026-10-05', '13:00', '17:00'),
        horario('s3', '2026-10-07', '19:00', '22:00', 'Sítio São João'),
      ],
    }
    const quando = quandoDoCartaz(c)
    expect(quando).toEqual({
      tipo: 'dias', mais: 0,
      linhas: ['seg, 05/10 · 08:00–12:00 e 13:00–17:00 · AUDITORIO', 'qua, 07/10 · 19:00–22:00 · Sítio São João'],
    })
    const buf = await renderToBuffer(render(c))
    await save('cartaz-por-dia.pdf', render(c, SINDICATO_EMBLEMA_PNG))
    const texto = corrido(await linhasDoPdf(buf))
    expect(texto).toContain('seg, 05/10 · 08:00–12:00 e 13:00–17:00 · AUDITORIO')
    expect(texto).toContain('DIAS E HORÁRIOS')
    expect(texto).not.toContain('INÍCIO DO CURSO')
    // Num lugar só, a linha do dia não repete o lugar.
    const umLugar = quandoDoCartaz({ ...c, schedule: [horario('s1', '2026-10-05', '08:00', '12:00'), horario('s2', '2026-10-06', '08:00', '12:00')] })
    expect(umLugar).toEqual({ tipo: 'dias', mais: 0, linhas: ['seg, 05/10 · 08:00–12:00', 'ter, 06/10 · 08:00–12:00'] })
  })

  it('o pior caso cabe numa folha: capa, nome comprido, objetivo cortado, muitos dias, valor', async () => {
    const dias = Array.from({ length: 12 }, (_, i) => horario(`s${i}`, `2026-10-${String(i + 5).padStart(2, '0')}`, '08:00', '12:00', i % 2 ? 'Sítio São João' : 'AUDITORIO'))
    const c: CartazCourse = {
      ...base,
      title: 'Programa de Gestão de Propriedades Rurais e Liderança para Jovens do Campo — Turma de Verão',
      description: 'Texto do objetivo com bastante conteúdo para preencher o cartaz. '.repeat(40),
      instructors: [{ name: 'JOÃO DA SILVA' }, { name: 'MARIA DE SOUZA' }, { name: 'PEDRO ALVES' }],
      scheduleKind: 'BY_DAY', schedule: dias, location: 'Vários locais', price: 1250.5,
      registrationDeadlineTime: '18:00',
    }
    const quando = quandoDoCartaz(c)
    expect(quando.tipo === 'dias' && quando.linhas.length).toBe(DIAS_MAX - 1)
    expect(quando.tipo === 'dias' && quando.mais).toBe(12 - (DIAS_MAX - 1))
    const buf = await renderToBuffer(render(c, SINDICATO_EMBLEMA_PNG))
    await save('cartaz-pior-caso.pdf', render(c, SINDICATO_EMBLEMA_PNG))
    expect(pageCount(buf)).toBe(1)
    const texto = corrido(await linhasDoPdf(buf))
    expect(texto).toContain('INSTRUTORES: JOÃO DA SILVA, MARIA DE SOUZA e PEDRO ALVES')
    expect(texto).toContain('e mais 7 dias: a programação completa está no site.')
    expect(texto).toContain('INSCRIÇÕES ATÉ: 01/10/2026 às 18:00')
    expect(texto.replace(/\u00a0/g, ' ')).toContain('VALOR: R$ 1.250,50')
    expect(texto).toContain('…')
  })

  it('sem capa, sem instrutor, sem objetivo, sem prazo e sem os dados do Sindicato: só o que existe', async () => {
    const c: CartazCourse = {
      ...base, description: '', instructors: [], instructorName: '', registrationDeadline: null,
    }
    const vazio: CartazOrg = { phone: '', street: '', district: '', city: '', state: '', zip: '' }
    const buf = await renderToBuffer(<CartazDocument course={c} org={vazio} site={SITE} capa={null} />)
    expect(pageCount(buf)).toBe(1)
    const texto = corrido(await linhasDoPdf(buf))
    expect(texto).not.toContain('INSTRUTOR')
    expect(texto).not.toContain('OBJETIVO')
    expect(texto).not.toContain('INSCRIÇÕES ATÉ')
    expect(texto).not.toContain('Telefone')
    expect(texto).toContain('SINDICATO RURAL DE TERRA ROXA')
  })

  it('o título de uma seção da descrição fica separado do texto: em negrito e com dois pontos (SR-202)', async () => {
    const c: CartazCourse = {
      ...base,
      description: '## O que você vai aprender\n\nO curso ensina a regular o pulverizador.\n\n## Público\n\nProdutores e funcionários.',
    }
    const buf = await renderToBuffer(render(c))
    await save('cartaz-com-secoes.pdf', render(c, SINDICATO_EMBLEMA_PNG))
    expect(pageCount(buf)).toBe(1)
    const texto = corrido(await linhasDoPdf(buf))
    expect(texto).toContain('O que você vai aprender: O curso ensina a regular o pulverizador.')
    expect(texto).toContain('Público: Produtores e funcionários.')
  })

  it('descrição só de títulos e textos curtos, tudo em maiúsculas: continua numa folha', async () => {
    const c: CartazCourse = {
      ...base,
      title: 'Programa de Gestão de Propriedades Rurais e Liderança para Jovens do Campo — Turma de Verão',
      description: '## CONTEÚDO PROGRAMÁTICO DO MÓDULO\n\nMANUTENÇÃO E REGULAGEM DE MÁQUINAS.\n\n'.repeat(30),
      instructors: [{ name: 'JOÃO DA SILVA' }, { name: 'MARIA DE SOUZA' }, { name: 'PEDRO ALVES' }],
      scheduleKind: 'BY_DAY', location: 'Vários locais', price: 1250.5, registrationDeadlineTime: '18:00',
      schedule: Array.from({ length: 12 }, (_, i) => horario(`s${i}`, `2026-10-${String(i + 5).padStart(2, '0')}`, '08:00', '12:00', i % 2 ? 'Sítio São João' : 'AUDITORIO')),
    }
    const buf = await renderToBuffer(render(c, SINDICATO_EMBLEMA_PNG))
    await save('cartaz-maiusculas.pdf', render(c, SINDICATO_EMBLEMA_PNG))
    expect(pageCount(buf)).toBe(1)
  })

  it('descrição só de itens curtos, com títulos: o pior caso continua numa folha (SR-204)', async () => {
    const c: CartazCourse = {
      ...base,
      title: 'Programa de Gestão de Propriedades Rurais e Liderança para Jovens do Campo — Turma de Verão',
      description: '## CONTEÚDO DO MÓDULO\n- MANUTENÇÃO\n- COMUNICAÇÃO\n- GESTÃO\n- MÁQUINAS\n\n'.repeat(30),
      instructors: [{ name: 'JOÃO DA SILVA' }, { name: 'MARIA DE SOUZA' }, { name: 'PEDRO ALVES' }],
      scheduleKind: 'BY_DAY', location: 'Vários locais', price: 1250.5, registrationDeadlineTime: '18:00',
      schedule: Array.from({ length: 12 }, (_, i) => horario(`s${i}`, `2026-10-${String(i + 5).padStart(2, '0')}`, '08:00', '12:00', i % 2 ? 'Sítio São João' : 'AUDITORIO')),
    }
    const buf = await renderToBuffer(render(c, SINDICATO_EMBLEMA_PNG))
    await save('cartaz-itens.pdf', render(c, SINDICATO_EMBLEMA_PNG))
    expect(pageCount(buf)).toBe(1)
    expect(corrido(await linhasDoPdf(buf))).toContain('CONTEÚDO DO MÓDULO: MANUTENÇÃO; COMUNICAÇÃO; GESTÃO; MÁQUINAS.')
  })

  it('o objetivo em pedaços: títulos, texto e o corte', () => {
    const titulo = (texto: string) => ({ titulo: true, texto })
    const corpo = (texto: string) => ({ titulo: false, texto })
    expect(objetivoDoCartaz('# Título\n\nTexto **forte**.')).toEqual([titulo('Título:'), corpo('Texto forte.')])
    // Sem título, o texto corrido de sempre.
    expect(objetivoDoCartaz('Texto.\nOutra linha.')).toEqual([corpo('Texto. Outra linha.')])
    expect(objetivoDoCartaz(null)).toEqual([])
    expect(objetivoDoCartaz('  \n\n')).toEqual([])
    // A linha só de negrito também é título; o negrito no meio do texto, não.
    expect(objetivoDoCartaz('**Conteúdo**\nRegulagem')).toEqual([titulo('Conteúdo:'), corpo('Regulagem')])
    expect(objetivoDoCartaz('**Conteúdo**:\nRegulagem')).toEqual([titulo('Conteúdo:'), corpo('Regulagem')])
    expect(objetivoDoCartaz('**Vagas** limitadas e **gratuitas**')).toEqual([corpo('Vagas limitadas e gratuitas')])
    // Título que já termina em pontuação fica como está; título seguido de título, ponto.
    expect(objetivoDoCartaz('## Para quem é?\nProdutores.')).toEqual([titulo('Para quem é?'), corpo('Produtores.')])
    expect(objetivoDoCartaz('# Curso\n## Conteúdo ##\nSolo.')).toEqual([titulo('Curso.'), titulo('Conteúdo:'), corpo('Solo.')])
    // Título no fim, sem texto depois: sem dois pontos.
    expect(objetivoDoCartaz('Texto.\n## Vagas limitadas')).toEqual([corpo('Texto.'), titulo('Vagas limitadas')])
    // O corte conta os títulos e não deixa um título sozinho no fim.
    const quase = 'palavra '.repeat(111).trim() // 887 letras
    expect(objetivoDoCartaz(`${quase}\n## Conteúdo\nRegulagem do pulverizador`)).toEqual([corpo(`${quase}…`)])
    const comTitulo = objetivoDoCartaz(`## Objetivo\n${'palavra '.repeat(200)}`)
    expect(comTitulo[0]).toEqual(titulo('Objetivo:'))
    expect(comTitulo[1].texto.endsWith('palavra…')).toBe(true)
    expect(textoDoObjetivo(comTitulo).length).toBeLessThanOrEqual(OBJETIVO_MAX + 1)
  })

  it('os itens de lista da descrição ficam separados por ponto e vírgula, sem dobrar a pontuação (SR-204)', () => {
    const texto = (markdown: string) => textoDoObjetivo(objetivoDoCartaz(markdown))
    expect(texto('- Comunicação\n- Planejamento\n- Gestão de pessoas')).toBe('Comunicação; Planejamento; Gestão de pessoas')
    expect(texto('* Solo\n\n* Plantas\n\n1. Manejo\n2) Colheita')).toBe('Solo; Plantas; Manejo; Colheita')
    // Item que já termina em pontuação fica como está.
    expect(texto('- Solo.\n- Plantas,\n- Manejo;\n- Colheita!\n- Venda')).toBe('Solo. Plantas, Manejo; Colheita! Venda')
    // A frase que apresenta a lista ganha dois pontos, e o último item, ponto antes do texto seguinte.
    expect(texto('O curso aborda\n- Solo\n- Plantas\n\nTraga botas.')).toBe('O curso aborda: Solo; Plantas. Traga botas.')
    expect(texto('O curso aborda:\n- Solo\n- Plantas')).toBe('O curso aborda: Solo; Plantas')
    // Item em mais de uma linha, lista dentro de lista, negrito e linha horizontal.
    expect(texto('- Regulagem do\npulverizador\n- Solo\n\n  com análise')).toBe('Regulagem do pulverizador; Solo com análise')
    expect(texto('- **Solo**\n  - Análise\n  - Correção')).toBe('Solo; Análise; Correção')
    expect(texto('Texto.\n\n* * *\n\nMais texto.')).toBe('Texto. Mais texto.')
    // Entre seções: ponto no fim da lista, para não grudar no título seguinte.
    expect(objetivoDoCartaz('## Conteúdo\n- Solo\n- Plantas\n## Público\nProdutores.')).toEqual([
      { titulo: true, texto: 'Conteúdo:' }, { titulo: false, texto: 'Solo; Plantas.' },
      { titulo: true, texto: 'Público:' }, { titulo: false, texto: 'Produtores.' },
    ])
    // Travessão, traço e número no meio da frase não são lista.
    expect(texto('Aula das 8h - 12h\nTurma 2026')).toBe('Aula das 8h - 12h Turma 2026')
  })

  it('as partes do cartaz', () => {
    expect(instrutoresDoCartaz({ instructors: [], instructorName: ' Ana  Lima ' })).toEqual(['Ana Lima'])
    expect(instrutoresDoCartaz({ instructors: [{ name: 'A' }, { name: 'B' }], instructorName: 'X' })).toEqual(['A', 'B'])
    expect(juntarComE(['A', 'B', 'C'])).toBe('A, B e C')
    expect(juntarComE([])).toBe('')
    const longo = 'palavra '.repeat(200)
    const cortado = textoDoObjetivo(objetivoDoCartaz(longo))
    expect(cortado.length).toBeLessThanOrEqual(OBJETIVO_MAX + 1)
    expect(cortado.endsWith('palavra…')).toBe(true)
    expect(prazoDoCartaz({ registrationDeadline: null })).toBeNull()
    expect(prazoDoCartaz({ registrationDeadline: '2026-10-01', registrationDeadlineTime: '18:00' })).toBe('01/10/2026 às 18:00')
    expect(precoDoCartaz(0)).toBeNull()
    expect(precoDoCartaz(99.9)?.replace(/\s/g, ' ')).toBe('R$ 99,90')
    expect(quandoDoCartaz({ ...base, startDate: '2026-10-05T08:00:00.000Z', endDate: '2026-10-05T17:00:00.000Z' }))
      .toEqual({ tipo: 'periodo', inicio: '05/10/2026', termino: '05/10/2026', horario: '08:00 às 17:00' })
    expect(nomeDoArquivoCartaz('Liderança Rural')).toBe('cartaz-lideranca-rural.pdf')
  })
})
