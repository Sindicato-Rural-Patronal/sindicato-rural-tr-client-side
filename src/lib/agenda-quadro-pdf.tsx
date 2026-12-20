import { Document, Page, View, Text, StyleSheet, pdf } from '@react-pdf/renderer'
import { saveBlob, fileSlug } from '@/utils/download'
import { formatDateBr } from '@/lib/agenda'
import { brasiliaToday } from '@/lib/brasilia-time'
import { larguraDaPalavra, quebraDaColuna } from '@/lib/relatorio-pdf'
import {
  periodoDoQuadro, quadroFileName, type QuadroDaSemana, type QuadroHorario, type QuadroLinha,
} from '@/lib/agenda-quadro'

// Quadro da semana em PDF (Imprimir › Quadro da semana, SR-207): A4 deitada,
// salas × dias, para os funcionários saberem onde organizar as salas. O
// cabeçalho, as cores e o rodapé são os da lista detalhada (agenda-pdf.tsx).
// Cada sala é um bloco que não se parte: se não couber, a folha quebra entre
// salas, e a linha dos dias se repete no alto da folha seguinte. A sala que
// sozinha passa de uma folha (dezenas de horários num dia) vira duas linhas ou
// mais, "SALA 1" e "SALA 1 (continuação)", cada uma inteira numa folha: um
// bloco que não se parte e não cabe na folha sai com o texto encavalado.

const C = {
  brand: '#1f6e3d',
  border: '#d4d4d8',
  line: '#a1a1aa',
  muted: '#6b7280',
  text: '#111827',
  head: '#f3f4f6',
}

/** A folha (A4 deitada) e as margens, em pt. */
const FOLHA = 841.89
const ALTURA_DA_FOLHA = 595.28
const MARGEM = 28
const MARGEM_DE_BAIXO = 40
/** A linha dos dias (respiro, dia da semana, data e as linhas de cima e de baixo). */
const ALTURA_DOS_DIAS = 36
/**
 * A altura máxima de uma linha do quadro: o que sobra numa folha depois da linha
 * dos dias, com folga, porque a altura é estimada (pelas larguras da Helvetica).
 */
export const ALTURA_MAXIMA_DA_LINHA = Math.floor(ALTURA_DA_FOLHA - MARGEM - MARGEM_DE_BAIXO - ALTURA_DOS_DIAS) - 40
/** Largura da coluna das salas; os sete dias dividem o resto por igual. */
const COLUNA_DA_SALA = 104
const RESPIRO_DA_SALA = 5
const RESPIRO_DO_DIA = 4
/** Quanto de texto cabe em cada coluna (a largura menos o respiro e as linhas). */
const TEXTO_DA_SALA = COLUNA_DA_SALA - 2 * RESPIRO_DA_SALA - 2
const TEXTO_DO_DIA = (FOLHA - 2 * MARGEM - COLUNA_DA_SALA) / 7 - 2 * RESPIRO_DO_DIA - 1

/** Tamanhos das letras (o quadro vai para o mural: um pouco maior que a lista). */
const T = { hora: 9, titulo: 8.5, lugar: 7.5, sala: 10 }
/** Altura da linha de texto (a mesma em todo o quadro) e os espaços de cada horário. */
const ENTRELINHA = 1.2
const RESPIRO_DA_LINHA = 5
const ESPACO_ENTRE_HORARIOS = 6

// A palavra que cabe na coluna nunca é hifenizada ("con-venção"); só a que não cabe.
const quebraDoTitulo = quebraDaColuna(TEXTO_DO_DIA, T.titulo)
const quebraDoLugar = quebraDaColuna(TEXTO_DO_DIA, T.lugar)
const quebraDaSala = quebraDaColuna(TEXTO_DA_SALA, T.sala, true)

