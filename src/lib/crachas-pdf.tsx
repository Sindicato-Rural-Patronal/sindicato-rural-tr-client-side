import { Document, Page, View, Text, Image, StyleSheet, pdf } from '@react-pdf/renderer'
import { SINDICATO_EMBLEMA_PNG } from '@/lib/unimed-pdf-assets'
import { sortByName } from '@/utils/course-attendance'
import { fileSlug, saveBlob } from '@/utils/download'

// Crachás dos inscritos do curso (SR-189): o sistema antigo imprimia e o novo não
// tinha. A4 em pé com 4 crachás de 10,5 × 14,85 cm (A6, 2 × 2), com linhas
// tracejadas de corte entre eles. Cada crachá: a faixa verde do Sindicato no topo
// e, embaixo, o apelido em letra enorme, o nome completo e o nome do curso.
//
// Sem CPF e sem telefone: o crachá fica à mostra no peito.
//
// A faixa do sistema antigo tinha também os logos do SENAR e da FAEP. O Sindicato
// ainda não mandou esses arquivos: eles entram na `Faixa`, ao lado do emblema,
// quando chegarem (não desenhe nem invente os logos).
//
// Cada folha é um `<Page>` com as quatro posições fixas (nada de `fixed` nem de
// `render`): a armadilha do react-pdf dos blocos que se repetem com alturas
// diferentes (ver o termo de uso de imagem) não se aplica aqui.

export const CRACHA_TEXTOS = {
  /** O nome do documento (dados do PDF). */
  nome: 'Crachás',
  /** A faixa verde do topo, em duas linhas ao lado do emblema. */
  sindicato: ['SINDICATO RURAL', 'DE TERRA ROXA'],
  autor: 'Sindicato Rural de Terra Roxa',
} as const

/** O verde da marca (`--brand` de index.css, oklch(0.44 0.11 150)) em hex, que o react-pdf entende. */
export const VERDE_DA_MARCA = '#15632f'

export const CRACHAS_POR_FOLHA = 4

export type CrachaCourse = { title: string }

/** Só o que o crachá mostra: nada de CPF nem telefone. */
export type CrachaParticipant = {
  name: string
  /** O apelido do cadastro; sem ele, o crachá usa o primeiro nome. */
  nickname?: string | null
}

// Medidas em pontos (1 pt = 1/72 pol.). O A4 dividido em 2 × 2 dá quatro A6.
const A4 = { largura: 595.28, altura: 841.89 }
const CELULA = { largura: A4.largura / 2, altura: A4.altura / 2 }
/**
 * O branco entre a linha de corte e o crachá (5,3 mm): as impressoras não imprimem
 * nos 4 ou 5 mm da borda do papel, e sem ele a faixa verde dos crachás de cima e dos
 * lados sairia cortada, diferente dos outros.
 */
const MARGEM = 15
const CARTAO = { largura: CELULA.largura - 2 * MARGEM, altura: CELULA.altura - 2 * MARGEM }
/** A faixa verde: uns 30% da altura, como no crachá do sistema antigo. */
const FAIXA_ALTURA = Math.round(CARTAO.altura * 0.3)
const CORPO_PADDING_X = 14
/** A largura que o texto do corpo tem para caber (pt). */
export const LARGURA_DO_TEXTO = CARTAO.largura - 2 * CORPO_PADDING_X

/**
 * Tamanhos da letra (pt): o maior e o menor, e em quantas linhas o texto deve caber.
 * O apelido encolhe para caber numa linha só; o nome e o curso, em duas.
 */
export const TAMANHOS_DO_CRACHA = {
  // O mínimo é baixo porque apelido de uma palavra só não tem onde quebrar: no mínimo
  // ainda cabem uns 18 "M" (com 18 pt, 15 "W" já passavam da borda do crachá).
  apelido: { max: 64, min: 12, linhas: 1 },
  nome: { max: 14, min: 8, linhas: 2 },
  curso: { max: 12, min: 7.5, linhas: 2 },
} as const

