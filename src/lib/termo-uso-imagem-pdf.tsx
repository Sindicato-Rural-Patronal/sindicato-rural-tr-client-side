import { Document, Page, View, Text, Image, StyleSheet, pdf } from '@react-pdf/renderer'
import type { OrgInfo } from '@/hooks/useSiteSettings'
import type { CourseSession } from '@/@types/course'
import { brasiliaToday } from '@/lib/brasilia-time'
import { dayPlacesLabel, sessionsByDay } from '@/lib/course-schedule'
import { ORG_CONTACT, orgAddressLines } from '@/lib/org-contact'
import { SINDICATO_EMBLEMA_PNG } from '@/lib/unimed-pdf-assets'
import { sortByName } from '@/utils/course-attendance'
import { fileSlug, saveBlob } from '@/utils/download'
import { formatDateFromString } from '@/utils/format-data-from-string'
import { maskCPF } from '@/utils/masks'

// Termo de autorização de uso de imagem e voz do curso (SR-174): o documento do
// sistema antigo que não tinha vindo para o novo. Um por curso: o cabeçalho do
// Sindicato, o curso, o texto e a tabela das inscrições confirmadas (Nº, Nome,
// CPF e o espaço para a assinatura), em ordem alfabética, como a lista de presença.
// O texto fica só na primeira folha; nas seguintes, um cabeçalho curto e a tabela
// continuando, com o cabeçalho dela repetido.

/**
 * O TEXTO DO TERMO, num lugar só: um item por parágrafo. Foi escrito pelo
 * Orquestrador já ajustado à LGPD, mas o Sindicato ainda vai conferir com o
 * advogado. Para trocar o texto, mexa SÓ aqui (o resto do arquivo não precisa
 * mudar). `{cnpj}` vira o CNPJ do Sindicato (`ORG_CONTACT`, o mesmo do recibo e
 * dos relatórios do Financeiro: as Configurações não têm CNPJ).
 */
export const TERMO_USO_IMAGEM_PARAGRAFOS: readonly string[] = [
  'Cada participante identificado e assinado abaixo autoriza o Sindicato Rural de Terra Roxa (CNPJ {cnpj}) a usar, sem custo, sua imagem e sua voz registradas em fotos e vídeos durante o curso acima, somente para divulgar as atividades do Sindicato: no site, nas redes sociais, em boletins e materiais impressos do Sindicato e nos relatórios de prestação de contas às entidades parceiras do curso, como o SENAR e a FAEP.',
  'A autorização não permite vender a imagem nem usá-la em propaganda de terceiros ou de forma que prejudique a honra ou a imagem do participante. Ela vale a partir da assinatura e pode ser cancelada a qualquer momento, com um pedido ao Sindicato; o cancelamento vale para as publicações seguintes e não alcança o material já impresso ou publicado antes do pedido.',
  'O nome e o CPF servem apenas para identificar quem autorizou, e os dados são tratados conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). Assinar é opcional: quem não quiser autorizar pode deixar a linha em branco, sem nenhum prejuízo para a participação no curso. Participante com menos de 18 anos: assina o responsável legal, escrevendo o próprio nome e CPF ao lado.',
]

/** Os outros textos fixos do documento. */
export const TERMO_USO_IMAGEM_TEXTOS = {
  titulo: 'TERMO DE AUTORIZAÇÃO DE USO DE IMAGEM E VOZ',
  /** O nome do documento no rodapé e nos dados do PDF. */
  nome: 'Termo de autorização de uso de imagem e voz',
  /** O nome no cabeçalho (o mesmo do recibo e dos relatórios do Financeiro). */
  sindicato: 'SINDICATO RURAL DE TERRA ROXA / PR',
  rodape: 'Sindicato Rural de Terra Roxa',
  /** A legenda da tabela, que se repete no alto de cada folha com o curso. */
  participantes: 'PARTICIPANTES',
  continuacao: '(continuação)',
  emitidoEm: 'Emitido em',
  colunas: { numero: 'Nº', nome: 'NOME', cpf: 'CPF', assinatura: 'ASSINATURA' },
} as const

