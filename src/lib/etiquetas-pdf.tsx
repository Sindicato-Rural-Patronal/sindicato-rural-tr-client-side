import { Document, Page, View, Text, StyleSheet, pdf } from '@react-pdf/renderer'
import { apelidoDoCracha, tamanhoQueCabe, VERDE_DA_MARCA, type CrachaParticipant } from '@/lib/crachas-pdf'
import { sortByName } from '@/utils/course-attendance'
import { fileSlug, saveBlob } from '@/utils/download'

// Etiquetas dos inscritos do curso (SR-194), como o `print.php` do sistema antigo:
// uma folha A4 de etiquetas adesivas com 22 (2 colunas × 11 linhas), cada uma com o
// apelido em letra grande (sem apelido, o primeiro nome) e o nome do curso pequeno
// embaixo, centralizados e sem borda. Sem CPF nem telefone.
//
// O apelido, o tamanho que cabe e a ordem alfabética são os dos crachás (SR-189).

/**
 * A FOLHA DE ETIQUETAS, em milímetros: A4 com 2 colunas × 11 linhas, etiqueta de
 * 99,0 × 25,4 mm (1 polegada de altura, a altura das etiquetas de endereço comuns),
 * 8,8 mm de margem em cima e embaixo, 4,75 mm nas laterais e 2,5 mm entre as colunas:
 * 4,75 + 99 + 2,5 + 99 + 4,75 = 210 mm e 8,8 + 11 × 25,4 + 8,8 = 297 mm.
 *
 * NÃO é a medida conferida de um modelo comercial. A Pimaco 6181, citada no pedido, é
 * de papel Carta (20 por folha, 25,4 × 101,6 mm), e não achei a ficha de um modelo A4
 * com 22 por folha para conferir. Quando o Sindicato disser o código da caixa que usa,
 * acerte SÓ estes números (o resto se ajusta) e confira imprimindo numa folha comum,
 * contra a luz, por cima de uma folha de etiquetas.
 */
export const FOLHA_DE_ETIQUETAS = {
  colunas: 2,
  linhas: 11,
  largura: 99.0,
  altura: 25.4,
  margemDeCima: 8.8,
  margemDaEsquerda: 4.75,
  espacoEntreColunas: 2.5,
  espacoEntreLinhas: 0,
} as const

export const ETIQUETAS_POR_FOLHA = FOLHA_DE_ETIQUETAS.colunas * FOLHA_DE_ETIQUETAS.linhas

export type EtiquetaCourse = { title: string }
/** Só o que a etiqueta mostra: nada de CPF nem telefone. */
export type EtiquetaParticipant = CrachaParticipant

const MM = 72 / 25.4
const pt = (mm: number) => mm * MM

/** Onde fica a etiqueta `i` da folha (0 a 21), em pt: da esquerda para a direita, linha por linha. */
export function posicaoDaEtiqueta(i: number): { left: number; top: number; width: number; height: number } {
  const F = FOLHA_DE_ETIQUETAS
  const coluna = i % F.colunas
  const linha = Math.floor(i / F.colunas)
  return {
    left: pt(F.margemDaEsquerda + coluna * (F.largura + F.espacoEntreColunas)),
    top: pt(F.margemDeCima + linha * (F.altura + F.espacoEntreLinhas)),
    width: pt(F.largura),
    height: pt(F.altura),
  }
}

const PADDING_X = 8
const PADDING_Y = 4
/** A largura que o texto tem dentro da etiqueta (pt). */
export const LARGURA_DO_TEXTO_DA_ETIQUETA = pt(FOLHA_DE_ETIQUETAS.largura) - 2 * PADDING_X

/** Tamanhos da letra (pt): o apelido encolhe para caber numa linha; o curso, em duas. */
export const TAMANHOS_DA_ETIQUETA = {
  apelido: { max: 26, min: 9, linhas: 1 },
  curso: { max: 8, min: 6, linhas: 2 },
} as const

/** As pessoas em ordem alfabética, 22 por folha. */
export function folhasDasEtiquetas(participants: EtiquetaParticipant[]): EtiquetaParticipant[][] {
  const ordem = sortByName(participants)
  const folhas: EtiquetaParticipant[][] = []
  for (let i = 0; i < ordem.length; i += ETIQUETAS_POR_FOLHA) folhas.push(ordem.slice(i, i + ETIQUETAS_POR_FOLHA))
  return folhas
}

/** "etiquetas-<curso>.pdf" */
export function nomeDoArquivoEtiquetas(courseTitle: string): string {
  return `${fileSlug(`etiquetas-${courseTitle}`, Infinity)}.pdf`
}

const semHifen = (palavra: string) => [palavra]

const styles = StyleSheet.create({
  folha: { fontFamily: 'Helvetica', color: '#111' },
  etiqueta: {
    position: 'absolute',
    paddingHorizontal: PADDING_X,
    paddingVertical: PADDING_Y,
    justifyContent: 'center',
  },
  apelido: { fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.05 },
  curso: { fontFamily: 'Helvetica-Bold', textAlign: 'center', lineHeight: 1.15, color: VERDE_DA_MARCA, marginTop: 3 },
})

/** As etiquetas do curso: 22 por folha, em ordem alfabética. Sem ninguém, uma folha em branco. */
export function EtiquetasDocument({ course, participants }: {
  course: EtiquetaCourse
  participants: EtiquetaParticipant[]
}) {
  const curso = course.title.replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR')
  const tamanhoDoCurso = tamanhoQueCabe(curso, LARGURA_DO_TEXTO_DA_ETIQUETA, TAMANHOS_DA_ETIQUETA.curso)
  const folhas = folhasDasEtiquetas(participants)
  return (
    <Document title={`Etiquetas - ${course.title}`} author="Sindicato Rural de Terra Roxa">
      {(folhas.length > 0 ? folhas : [[]]).map((folha, i) => (
        // Sem `wrap={false}`: com o conteúdo todo em posição absoluta, a folha sairia com altura 0.
        <Page key={i} size="A4" style={styles.folha}>
          {folha.map((pessoa, j) => {
            const apelido = apelidoDoCracha(pessoa)
            return (
              <View key={j} style={[styles.etiqueta, posicaoDaEtiqueta(j)]}>
                <Text
                  style={[styles.apelido, { fontSize: tamanhoQueCabe(apelido, LARGURA_DO_TEXTO_DA_ETIQUETA, TAMANHOS_DA_ETIQUETA.apelido) }]}
                  hyphenationCallback={semHifen}
                >
                  {apelido}
                </Text>
                <Text style={[styles.curso, { fontSize: tamanhoDoCurso }]} hyphenationCallback={semHifen}>{curso}</Text>
              </View>
            )
          })}
        </Page>
      ))}
    </Document>
  )
}

/** Gera as etiquetas e baixa o PDF ("etiquetas-<curso>.pdf"). */
export async function downloadEtiquetasPdf(course: EtiquetaCourse, participants: EtiquetaParticipant[]) {
  const blob = await pdf(<EtiquetasDocument course={course} participants={participants} />).toBlob()
  saveBlob(blob, nomeDoArquivoEtiquetas(course.title))
}