const styles = StyleSheet.create({
  page: { paddingTop: MARGEM, paddingBottom: MARGEM_DE_BAIXO, paddingHorizontal: MARGEM, fontFamily: 'Helvetica', color: C.text, fontSize: 8 },
  header: { borderBottomWidth: 2, borderColor: C.brand, paddingBottom: 8, marginBottom: 10 },
  brand: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: C.brand },
  h1: { fontSize: 16, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  period: { fontSize: 9, color: C.muted, marginTop: 2 },
  // Tabela: a borda de fora fica com as células (esquerda e direita) e as linhas (embaixo).
  headRow: { flexDirection: 'row', backgroundColor: C.head, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  row: { flexDirection: 'row', borderBottomWidth: 0.75, borderColor: C.line, minHeight: 34 },
  roomCell: {
    // flexBasis e não só width: numa linha de tabela, a célula fixa com `flex: 0` sai com largura 0 (SR-195).
    width: COLUNA_DA_SALA, flexGrow: 0, flexShrink: 0, flexBasis: COLUNA_DA_SALA, paddingVertical: RESPIRO_DA_LINHA, paddingHorizontal: RESPIRO_DA_SALA,
    borderLeftWidth: 1, borderRightWidth: 0.75, borderColor: C.line,
  },
  dayCell: {
    flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingVertical: RESPIRO_DA_LINHA, paddingHorizontal: RESPIRO_DO_DIA,
    borderRightWidth: 0.5, borderColor: C.border,
  },
  lastCell: { borderRightWidth: 1, borderColor: C.line },
  headLabel: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: C.muted },
  weekday: { fontSize: 10, fontFamily: 'Helvetica-Bold' },
  date: { fontSize: 8.5, color: C.muted, marginTop: 1 },
  roomName: { fontSize: T.sala, fontFamily: 'Helvetica-Bold', lineHeight: ENTRELINHA },
  outsideName: { fontSize: T.sala, fontFamily: 'Helvetica-Bold', color: C.muted, lineHeight: ENTRELINHA },
  continuation: { fontSize: 7.5, color: C.muted, marginTop: 1, lineHeight: ENTRELINHA },
  entry: { marginBottom: ESPACO_ENTRE_HORARIOS },
  time: { fontSize: T.hora, fontFamily: 'Helvetica-Bold', color: C.brand, lineHeight: ENTRELINHA },
  title: { fontSize: T.titulo, marginTop: 1, lineHeight: ENTRELINHA },
  place: { fontSize: T.lugar, color: C.muted, marginTop: 1, lineHeight: ENTRELINHA },
  empty: { fontSize: 9, color: C.muted, paddingVertical: 8 },
  foot: { position: 'absolute', bottom: 18, left: MARGEM, right: MARGEM, fontSize: 7, color: C.muted, flexDirection: 'row', justifyContent: 'space-between' },
})

/** Quantas linhas o texto ocupa numa coluna de `largura` pt (quebra entre palavras, como o react-pdf). */
export function linhasDoTexto(texto: string, largura: number, fontSize: number, negrito = false): number {
  const espaco = larguraDaPalavra(' ', fontSize, negrito)
  let linhas = 1
  let ocupado = 0
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const w = larguraDaPalavra(palavra, fontSize, negrito)
    if (ocupado > 0 && ocupado + espaco + w <= largura) {
      ocupado += espaco + w
      continue
    }
    if (ocupado > 0) linhas++
    // A palavra maior que a coluna é hifenizada: ocupa as linhas que precisar.
    const extras = Math.max(0, Math.ceil(w / largura) - 1)
    linhas += extras
    ocupado = w - extras * largura
  }
  return linhas
}

/** Altura estimada de um horário na célula, em pt (o espaço de baixo incluído). */
export function alturaDoHorario(h: QuadroHorario): number {
  const titulo = linhasDoTexto(h.titulo, TEXTO_DO_DIA, T.titulo) * T.titulo * ENTRELINHA + 1
  const lugar = h.lugar ? linhasDoTexto(h.lugar, TEXTO_DO_DIA, T.lugar) * T.lugar * ENTRELINHA + 1 : 0
  return T.hora * ENTRELINHA + titulo + lugar + ESPACO_ENTRE_HORARIOS
}

/** Uma linha do PDF: a sala inteira, ou um pedaço dela ("(continuação)"). */
export type LinhaDoPdf = QuadroLinha & { continuacao: boolean }

/**
 * A sala em linhas que cabem numa folha. Quase sempre é uma linha só; a sala
 * com tantos horários que passa de `alturaMaxima` é dividida, dia a dia, em
 * pedaços que cabem, e o pedaço N de cada dia vai na linha N.
 */
