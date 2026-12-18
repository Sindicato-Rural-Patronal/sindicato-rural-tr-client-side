import { Document, Page, View, Text, Image, StyleSheet, pdf } from '@react-pdf/renderer'
import type { CourseSession } from '@/@types/course'
import { sessionsByDay } from '@/lib/course-schedule'
import { SINDICATO_EMBLEMA_PNG } from '@/lib/unimed-pdf-assets'
import { courseDays } from '@/utils/course-attendance'
import { fileSlug, saveBlob } from '@/utils/download'

// Verso da ficha de inscrição do SENAR (SR-195), como o do sistema antigo: folha A4
// deitada para imprimir no verso de cada ficha, com a tabela de presença assinada
// (DATA | MANHÃ | TARDE | NOITE), o resultado (Aprovado / Não aprovado / Desistente) e a
// assinatura do instrutor. Não tem dado de pessoa: é a mesma folha para todos os inscritos.
//
// Diferenças do antigo: a coluna DATA já vem com os dias do curso (o resto das linhas fica
// em branco, "/ /20", para o instrutor preencher), e no alto vão o curso e o Nº do evento.
// Os logos do SENAR e da FAEP ficam de fora até o Sindicato mandar os arquivos: por ora,
// só o emblema do Sindicato.

export const VERSO_TEXTOS = {
  titulo: 'FICHA DE INSCRIÇÃO',
  sindicato: ['SINDICATO RURAL', 'DE TERRA ROXA'],
  avisoRotulo: 'FICHA DE INSCRIÇÃO:',
  aviso: 'As assinaturas devem ser idênticas em ambas as páginas da Ficha de Inscrição',
  colunas: ['DATA', 'MANHÃ', 'TARDE', 'NOITE'],
  curso: 'CURSO:',
  evento: 'Nº DO EVENTO:',
  resultados: ['APROVADO', 'NÃO APROVADO', 'DESISTENTE'],
  instrutor: 'ASSINATURA DO INSTRUTOR:',
  continua: 'Continua na próxima folha.',
  autor: 'Sindicato Rural de Terra Roxa',
} as const

/** Linhas da tabela em cada folha (o antigo tinha 20). */
export const LINHAS_POR_FOLHA = 20

export type FichaVersoCourse = {
  title: string
  eventNumber?: string | number | null
  startDate?: string | null
  endDate?: string | null
  /** A programação (decisão 008). Com ela, os dias saem dela; sem ela, do período. */
  schedule?: CourseSession[] | null
}

/**
 * Os dias do curso, em ordem ("AAAA-MM-DD"): os dias que têm horário na programação
 * ou, sem programação, cada dia do período (início ao fim). Sem nada, nenhum.
 */
export function diasDaFicha(course: FichaVersoCourse): string[] {
  if (course.schedule && course.schedule.length > 0) return sessionsByDay(course.schedule).map(d => d.date)
  if (course.startDate) return courseDays(course.startDate, course.endDate)
  return []
}

/** As folhas: 20 linhas cada, com os dias do curso em cima e o resto em branco (null). */
export function folhasDoVerso(dias: string[]): (string | null)[][] {
  const folhas = Math.max(1, Math.ceil(dias.length / LINHAS_POR_FOLHA))
  return Array.from({ length: folhas }, (_, f) =>
    Array.from({ length: LINHAS_POR_FOLHA }, (_, i) => dias[f * LINHAS_POR_FOLHA + i] ?? null),
  )
}

/** "2026-10-05" → "05/10/2026". */
export function dataDaLinha(dia: string): string {
  const [a, m, d] = dia.split('-')
  return `${d}/${m}/${a}`
}

/** "verso-ficha-<curso>.pdf" */
export function nomeDoArquivoVerso(courseTitle: string): string {
  return `${fileSlug(`verso-ficha-${courseTitle}`, Infinity)}.pdf`
}

const CINZA = '#d9d9d9'
const LINHA = '#333'
const ALTURA_DA_LINHA = 18
const LARGURA_DA_DATA = 112