/** Os parágrafos com o CNPJ no lugar de `{cnpj}`. */
export function paragrafosDoTermo(cnpj: string): string[] {
  return TERMO_USO_IMAGEM_PARAGRAFOS.map(p => p.replaceAll('{cnpj}', cnpj))
}

/** Os dados do Sindicato no cabeçalho: nome e CNPJ fixos, endereço e telefone das Configurações (`useOrgInfo`). */
export type SindicatoDoTermo = {
  nome: string
  cnpj: string
  linhasEndereco: string[]
  telefone: string
}

export function sindicatoDoTermo(org: Pick<OrgInfo, 'street' | 'district' | 'city' | 'state' | 'zip' | 'phone'>): SindicatoDoTermo {
  return {
    nome: TERMO_USO_IMAGEM_TEXTOS.sindicato,
    cnpj: ORG_CONTACT.cnpj,
    linhasEndereco: orgAddressLines(org),
    telefone: org.phone,
  }
}

export type TermoUsoImagemCourse = {
  title: string
  eventNumber?: string | number | null
  /** "YYYY-MM-DD" */
  startDate: string
  endDate?: string | null
  location?: string | null
  /** Programação por dia (curso BY_DAY, decisão 008): as datas e os locais saem dela. */
  sessions?: CourseSession[]
}

export type TermoUsoImagemParticipant = { name: string; cpf: string | null }

/** "DATA: 21/09/2026" num dia só; "PERÍODO: 21/09/2026 a 23/09/2026" em mais de um; null sem data. */
export function datasDoTermo(course: TermoUsoImagemCourse): { rotulo: string; valor: string } | null {
  const dias = sessionsByDay(course.sessions ?? []).map(d => d.date)
  const inicio = (dias[0] ?? course.startDate ?? '').slice(0, 10)
  const fim = (dias.length > 0 ? dias[dias.length - 1] : course.endDate || inicio).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fim) || fim <= inicio) return { rotulo: 'DATA', valor: formatDateFromString(inicio) }
  return { rotulo: 'PERÍODO', valor: `${formatDateFromString(inicio)} a ${formatDateFromString(fim)}` }
}

/** O local do curso: no BY_DAY, todos os lugares da programação, sem repetir ("Auditório; Sítio São João"). */
export function localDoTermo(course: TermoUsoImagemCourse): string {
  const sessoes = sessionsByDay(course.sessions ?? []).flatMap(d => d.sessions)
  return (sessoes.length > 0 ? dayPlacesLabel(sessoes) : course.location ?? '').trim()
}

/** "termo-uso-imagem-<curso>.pdf" */
export function nomeDoArquivoTermo(courseTitle: string): string {
  return `${fileSlug(`termo-uso-imagem-${courseTitle}`, Infinity)}.pdf`
}

// Palavra não é quebrada no meio (a hifenização padrão é a do inglês). Vai em cada
// <Text>, não no `Font.registerHyphenationCallback` global, que mudaria os outros PDFs.
const semHifen = (palavra: string) => [palavra]

