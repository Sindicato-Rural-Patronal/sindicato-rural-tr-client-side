// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToBuffer, renderToFile } from '@react-pdf/renderer'
import {
  CrachasDocument, apelidoDoCracha, folhasDosCrachas, larguraDoTexto, nomeDoArquivoCrachas, tamanhoQueCabe,
  LARGURA_DO_TEXTO, TAMANHOS_DO_CRACHA, type CrachaParticipant,
} from '@/lib/crachas-pdf'

// Crachás dos inscritos do curso (SR-189), com dados inventados.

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

const curso = { title: 'Liderança Rural' }

// O que a aba recebe da API traz CPF e telefone; o crachá não pode mostrar nenhum dos dois.
// (Objetos de um tipo mais largo: o crachá só lê nome e apelido.)
type InscritoDaApi = CrachaParticipant & { cpf: string; phone: string }
const poucos: InscritoDaApi[] = [
  { name: 'JEFERSON DA SILVA TAVARES', nickname: 'Jefinho', cpf: '52998224725', phone: '44999990001' },
  { name: 'ADEMIR FERREIRA DE PÁDUA', nickname: 'GORDINHO', cpf: '11144477735', phone: '44999990002' },
  { name: 'MARIA APARECIDA DOS SANTOS', nickname: null, cpf: '39053344705', phone: '44999990003' },
]

const NOMES = ['ADRIANA', 'BEATRIZ', 'CARLOS', 'DANIEL', 'EDUARDA', 'FERNANDO', 'GABRIELA', 'HELENA', 'IVAN', 'JULIANA']
function pessoas(n: number): CrachaParticipant[] {
  return Array.from({ length: n }, (_, i) => ({
    name: `${NOMES[i % NOMES.length]} PESSOA DE TESTE ${String(i + 1).padStart(2, '0')}`,
    nickname: i % 3 === 0 ? null : `APELIDO ${i + 1}`,
  }))
}

const render = (participants: CrachaParticipant[], c = curso) => <CrachasDocument course={c} participants={participants} />