// Larguras da Helvetica-Bold (a letra do crachá), em milésimos do tamanho da letra,
// da tabela AFM padrão do PDF. O texto do crachá é todo em maiúsculas, e o acento
// não muda a largura da letra ("Ã" = "A"). O que não está aqui conta como a letra
// mais larga comum (722), para sobrar espaço e não faltar.
const LARGURA_HELVETICA_BOLD: Record<string, number> = {
  A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556, K: 722, L: 611, M: 833,
  N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  0: 556, 1: 556, 2: 556, 3: 556, 4: 556, 5: 556, 6: 556, 7: 556, 8: 556, 9: 556,
  ' ': 278, '-': 333, '.': 278, ',': 278, ':': 333, ';': 333, "'": 238, '’': 278, '/': 278, '(': 333, ')': 333,
  '!': 333, '?': 611, '&': 722, '+': 584, 'º': 365, 'ª': 370, '–': 556, '—': 1000,
}
const LARGURA_PADRAO = 722

/** A largura do texto em Helvetica-Bold, em pt, no tamanho de letra dado. */
export function larguraDoTexto(texto: string, tamanho: number): number {
  const semAcento = texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
  let soma = 0
  for (const c of semAcento) soma += LARGURA_HELVETICA_BOLD[c] ?? LARGURA_PADRAO
  return (soma / 1000) * tamanho
}

/**
 * O maior tamanho de letra (de meio em meio ponto, entre `min` e `max`) em que o
 * texto cabe na largura, em `linhas` linhas. Numa linha só sobram 8% de folga (o apelido
 * não encosta na borda do crachá); com
 * mais de uma, a quebra entre palavras desperdiça o fim de cada linha, e conta só 85%.
 */
export function tamanhoQueCabe(
  texto: string,
  largura: number,
  { max, min, linhas = 1 }: { max: number; min: number; linhas?: number },
): number {
  const porPonto = larguraDoTexto(texto, 1)
  if (porPonto === 0) return max
  const disponivel = linhas === 1 ? largura * 0.92 : largura * linhas * 0.85
  const cabe = Math.floor((disponivel / porPonto) * 2) / 2
  return Math.max(min, Math.min(max, cabe))
}

const emMaiusculas = (texto: string) => texto.replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR')

/** O nome grande do crachá: o apelido ou, sem ele, o primeiro nome. Em maiúsculas. */
export function apelidoDoCracha(p: CrachaParticipant): string {
  const apelido = emMaiusculas(p.nickname ?? '')
  return apelido || emMaiusculas(p.name).split(' ')[0]
}

/** As pessoas em ordem alfabética (como a lista de presença e o termo), 4 por folha. */
export function folhasDosCrachas(participants: CrachaParticipant[]): CrachaParticipant[][] {
  const ordem = sortByName(participants)
  const folhas: CrachaParticipant[][] = []
  for (let i = 0; i < ordem.length; i += CRACHAS_POR_FOLHA) folhas.push(ordem.slice(i, i + CRACHAS_POR_FOLHA))
  return folhas
}

/** "crachas-<curso>.pdf" */
export function nomeDoArquivoCrachas(courseTitle: string): string {
  return `${fileSlug(`crachas-${courseTitle}`, Infinity)}.pdf`
}

// Palavra não é quebrada no meio (a hifenização padrão é a do inglês). Vai em cada
// <Text>, não no `Font.registerHyphenationCallback` global, que mudaria os outros PDFs.
const semHifen = (palavra: string) => [palavra]

const CINZA_DO_CORTE = '#9a9a9a'