const styles = StyleSheet.create({
  page: { paddingHorizontal: 36, paddingTop: 28, paddingBottom: 40, fontSize: 9, fontFamily: 'Helvetica', color: '#111' },

  // Cabeçalho completo (só na primeira folha): emblema, dados do Sindicato e a data de emissão.
  cabecalho: { flexDirection: 'row', alignItems: 'center', paddingBottom: 8, borderBottomWidth: 1, borderColor: '#000' },
  emblema: { width: 46, height: 46, marginRight: 10 },
  cabecalhoTextos: { flex: 1 },
  cabecalhoNome: { fontFamily: 'Helvetica-Bold', fontSize: 11 },
  cabecalhoLinha: { fontSize: 8, color: '#333', marginTop: 1.5 },
  emissao: { fontSize: 8, color: '#333', textAlign: 'right', alignSelf: 'flex-end' },

  titulo: { fontFamily: 'Helvetica-Bold', fontSize: 13, textAlign: 'center', marginTop: 14, marginBottom: 10 },

  // O curso, como na lista de presença.
  cursoLinha: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#000', marginBottom: 4 },
  cursoRotulo: { fontFamily: 'Helvetica-Bold', paddingHorizontal: 4, paddingVertical: 3, borderRightWidth: 1, borderColor: '#000' },
  cursoValor: { flex: 1, fontFamily: 'Helvetica-Bold', paddingHorizontal: 6, paddingVertical: 3, fontSize: 10 },
  info: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 2, marginBottom: 2 },
  negrito: { fontFamily: 'Helvetica-Bold' },

  paragrafo: { fontSize: 10, lineHeight: 1.45, textAlign: 'justify', marginTop: 8 },

  // O cabeçalho curto (o curso) e o da tabela: em cima da tabela na primeira folha e no
  // alto das seguintes.
  topoDaTabela: { marginTop: 14 },
  legenda: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 4 },
  legendaTexto: { flex: 1, fontSize: 9 },
  legendaContinua: { width: 80, fontSize: 8, color: '#555', textAlign: 'right' },

  // Tabela: assinatura larga e linha alta para assinar à mão.
  tabelaCabeca: { flexDirection: 'row', borderWidth: 1, borderColor: '#000', backgroundColor: '#f0f0f0' },
  linha: { flexDirection: 'row', borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: '#000', minHeight: 30, alignItems: 'center' },
  th: { fontFamily: 'Helvetica-Bold', paddingHorizontal: 4, paddingVertical: 4 },
  td: { paddingHorizontal: 4, paddingVertical: 3 },
  colNumero: { width: 26, textAlign: 'center', borderRightWidth: 1, borderColor: '#000', alignSelf: 'stretch', justifyContent: 'center' },
  colNome: { flex: 1, borderRightWidth: 1, borderColor: '#000', alignSelf: 'stretch', justifyContent: 'center' },
  colCpf: { width: 88, borderRightWidth: 1, borderColor: '#000', alignSelf: 'stretch', justifyContent: 'center' },
  colAssinatura: { width: 210 },

  rodape: { position: 'absolute', bottom: 16, left: 36, right: 36, fontSize: 7, color: '#777', flexDirection: 'row', justifyContent: 'space-between' },
})

/**
 * O que se repete no alto de cada folha da tabela: o curso e o cabeçalho das colunas.
 * É um bloco `fixed` que vem DEPOIS do texto: na primeira folha fica logo em cima da
 * tabela, e nas seguintes, onde o texto não continua, sobe para o alto da folha.
 *
 * Armadilha do react-pdf (4.9): conteúdo `render` cuja altura muda de uma folha para
 * outra sai encavalado na folha seguinte, porque ela é paginada com a altura da
 * anterior. Por isso o bloco é o mesmo em todas as folhas, e o único pedaço que muda,
 * "(continuação)", tem sempre uma linha (na primeira folha, um espaço).
 */
function TopoDaTabela({ course }: { course: TermoUsoImagemCourse }) {
  const T = TERMO_USO_IMAGEM_TEXTOS
  const c = T.colunas
  const evento = course.eventNumber ? `  ·  Nº EVENTO: ${course.eventNumber}` : ''
  return (
    <View style={styles.topoDaTabela} fixed>
      <View style={styles.legenda}>
        <Text style={styles.legendaTexto}>
          <Text style={styles.negrito}>{T.participantes}</Text>
          {`  ·  ${course.title}${evento}`}
        </Text>
        <Text style={styles.legendaContinua} render={({ pageNumber }) => (pageNumber > 1 ? T.continuacao : ' ')} />
      </View>
      <View style={styles.tabelaCabeca}>
        <View style={styles.colNumero}><Text style={styles.th}>{c.numero}</Text></View>
        <View style={styles.colNome}><Text style={styles.th}>{c.nome}</Text></View>
        <View style={styles.colCpf}><Text style={styles.th}>{c.cpf}</Text></View>
        <View style={styles.colAssinatura}><Text style={styles.th}>{c.assinatura}</Text></View>
      </View>
    </View>
  )
}