const styles = StyleSheet.create({
  folha: { paddingVertical: 26, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 9, color: '#111' },
  topo: { flexDirection: 'row', alignItems: 'center', height: 44 },
  topoLado: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  emblema: { width: 40, height: 40, marginRight: 8 },
  sindicato: { fontFamily: 'Helvetica-Bold', fontSize: 9, lineHeight: 1.2 },
  titulo: { fontFamily: 'Helvetica-Bold', fontSize: 20, letterSpacing: 0.5 },
  curso: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 6, height: 20, borderWidth: 0.8, borderColor: LINHA, paddingHorizontal: 6,
  },
  cursoNome: { flex: 1, marginRight: 12 },
  bold: { fontFamily: 'Helvetica-Bold' },
  aviso: {
    marginTop: 6, height: 18, justifyContent: 'center', paddingHorizontal: 6,
    backgroundColor: CINZA, borderWidth: 0.8, borderColor: LINHA, borderBottomWidth: 0,
  },
  linha: { flexDirection: 'row', height: ALTURA_DA_LINHA, borderLeftWidth: 0.8, borderColor: LINHA },
  cabecalho: { backgroundColor: CINZA, borderTopWidth: 0.8 },
  celula: {
    flexGrow: 1, flexShrink: 1, flexBasis: 0, borderRightWidth: 0.8, borderBottomWidth: 0.8, borderColor: LINHA,
    justifyContent: 'center', alignItems: 'center',
  },
  // Com `flex: 0` o react-pdf zerava a largura da coluna (o texto da data saía por cima da borda).
  celulaData: { flexGrow: 0, flexShrink: 0, flexBasis: LARGURA_DA_DATA, width: LARGURA_DA_DATA },
  cabecalhoTexto: { fontFamily: 'Helvetica-Bold', fontSize: 8.5 },
  data: { fontFamily: 'Helvetica-Bold', fontSize: 9.5 },
  dataEmBranco: { flexDirection: 'row', alignItems: 'center' },
  dataVao: { width: 22 },
  rodape: { marginTop: 12, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  resultado: { flexDirection: 'row', alignItems: 'center', marginLeft: 22 },
  caixa: { width: 11, height: 11, borderWidth: 0.9, borderColor: LINHA, marginLeft: 6 },
  instrutor: { marginTop: 16, flexDirection: 'row', alignItems: 'flex-end' },
  instrutorLinha: { width: 300, borderBottomWidth: 0.8, borderColor: LINHA, marginLeft: 6, height: 11 },
  continua: { marginTop: 10, textAlign: 'right', fontSize: 8, color: '#555' },
})

function Celula({ data, children }: { data?: boolean; children?: React.ReactNode }) {
  return <View style={data ? [styles.celula, styles.celulaData] : styles.celula}>{children}</View>
}

function Folha({ course, linhas, ultima }: { course: FichaVersoCourse; linhas: (string | null)[]; ultima: boolean }) {
  const evento = course.eventNumber == null ? '' : String(course.eventNumber).trim()
  return (
    // Sem `wrap={false}`: como nos crachás, deixaria a folha com a altura do conteúdo.
    <Page size="A4" orientation="landscape" style={styles.folha}>
      <View style={styles.topo}>
        <View style={styles.topoLado}>
          <Image src={SINDICATO_EMBLEMA_PNG} style={styles.emblema} />
          <View>
            {VERSO_TEXTOS.sindicato.map(t => <Text key={t} style={styles.sindicato}>{t}</Text>)}
          </View>
        </View>
        <Text style={styles.titulo}>{VERSO_TEXTOS.titulo}</Text>
        <View style={styles.topoLado} />
      </View>

      <View style={styles.curso}>
        <Text style={styles.cursoNome} hyphenationCallback={p => [p]}>
          <Text style={styles.bold}>{VERSO_TEXTOS.curso} </Text>
          {course.title.replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR')}
        </Text>
        <Text>
          <Text style={styles.bold}>{VERSO_TEXTOS.evento} </Text>
          {evento || '________'}
        </Text>
      </View>

      <View style={styles.aviso}>
        <Text>
          <Text style={styles.bold}>{VERSO_TEXTOS.avisoRotulo} </Text>
          {VERSO_TEXTOS.aviso}
        </Text>
      </View>

      <View style={[styles.linha, styles.cabecalho]}>
        {VERSO_TEXTOS.colunas.map((c, i) => (
          <Celula key={c} data={i === 0}><Text style={styles.cabecalhoTexto}>{c}</Text></Celula>
        ))}
      </View>
      {linhas.map((dia, i) => (
        <View key={i} style={styles.linha}>
          <Celula data>
            {dia ? (
              <Text style={styles.data}>{dataDaLinha(dia)}</Text>
            ) : (
              <View style={styles.dataEmBranco}>
                <View style={styles.dataVao} />
                <Text>/</Text>
                <View style={styles.dataVao} />
                <Text>/20</Text>
                <View style={styles.dataVao} />
              </View>
            )}
          </Celula>
          <Celula />
          <Celula />
          <Celula />
        </View>
      ))}

      {ultima ? (
        <>
          <View style={styles.rodape}>
            {VERSO_TEXTOS.resultados.map(r => (
              <View key={r} style={styles.resultado}>
                <Text style={styles.bold}>{r}</Text>
                <View style={styles.caixa} />
              </View>
            ))}
          </View>
          <View style={styles.instrutor}>
            <Text style={styles.bold}>{VERSO_TEXTOS.instrutor}</Text>
            <View style={styles.instrutorLinha} />
          </View>
        </>
      ) : (
        <Text style={styles.continua}>{VERSO_TEXTOS.continua}</Text>
      )}
    </Page>
  )
}

/** O verso da ficha do curso: uma folha (mais, se o curso passar de 20 dias). */
export function FichaVersoDocument({ course }: { course: FichaVersoCourse }) {
  const folhas = folhasDoVerso(diasDaFicha(course))
  return (
    <Document title={`Verso da ficha de inscrição - ${course.title}`} author={VERSO_TEXTOS.autor}>
      {folhas.map((linhas, i) => (
        <Folha key={i} course={course} linhas={linhas} ultima={i === folhas.length - 1} />
      ))}
    </Document>
  )
}

/** Gera o verso e baixa o PDF ("verso-ficha-<curso>.pdf"). */
export async function downloadFichaVersoPdf(course: FichaVersoCourse) {
  const blob = await pdf(<FichaVersoDocument course={course} />).toBlob()
  saveBlob(blob, nomeDoArquivoVerso(course.title))
}
