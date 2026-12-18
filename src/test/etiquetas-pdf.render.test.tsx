// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer, renderToFile } from '@react-pdf/renderer'
import {
  EtiquetasDocument, folhasDasEtiquetas, nomeDoArquivoEtiquetas, posicaoDaEtiqueta,
  ETIQUETAS_POR_FOLHA, FOLHA_DE_ETIQUETAS, LARGURA_DO_TEXTO_DA_ETIQUETA, TAMANHOS_DA_ETIQUETA,
  type EtiquetaParticipant,
} from '@/lib/etiquetas-pdf'
import { larguraDoTexto, tamanhoQueCabe } from '@/lib/crachas-pdf'

// Etiquetas dos inscritos do curso (SR-194), com dados inventados.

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

const curso = { title: 'Horta Orgânica' }

// O que a aba recebe da API traz CPF e telefone; a etiqueta não pode mostrar nenhum dos dois.
type InscritoDaApi = EtiquetaParticipant & { cpf: string; phone: string }
const poucos: InscritoDaApi[] = [
  { name: 'JEFERSON DA SILVA TAVARES', nickname: 'Jefinho', cpf: '52998224725', phone: '44999990001' },
  { name: 'ADEMIR FERREIRA DE PÁDUA', nickname: 'GORDINHO', cpf: '11144477735', phone: '44999990002' },
  { name: 'maria aparecida dos santos', nickname: null, cpf: '39053344705', phone: '44999990003' },
]

function pessoas(n: number): EtiquetaParticipant[] {
  return Array.from({ length: n }, (_, i) => ({
    name: `PESSOA DE TESTE ${String(i + 1).padStart(2, '0')}`,
    nickname: i % 3 === 0 ? null : `APELIDO ${i + 1}`,
  }))
}

const render = (participants: EtiquetaParticipant[], c = curso) => <EtiquetasDocument course={c} participants={participants} />

describe('etiquetas pdf', { timeout: 30_000 }, () => {
  it('a folha: 2 colunas × 11 linhas de 99 × 25,4 mm, dentro do A4 e centrada', () => {
    expect(ETIQUETAS_POR_FOLHA).toBe(22)
    const F = FOLHA_DE_ETIQUETAS
    // As medidas fecham o A4 (210 × 297 mm), com as mesmas margens dos dois lados.
    expect(2 * F.margemDaEsquerda + F.colunas * F.largura + (F.colunas - 1) * F.espacoEntreColunas).toBeCloseTo(210, 5)
    expect(2 * F.margemDeCima + F.linhas * F.altura + (F.linhas - 1) * F.espacoEntreLinhas).toBeCloseTo(297, 5)
    const mm = (pt: number) => pt / (72 / 25.4)
    const primeira = posicaoDaEtiqueta(0)
    expect(mm(primeira.left)).toBeCloseTo(4.75, 5)
    expect(mm(primeira.top)).toBeCloseTo(8.8, 5)
    expect(mm(primeira.width)).toBeCloseTo(99, 5)
    expect(mm(primeira.height)).toBeCloseTo(25.4, 5)
    // Da esquerda para a direita, linha por linha.
    expect(mm(posicaoDaEtiqueta(1).left)).toBeCloseTo(4.75 + 99 + 2.5, 5)
    expect(posicaoDaEtiqueta(1).top).toBe(primeira.top)
    expect(mm(posicaoDaEtiqueta(2).top)).toBeCloseTo(8.8 + 25.4, 5)
    const ultima = posicaoDaEtiqueta(21)
    expect(mm(ultima.left + ultima.width)).toBeCloseTo(210 - 4.75, 5)
    expect(mm(ultima.top + ultima.height)).toBeCloseTo(297 - 8.8, 5)
  })

  it.each([[1, 1], [22, 1], [23, 2], [45, 3]])('%i pessoa(s): %i folha(s) A4, 22 por folha', async (n, folhas) => {
    const lista = pessoas(n)
    const buf = await renderToBuffer(render(lista))
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pageCount(buf)).toBe(folhas)
    // Toda folha é A4 de verdade (sem `wrap={false}`, que deixaria a altura 0).
    expect(tamanhosDasFolhas(buf)).toEqual(Array(folhas).fill('595x842'))
    expect(folhasDasEtiquetas(lista).map(f => f.length)).toEqual(
      Array.from({ length: folhas }, (_, i) => Math.min(22, n - i * 22)),
    )
    // Uma etiqueta por pessoa, cada uma com o curso embaixo.
    const linhas = await linhasDoPdf(buf)
    expect(linhas.filter(l => l === 'HORTA ORGÂNICA')).toHaveLength(n)
    await save(`etiquetas-${n}.pdf`, render(lista))
  })

  it('o apelido em maiúsculas; sem apelido, o primeiro nome; o curso embaixo', async () => {
    const buf = await renderToBuffer(render(poucos))
    await save('etiquetas-poucos.pdf', render(poucos))
    const linhas = await linhasDoPdf(buf)
    // Em ordem alfabética do nome: ADEMIR, JEFERSON, maria.
    expect(linhas).toEqual(['GORDINHO', 'HORTA ORGÂNICA', 'JEFINHO', 'HORTA ORGÂNICA', 'MARIA', 'HORTA ORGÂNICA'])
  })

  it('nada de CPF, telefone nem o nome completo', async () => {
    const texto = corrido(await linhasDoPdf(await renderToBuffer(render(poucos))))
    for (const p of poucos) {
      expect(texto).not.toContain(p.cpf)
      expect(texto).not.toContain(p.cpf.slice(-4))
      expect(texto).not.toContain(p.phone.slice(-4))
    }
    expect(texto).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/)
    expect(texto).not.toContain('TAVARES')
    expect(texto).not.toContain('CPF')
  })

  it('apelido comprido encolhe para caber numa linha da etiqueta', async () => {
    const longo = 'MARIA APARECIDA DA CONCEIÇÃO'
    const t = tamanhoQueCabe(longo, LARGURA_DO_TEXTO_DA_ETIQUETA, TAMANHOS_DA_ETIQUETA.apelido)
    expect(t).toBeLessThan(TAMANHOS_DA_ETIQUETA.apelido.max)
    expect(larguraDoTexto(longo, t)).toBeLessThanOrEqual(LARGURA_DO_TEXTO_DA_ETIQUETA)
    expect(tamanhoQueCabe('ZÉ', LARGURA_DO_TEXTO_DA_ETIQUETA, TAMANHOS_DA_ETIQUETA.apelido)).toBe(TAMANHOS_DA_ETIQUETA.apelido.max)
    const lista = [{ name: 'X', nickname: longo }, { name: 'Y', nickname: 'WWWWWWWWWWWWWWW' }]
    const c = { title: 'Programa de Gestão de Propriedades Rurais e Liderança para Jovens do Campo' }
    const buf = await renderToBuffer(render(lista, c))
    await save('etiquetas-longas.pdf', render(lista, c))
    const linhas = await linhasDoPdf(buf)
    // Cada apelido sai numa linha só.
    expect(linhas).toContain(longo)
    expect(linhas).toContain('WWWWWWWWWWWWWWW')
    expect(pageCount(buf)).toBe(1)
  })

  it('sem ninguém: uma folha em branco', async () => {
    const buf = await renderToBuffer(render([]))
    expect(pageCount(buf)).toBe(1)
    expect(await linhasDoPdf(buf)).toEqual([])
  })

  it('o nome do arquivo', () => {
    expect(nomeDoArquivoEtiquetas('Horta Orgânica — Turma 2')).toBe('etiquetas-horta-organica-turma-2.pdf')
  })
})