describe('crachás pdf', { timeout: 30_000 }, () => {
  it.each([[1, 1], [4, 1], [5, 2], [9, 3]])('%i pessoa(s): %i folha(s), 4 crachás por folha', async (n, folhas) => {
    const lista = pessoas(n)
    const doc = render(lista)
    const buf = await renderToBuffer(doc)
    expect(buf.subarray(0, 4).toString()).toBe('%PDF')
    expect(pageCount(buf)).toBe(folhas)
    // Toda folha é A4 em pé (com os crachás em posição absoluta, ela já saiu com altura 0).
    expect(tamanhosDasFolhas(buf)).toEqual(Array(folhas).fill('595x842'))
    // Um crachá por pessoa: a faixa do Sindicato e o curso uma vez em cada.
    const linhas = await linhasDoPdf(buf)
    expect(linhas.filter(l => l === 'SINDICATO RURAL')).toHaveLength(n)
    expect(linhas.filter(l => l === 'LIDERANÇA RURAL')).toHaveLength(n)
    expect(folhasDosCrachas(lista).map(f => f.length)).toEqual(
      Array.from({ length: folhas }, (_, i) => Math.min(4, n - i * 4)),
    )
  })

  it('o apelido grande e, sem ele, o primeiro nome; o nome completo e o curso em maiúsculas', async () => {
    const doc = render(poucos)
    const buf = await renderToBuffer(doc)
    await save('crachas-poucos.pdf', doc)
    const linhas = await linhasDoPdf(buf)
    expect(linhas).toContain('JEFINHO')
    expect(linhas).toContain('GORDINHO')
    // Maria não tem apelido: o primeiro nome.
    expect(linhas).toContain('MARIA')
    expect(linhas).toContain('JEFERSON DA SILVA TAVARES')
    expect(linhas).toContain('ADEMIR FERREIRA DE PÁDUA')
    expect(linhas).toContain('LIDERANÇA RURAL')
    expect(corrido(linhas)).toContain('SINDICATO RURAL DE TERRA ROXA')
  })

  it('em ordem alfabética, como a lista de presença', async () => {
    const linhas = await linhasDoPdf(await renderToBuffer(render(poucos)))
    const nomes = linhas.filter(l => poucos.some(p => p.name === l))
    expect(nomes).toEqual(['ADEMIR FERREIRA DE PÁDUA', 'JEFERSON DA SILVA TAVARES', 'MARIA APARECIDA DOS SANTOS'])
  })

  it('sem CPF e sem telefone, com ou sem máscara', async () => {
    const texto = corrido(await linhasDoPdf(await renderToBuffer(render(poucos))))
    expect(texto).not.toMatch(/CPF|Telefone/i)
    for (const p of poucos) {
      expect(texto).not.toContain(p.cpf)
      expect(texto).not.toContain(`${p.cpf.slice(0, 3)}.${p.cpf.slice(3, 6)}.${p.cpf.slice(6, 9)}-${p.cpf.slice(9)}`)
      expect(texto).not.toContain(p.phone)
      expect(texto).not.toContain(p.phone.slice(-4))
    }
  })

  it('apelido longo: a letra encolhe e ele cabe numa linha só', async () => {
    const longo = 'MARIA APARECIDA'
    const tamanho = tamanhoQueCabe(longo, LARGURA_DO_TEXTO, TAMANHOS_DO_CRACHA.apelido)
    expect(tamanho).toBeLessThan(TAMANHOS_DO_CRACHA.apelido.max)
    expect(larguraDoTexto(longo, tamanho)).toBeLessThanOrEqual(LARGURA_DO_TEXTO)
    // Uma palavra só, larga, não tem onde quebrar: encolhe até caber.
    const largo = 'WWWWWWWWWWWWWWW'
    expect(larguraDoTexto(largo, tamanhoQueCabe(largo, LARGURA_DO_TEXTO, TAMANHOS_DO_CRACHA.apelido))).toBeLessThanOrEqual(LARGURA_DO_TEXTO)
    // Apelido curto fica no tamanho máximo.
    expect(tamanhoQueCabe('ZÉ', LARGURA_DO_TEXTO, TAMANHOS_DO_CRACHA.apelido)).toBe(TAMANHOS_DO_CRACHA.apelido.max)

    const muitos = [
      ...pessoas(7),
      { name: 'MARIA APARECIDA DE SOUZA', nickname: longo },
      { name: 'JOSÉ ANTÔNIO DE ALBUQUERQUE CAVALCANTI FERREIRA DOS SANTOS NETO', nickname: 'WWWWWWWWWWWWWWW' },
    ]
    const doc = render(muitos, { title: 'Programa de Formação Profissional Rural em Olericultura Orgânica — Turma 2' })
    const buf = await renderToBuffer(doc)
    await save('crachas-muitos.pdf', doc)
    expect(pageCount(buf)).toBe(3)
    const linhas = await linhasDoPdf(buf)
    // O apelido inteiro num trecho só = uma linha desenhada.
    expect(linhas).toContain(longo)
    expect(linhas).toContain('WWWWWWWWWWWWWWW')
  })

  it('apelidoDoCracha: o apelido sem espaços sobrando ou o primeiro nome, em maiúsculas', () => {
    expect(apelidoDoCracha({ name: 'Ana Souza', nickname: '  zé  da   roça ' })).toBe('ZÉ DA ROÇA')
    expect(apelidoDoCracha({ name: 'João da Silva', nickname: null })).toBe('JOÃO')
    expect(apelidoDoCracha({ name: '  JOÃO DA SILVA', nickname: '   ' })).toBe('JOÃO')
    expect(apelidoDoCracha({ name: 'BRUNO LIMA' })).toBe('BRUNO')
  })

  it('sem ninguém: uma folha só, sem crachá', async () => {
    const buf = await renderToBuffer(render([]))
    expect(pageCount(buf)).toBe(1)
    expect(await linhasDoPdf(buf)).toEqual([])
  })

  it('o nome do arquivo leva o curso', () => {
    expect(nomeDoArquivoCrachas('Liderança Rural — Turma 2')).toBe('crachas-lideranca-rural-turma-2.pdf')
  })
})