/** Um termo por curso, com as inscrições em ordem alfabética. */
export function TermoUsoImagemDocument({ course, participants, sindicato, emitidoEm }: {
  course: TermoUsoImagemCourse
  participants: TermoUsoImagemParticipant[]
  sindicato: SindicatoDoTermo
  /** "YYYY-MM-DD": o dia em que o termo foi gerado (Brasília). */
  emitidoEm: string
}) {
  const T = TERMO_USO_IMAGEM_TEXTOS
  const sorted = sortByName(participants)
  const datas = datasDoTermo(course)
  const local = localDoTermo(course)
  const emissao = formatDateFromString(emitidoEm)
  const paragrafos = paragrafosDoTermo(sindicato.cnpj || ORG_CONTACT.cnpj)

  return (
    <Document title={`${T.nome} - ${course.title}`} author={T.rodape}>
      <Page size="A4" style={styles.page} wrap>
        {/* Só na primeira folha: o cabeçalho do Sindicato, o título, o curso e o texto. */}
        <View style={styles.cabecalho}>
          <Image src={SINDICATO_EMBLEMA_PNG} style={styles.emblema} />
          <View style={styles.cabecalhoTextos}>
            <Text style={styles.cabecalhoNome}>{sindicato.nome}</Text>
            {sindicato.cnpj !== '' && <Text style={styles.cabecalhoLinha}>CNPJ {sindicato.cnpj}</Text>}
            {sindicato.linhasEndereco.map(linha => <Text key={linha} style={styles.cabecalhoLinha}>{linha}</Text>)}
            {sindicato.telefone !== '' && <Text style={styles.cabecalhoLinha}>Telefone: {sindicato.telefone}</Text>}
          </View>
          {emissao && <Text style={styles.emissao}>{T.emitidoEm} {emissao}</Text>}
        </View>

        <Text style={styles.titulo}>{T.titulo}</Text>

        <View style={styles.cursoLinha}>
          <Text style={styles.cursoRotulo}>CURSO</Text>
          <Text style={styles.cursoValor}>{course.title}</Text>
        </View>
        <View style={styles.info}>
          {course.eventNumber ? <Text><Text style={styles.negrito}>Nº EVENTO: </Text>{course.eventNumber}</Text> : null}
          {datas ? <Text><Text style={styles.negrito}>{`${datas.rotulo}: `}</Text>{datas.valor}</Text> : null}
          {local ? <Text><Text style={styles.negrito}>LOCAL: </Text>{local}</Text> : null}
        </View>

        {paragrafos.map((p, i) => (
          <Text
            key={i}
            style={styles.paragrafo}
            hyphenationCallback={semHifen}
            // O último parágrafo pede espaço para o topo da tabela e uma linha embaixo dele;
            // sem isso, o topo da tabela poderia ficar sozinho no pé da primeira folha.
            {...(i === paragrafos.length - 1 ? { minPresenceAhead: 90 } : {})}
          >
            {p}
          </Text>
        ))}

        <TopoDaTabela course={course} />

        {sorted.map((p, i) => (
          <View key={i} style={styles.linha} wrap={false}>
            <View style={styles.colNumero}><Text style={styles.td}>{i + 1}</Text></View>
            <View style={styles.colNome}><Text style={styles.td} hyphenationCallback={semHifen}>{p.name}</Text></View>
            <View style={styles.colCpf}><Text style={styles.td}>{p.cpf ? maskCPF(p.cpf) : ''}</Text></View>
            <View style={styles.colAssinatura} />
          </View>
        ))}

        <View style={styles.rodape} fixed>
          <Text>{T.rodape} — {T.nome}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

/**
 * Gera o termo e baixa o PDF ("termo-uso-imagem-<curso>.pdf"). `org` = as Configurações
 * (`useOrgInfo`): endereço e telefone do cabeçalho. A data de emissão é hoje em Brasília.
 */
export async function downloadTermoUsoImagemPdf(
  course: TermoUsoImagemCourse,
  participants: TermoUsoImagemParticipant[],
  org: Pick<OrgInfo, 'street' | 'district' | 'city' | 'state' | 'zip' | 'phone'>,
) {
  const blob = await pdf(
    <TermoUsoImagemDocument
      course={course}
      participants={participants}
      sindicato={sindicatoDoTermo(org)}
      emitidoEm={brasiliaToday()}
    />,
  ).toBlob()
  saveBlob(blob, nomeDoArquivoTermo(course.title))
}