export function partesDaLinha(linha: QuadroLinha, alturaMaxima = ALTURA_MAXIMA_DA_LINHA): LinhaDoPdf[] {
  const util = alturaMaxima - 2 * RESPIRO_DA_LINHA
  const pedacosPorDia = linha.dias.map(horarios => {
    const pedacos: QuadroHorario[][] = [[]]
    let altura = 0
    for (const h of horarios) {
      const a = alturaDoHorario(h)
      const atual = pedacos[pedacos.length - 1]
      if (atual.length > 0 && altura + a > util) {
        pedacos.push([h])
        altura = a
      } else {
        atual.push(h)
        altura += a
      }
    }
    return pedacos
  })
  const partes = Math.max(1, ...pedacosPorDia.map(p => p.length))
  return Array.from({ length: partes }, (_, k) => ({
    ...linha,
    key: k === 0 ? linha.key : `${linha.key}-${k}`,
    dias: pedacosPorDia.map(p => p[k] ?? []),
    continuacao: k > 0,
  }))
}

function Horario({ h }: { h: QuadroHorario }) {
  return (
    <View style={styles.entry}>
      <Text style={styles.time}>{h.hora}</Text>
      <Text style={styles.title} hyphenationCallback={quebraDoTitulo}>{h.titulo}</Text>
      {h.lugar ? <Text style={styles.place} hyphenationCallback={quebraDoLugar}>{h.lugar}</Text> : null}
    </View>
  )
}

function Linha({ linha }: { linha: LinhaDoPdf }) {
  const ultima = linha.dias.length - 1
  return (
    <View style={styles.row} wrap={false}>
      <View style={styles.roomCell}>
        <Text style={linha.tipo === 'sala' ? styles.roomName : styles.outsideName} hyphenationCallback={quebraDaSala}>
          {linha.nome}
        </Text>
        {linha.continuacao ? <Text style={styles.continuation}>(continuação)</Text> : null}
      </View>
      {linha.dias.map((horarios, i) => (
        <View key={i} style={i === ultima ? [styles.dayCell, styles.lastCell] : styles.dayCell}>
          {horarios.map(h => <Horario key={h.key} h={h} />)}
        </View>
      ))}
    </View>
  )
}

/** O quadro da semana: cabeçalho do Sindicato, a linha dos dias e uma linha por sala. */
export function QuadroDaSemanaDocument({ quadro }: { quadro: QuadroDaSemana }) {
  const ultima = quadro.dias.length - 1
  return (
    <Document title={`Agenda da semana ${periodoDoQuadro(quadro.from, quadro.to)}`}>
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.brand}>Sindicato Rural de Terra Roxa</Text>
          <Text style={styles.h1}>Agenda da semana</Text>
          <Text style={styles.period}>
            {periodoDoQuadro(quadro.from, quadro.to)} · gerado em {formatDateBr(brasiliaToday())}
            {' · '}Todas as salas, com cursos e reservas. Célula em branco: sala livre.
          </Text>
        </View>

        {/* A linha dos dias vem depois do cabeçalho: na primeira folha fica embaixo
            dele e, nas seguintes, sobe para o alto (fixed). */}
        <View style={styles.headRow} fixed>
          <View style={styles.roomCell}>
            <Text style={styles.headLabel}>Sala</Text>
          </View>
          {quadro.dias.map((d, i) => (
            <View key={d.date} style={i === ultima ? [styles.dayCell, styles.lastCell] : styles.dayCell}>
              <Text style={styles.weekday}>{d.semana}</Text>
              <Text style={styles.date}>{d.data}</Text>
            </View>
          ))}
        </View>

        {quadro.linhas.length === 0
          ? <Text style={styles.empty}>Nenhuma sala cadastrada e nada marcado nesta semana.</Text>
          : quadro.linhas.flatMap(linha => partesDaLinha(linha)).map(parte => <Linha key={parte.key} linha={parte} />)}

        <View style={styles.foot} fixed>
          <Text>Sindicato Rural de Terra Roxa — Agenda da semana</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

/**
 * Gera o PDF e abre numa aba nova, pronto para imprimir. Se o navegador bloquear
 * a aba, baixa o arquivo (assim o clique nunca fica sem resposta).
 */
export async function printQuadroDaSemana(quadro: QuadroDaSemana) {
  const blob = await pdf(<QuadroDaSemanaDocument quadro={quadro} />).toBlob()
  const name = `${fileSlug(quadroFileName(quadro.from, quadro.to), Infinity)}.pdf`
  const url = URL.createObjectURL(blob)
  // Sem 'noopener' no window.open: com ele o navegador devolve null mesmo
  // abrindo a aba, e o arquivo baixaria toda vez. O opener é cortado à mão.
  const aba = window.open(url, '_blank')
  if (aba) aba.opener = null
  else saveBlob(blob, name)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