const styles = StyleSheet.create({
  folha: { fontFamily: 'Helvetica', color: '#111' },
  celula: { position: 'absolute', width: CELULA.largura, height: CELULA.altura, padding: MARGEM },
  cartao: {
    width: CARTAO.largura,
    height: CARTAO.altura,
    borderWidth: 0.75,
    borderColor: '#c4c4c4',
    borderRadius: 6,
  },

  // A faixa verde: o emblema e o nome do Sindicato, em branco.
  faixa: {
    height: FAIXA_ALTURA,
    backgroundColor: VERDE_DA_MARCA,
    borderTopLeftRadius: 5.5,
    borderTopRightRadius: 5.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  emblema: { width: 62, height: 62, marginRight: 10 },
  faixaTexto: { fontFamily: 'Helvetica-Bold', fontSize: 15, lineHeight: 1.15, color: '#ffffff' },

  // O corpo: branco, tudo centralizado e espalhado pela altura, como no crachá antigo.
  corpo: { flex: 1, paddingHorizontal: CORPO_PADDING_X, paddingVertical: 14, justifyContent: 'space-around' },
  apelido: { fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.05, color: '#111' },
  linhaPontilhada: { alignSelf: 'center', width: '78%', borderBottomWidth: 1.2, borderStyle: 'dotted', borderColor: '#555' },
  nome: { fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.2, color: '#222' },
  linhaContinua: { alignSelf: 'center', width: '78%', borderBottomWidth: 0.8, borderColor: '#555' },
  curso: { fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.2, color: VERDE_DA_MARCA },

  // As linhas de corte entre os crachás: uma no meio da largura, outra no meio da altura.
  corteVertical: {
    position: 'absolute', left: CELULA.largura - 0.3, top: 0, width: 0.6, height: A4.altura,
    borderLeftWidth: 0.6, borderStyle: 'dashed', borderColor: CINZA_DO_CORTE,
  },
  corteHorizontal: {
    position: 'absolute', left: 0, top: CELULA.altura - 0.3, width: A4.largura, height: 0.6,
    borderTopWidth: 0.6, borderStyle: 'dashed', borderColor: CINZA_DO_CORTE,
  },
})

/** A faixa do topo. Os logos do SENAR e da FAEP entram aqui quando o Sindicato mandar os arquivos. */
function Faixa() {
  return (
    <View style={styles.faixa}>
      <Image src={SINDICATO_EMBLEMA_PNG} style={styles.emblema} />
      <View>
        {CRACHA_TEXTOS.sindicato.map(linha => <Text key={linha} style={styles.faixaTexto}>{linha}</Text>)}
      </View>
    </View>
  )
}

function Cracha({ pessoa, curso }: { pessoa: CrachaParticipant; curso: string }) {
  const apelido = apelidoDoCracha(pessoa)
  const nome = emMaiusculas(pessoa.name)
  const T = TAMANHOS_DO_CRACHA
  return (
    <View style={styles.cartao}>
      <Faixa />
      <View style={styles.corpo}>
        <Text style={[styles.apelido, { fontSize: tamanhoQueCabe(apelido, LARGURA_DO_TEXTO, T.apelido) }]} hyphenationCallback={semHifen}>
          {apelido}
        </Text>
        <View style={styles.linhaPontilhada} />
        <Text style={[styles.nome, { fontSize: tamanhoQueCabe(nome, LARGURA_DO_TEXTO, T.nome) }]} hyphenationCallback={semHifen}>
          {nome}
        </Text>
        <View style={styles.linhaContinua} />
        <Text style={[styles.curso, { fontSize: tamanhoQueCabe(curso, LARGURA_DO_TEXTO, T.curso) }]} hyphenationCallback={semHifen}>
          {curso}
        </Text>
      </View>
    </View>
  )
}

/** Os crachás do curso: 4 por folha, em ordem alfabética. Sem ninguém, uma folha só com as linhas de corte. */
export function CrachasDocument({ course, participants }: {
  course: CrachaCourse
  participants: CrachaParticipant[]
}) {
  const curso = emMaiusculas(course.title)
  const folhas = folhasDosCrachas(participants)
  return (
    <Document title={`${CRACHA_TEXTOS.nome} - ${course.title}`} author={CRACHA_TEXTOS.autor}>
      {(folhas.length > 0 ? folhas : [[]]).map((folha, i) => (
        // Sem `wrap={false}`: com ele, o react-pdf mede a folha pela altura do conteúdo, que
        // aqui é toda em posição absoluta, e a folha saía com altura 0 (MediaBox 595 × 0).
        <Page key={i} size="A4" style={styles.folha}>
          <View style={styles.corteVertical} />
          <View style={styles.corteHorizontal} />
          {folha.map((pessoa, j) => (
            <View
              key={j}
              style={[styles.celula, { left: (j % 2) * CELULA.largura, top: Math.floor(j / 2) * CELULA.altura }]}
            >
              <Cracha pessoa={pessoa} curso={curso} />
            </View>
          ))}
        </Page>
      ))}
    </Document>
  )
}

/** Gera os crachás e baixa o PDF ("crachas-<curso>.pdf"). */
export async function downloadCrachasPdf(course: CrachaCourse, participants: CrachaParticipant[]) {
  const blob = await pdf(<CrachasDocument course={course} participants={participants} />).toBlob()
  saveBlob(blob, nomeDoArquivoCrachas(course.title))
}
