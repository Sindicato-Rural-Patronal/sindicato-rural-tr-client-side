import { Document, Page, View, Text, Image, StyleSheet, pdf } from '@react-pdf/renderer'
import type { Course } from '@/@types/course'
import { VERDE_DA_MARCA, tamanhoQueCabe } from '@/lib/crachas-pdf'
import { isByDay, placeCount, sessionDayLabel, sessionTimeLabel, sessionsByDay } from '@/lib/course-schedule'
import { markdownToPlainText } from '@/lib/markdown-text'
import { orgAddressLines } from '@/lib/org-contact'
import { SINDICATO_EMBLEMA_PNG } from '@/lib/unimed-pdf-assets'
import { formatBRL } from '@/utils/format-currency'
import { formatDateFromString } from '@/utils/format-data-from-string'
import { fileSlug, saveBlob } from '@/utils/download'

// Cartaz do curso (SR-196), como o "Programação · cursos gratuitos" do sistema antigo:
// A4 em pé para imprimir e pendurar no mural, com a faixa e o emblema, a capa do curso,
// o nome, o instrutor, o objetivo (a descrição), as datas e o horário (no curso por dia,
// os dias e os horários da programação), o local, o prazo das inscrições, o valor, o
// endereço do site para a pré-inscrição e o endereço e o telefone do Sindicato.
// Não tem dado de inscrito: só o que o site já mostra do curso.
//
// Cabe sempre numa folha: o objetivo é cortado (com "…") e a programação mostra no
// máximo 6 dias; o resto fica no site. Os logos do SENAR e da FAEP do cartaz antigo ficam
// de fora até o Sindicato mandar os arquivos.

export const CARTAZ_TEXTOS = {
  programacao: 'PROGRAMAÇÃO',
  gratuitos: 'CURSOS GRATUITOS',
  /** Com valor, o cartaz não pode dizer "gratuitos". */
  cursos: 'CURSOS',
  instrutor: 'INSTRUTOR:',
  instrutores: 'INSTRUTORES:',
  objetivo: 'OBJETIVO',
  inicio: 'INÍCIO DO CURSO',
  termino: 'TÉRMINO DO CURSO',
  horario: 'HORÁRIO',
  dias: 'DIAS E HORÁRIOS',
  local: 'LOCAL:',
  prazo: 'INSCRIÇÕES ATÉ:',
  valor: 'VALOR:',
  preInscricao: 'FAÇA SUA PRÉ-INSCRIÇÃO ON-LINE',
  sindicato: 'SINDICATO RURAL DE TERRA ROXA',
  telefone: 'Telefone:',
  autor: 'Sindicato Rural de Terra Roxa',
} as const

/** O objetivo para no fim da palavra antes deste tamanho, com "…". */
export const OBJETIVO_MAX = 900
/** Dias da programação no cartaz; com mais, os primeiros e "e mais N dias". */
export const DIAS_MAX = 6

export type CartazCourse = Pick<
  Course,
  'title' | 'description' | 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'location' | 'price'
  | 'registrationDeadline' | 'instructorName'
> & {
  registrationDeadlineTime?: Course['registrationDeadlineTime']
  instructors?: { name: string }[]
  scheduleKind?: Course['scheduleKind']
  schedule?: Course['schedule']
}

/** Endereço e telefone do Sindicato (Configurações, `useOrgInfo`). Vazio não aparece. */
export type CartazOrg = { phone: string; street: string; district: string; city: string; state: string; zip: string }

/** "Fulano", "Fulano e Beltrano", "A, B e C"; vazio sem instrutor. */
export function instrutoresDoCartaz(course: Pick<CartazCourse, 'instructors' | 'instructorName'>): string[] {
  const nomes = course.instructors?.length ? course.instructors.map(i => i.name) : [course.instructorName]
  return nomes.map(n => (n ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
}

export function juntarComE(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? ''
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

/** Um pedaço do objetivo: o título de uma seção da descrição (sai em negrito) ou o texto dela. */
export type TrechoDoObjetivo = { titulo: boolean; texto: string }

/** O título da seção em "## Título" ou numa linha só de negrito; null quando a linha é texto. */
function tituloDaLinha(linha: string): string | null {
  const m = /^\s{0,3}#{1,6}(.*?)#*\s*$/.exec(linha) ?? /^\s{0,3}(?:\*\*([^*]+)\*\*|__([^_]+)__)\s*(:?)\s*$/.exec(linha)
  return m ? `${m[1] ?? m[2] ?? ''}${m[3] ?? ''}` : null
}

const TERMINA_PONTUADO = /[:;.,!?…–—-]$/
const ITEM_DE_LISTA = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/
const LINHA_HORIZONTAL = /^\s*([-*_]\s*){3,}$/

/**
 * O texto de uma seção numa linha só, com os itens de lista separados por ponto e vírgula e
 * dois pontos depois da frase que os apresenta ("O curso aborda: Comunicação; Planejamento").
 * O que já termina em pontuação fica como está.
 */
function corpoEmLinha(linhas: string[]): string {
  const blocos: { item: boolean; linhas: string[] }[] = []
  let emBranco = false
  for (const linha of linhas) {
    if (!linha.trim() || LINHA_HORIZONTAL.test(linha)) {
      emBranco = true
      continue
    }
    const item = ITEM_DE_LISTA.exec(linha)
    const atual = blocos[blocos.length - 1]
    if (item) blocos.push({ item: true, linhas: [item[1]] })
    // Depois de uma linha em branco, só o texto recuado continua o item.
    else if (atual && (!atual.item || !emBranco || /^\s{2,}/.test(linha))) atual.linhas.push(linha)
    else blocos.push({ item: false, linhas: [linha] })
    emBranco = false
  }
  const partes = blocos
    .map(b => ({ item: b.item, texto: markdownToPlainText(b.linhas.join('\n')) }))
    .filter(p => p.texto)
  return partes.map((p, i) => {
    const proximo = partes[i + 1]
    if (!proximo || TERMINA_PONTUADO.test(p.texto)) return p.texto
    if (proximo.item) return `${p.texto}${p.item ? ';' : ':'}`
    return p.item ? `${p.texto}.` : p.texto
  }).join(' ')
}

/** O objetivo inteiro numa linha, como sai no cartaz. */
export function textoDoObjetivo(trechos: TrechoDoObjetivo[]): string {
  return trechos.map(t => t.texto).join(' ')
}

/**
 * O objetivo em texto corrido (sem markdown), cortado no fim de uma palavra. O título de uma
 * seção da descrição fica na mesma linha, separado do texto por dois pontos e pelo negrito
 * ("O que você vai aprender: O curso ensina…"): numa linha só dele, uma descrição com muitas
 * seções não caberia na folha. Os itens de lista também ficam na mesma linha (`corpoEmLinha`).
 */
export function objetivoDoCartaz(description: string | null | undefined): TrechoDoObjetivo[] {
  const trechos: TrechoDoObjetivo[] = []
  const guardar = (titulo: boolean, texto: string) => {
    if (texto) trechos.push({ titulo, texto })
  }
  let corpo: string[] = []
  // Bloco de código fora antes de separar as linhas: um "# comentário" dele não é título.
  for (const linha of (description ?? '').replace(/```[\s\S]*?```/g, ' ').split(/\r?\n/)) {
    const titulo = tituloDaLinha(linha)
    if (titulo === null) {
      corpo.push(linha)
      continue
    }
    guardar(false, corpoEmLinha(corpo))
    corpo = []
    guardar(true, markdownToPlainText(titulo))
  }
  guardar(false, corpoEmLinha(corpo))

  const pontuados = trechos.map((t, i) => {
    const proximo = trechos[i + 1]
    if (!proximo || TERMINA_PONTUADO.test(t.texto)) return t
    return { ...t, texto: `${t.texto}${proximo.titulo ? '.' : ':'}` }
  })
  return cortarObjetivo(pontuados)
}

function cortarObjetivo(trechos: TrechoDoObjetivo[]): TrechoDoObjetivo[] {
  const texto = textoDoObjetivo(trechos)
  if (texto.length <= OBJETIVO_MAX) return trechos
  const espaco = texto.slice(0, OBJETIVO_MAX).lastIndexOf(' ')
  let resta = espaco > OBJETIVO_MAX * 0.8 ? espaco : OBJETIVO_MAX
  const cabem: TrechoDoObjetivo[] = []
  for (const t of trechos) {
    if (resta <= 0) break
    cabem.push({ ...t, texto: t.texto.slice(0, resta) })
    resta -= t.texto.length + 1
  }
  // O corte caiu logo depois de um título: sem o texto dele, o título não diz nada.
  if (cabem.length > 1 && cabem[cabem.length - 1].titulo) cabem.pop()
  const ultimo = cabem[cabem.length - 1]
  ultimo.texto = `${ultimo.texto.replace(/[\s,.;:–—-]+$/, '')}…`
  return cabem
}

/** A letra do objetivo: maior quanto mais curto. */
export function tamanhoDoObjetivo(texto: string): number {
  if (texto.length <= 450) return 11
  if (texto.length <= 700) return 10
  return 9.5
}

export type Quando =
  | { tipo: 'periodo'; inicio: string; termino: string; horario: string }
  | { tipo: 'dias'; linhas: string[]; mais: number }

/**
 * As datas do cartaz. No curso por dia (BY_DAY, decisão 008), uma linha por dia com os
 * horários ("seg, 05/10 · 08:00–12:00 e 13:00–17:00", com o lugar quando a programação
 * usa mais de um), no máximo 6. Nos outros, início, término e horário, como o antigo.
 */
export function quandoDoCartaz(course: CartazCourse): Quando {
  if (isByDay({ scheduleKind: course.scheduleKind, schedule: course.schedule })) {
    const sessoes = course.schedule ?? []
    const comLugar = placeCount(sessoes) > 1
    const dias = sessionsByDay(sessoes).map(({ date, sessions }) => {
      const horarios = juntarComE(sessions.map(sessionTimeLabel))
      const lugares = [...new Set(sessions.map(s => s.place.name))].join(', ')
      return [sessionDayLabel(date), horarios, comLugar ? lugares : ''].filter(Boolean).join(' · ')
    })
    if (dias.length <= DIAS_MAX) return { tipo: 'dias', linhas: dias, mais: 0 }
    return { tipo: 'dias', linhas: dias.slice(0, DIAS_MAX - 1), mais: dias.length - (DIAS_MAX - 1) }
  }
  const horario = course.startTime && course.endTime ? `${course.startTime} às ${course.endTime}` : course.startTime || ''
  return {
    tipo: 'periodo',
    inicio: formatDateFromString(course.startDate),
    termino: formatDateFromString(course.endDate || course.startDate),
    horario,
  }
}

/** "01/10/2026" ou "01/10/2026 às 18:00"; null sem prazo. */
export function prazoDoCartaz(course: Pick<CartazCourse, 'registrationDeadline' | 'registrationDeadlineTime'>): string | null {
  if (!course.registrationDeadline) return null
  const dia = formatDateFromString(course.registrationDeadline)
  return course.registrationDeadlineTime ? `${dia} às ${course.registrationDeadlineTime}` : dia
}

/** "R$ 150,00"; null quando o curso é gratuito. */
export function precoDoCartaz(price: number | null | undefined): string | null {
  return price && price > 0 ? formatBRL(price) : null
}

/** "cartaz-<curso>.pdf" */
export function nomeDoArquivoCartaz(courseTitle: string): string {
  return `${fileSlug(`cartaz-${courseTitle}`, Infinity)}.pdf`
}

const A4_LARGURA = 595.28
const MARGEM = 28
const LARGURA_UTIL = A4_LARGURA - 2 * MARGEM
/** A capa (16:9) inteira, sem cortar, com esta altura. */
const CAPA_ALTURA = 200
const CINZA = '#555'

const styles = StyleSheet.create({
  folha: { padding: MARGEM, fontFamily: 'Helvetica', fontSize: 10, color: '#111' },
  faixa: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    height: 76, borderRadius: 8, backgroundColor: VERDE_DA_MARCA,
  },
  emblema: { width: 56, height: 56, marginRight: 14 },
  faixaTitulo: { color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 28, letterSpacing: 0.5 },
  faixaSub: { color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 14, letterSpacing: 1 },
  capa: { marginTop: 14, alignSelf: 'center', height: CAPA_ALTURA, width: (CAPA_ALTURA * 16) / 9, objectFit: 'contain' },
  titulo: { marginTop: 14, textAlign: 'center', fontFamily: 'Helvetica-Bold', color: VERDE_DA_MARCA, lineHeight: 1.1 },
  instrutor: { marginTop: 4, textAlign: 'center', fontSize: 11 },
  bold: { fontFamily: 'Helvetica-Bold' },
  rotulo: { fontFamily: 'Helvetica-Bold', color: VERDE_DA_MARCA, fontSize: 10.5, marginBottom: 3 },
  bloco: { marginTop: 12 },
  objetivo: { textAlign: 'justify', lineHeight: 1.35 },
  datas: {
    marginTop: 12, flexDirection: 'row', justifyContent: 'space-around',
    paddingVertical: 8, borderTopWidth: 0.8, borderBottomWidth: 0.8, borderColor: '#bbb',
  },
  data: { alignItems: 'center' },
  dataRotulo: { fontFamily: 'Helvetica-Bold', fontSize: 9, color: CINZA },
  dataValor: { fontFamily: 'Helvetica-Bold', fontSize: 18, color: VERDE_DA_MARCA, marginTop: 2 },
  dia: { fontSize: 10.5, lineHeight: 1.35 },
  info: { marginTop: 10, alignItems: 'center' },
  infoLinha: { fontSize: 10.5, textAlign: 'center', lineHeight: 1.35 },
  valor: { marginTop: 4, fontSize: 14, fontFamily: 'Helvetica-Bold', color: VERDE_DA_MARCA },
  espaco: { flexGrow: 1 },
  rodape: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    paddingTop: 10, borderTopWidth: 1.2, borderColor: VERDE_DA_MARCA,
  },
  rodapeLado: { maxWidth: LARGURA_UTIL / 2 - 8 },
  rodapeRotulo: { fontFamily: 'Helvetica-Bold', fontSize: 8.5, color: CINZA },
  site: { fontFamily: 'Helvetica-Bold', fontSize: 14, color: VERDE_DA_MARCA, marginTop: 2 },
  rodapeTexto: { fontSize: 9, textAlign: 'right', lineHeight: 1.3 },
})

const semHifen = (palavra: string) => [palavra]

/** O cartaz do curso, numa folha A4. `capa` = a imagem já carregada (data URL), ou null. */
export function CartazDocument({ course, org, site, capa }: {
  course: CartazCourse
  org: CartazOrg
  /** O endereço do site, sem "https://" (ex.: "www.ruraltr.com.br/cursos"). */
  site: string
  capa?: string | null
}) {
  const titulo = course.title.replace(/\s+/g, ' ').trim().toLocaleUpperCase('pt-BR')
  const tamanhoDoTitulo = tamanhoQueCabe(titulo, LARGURA_UTIL, { max: 26, min: 14, linhas: 2 })
  const instrutores = instrutoresDoCartaz(course)
  const objetivo = objetivoDoCartaz(course.description)
  const quando = quandoDoCartaz(course)
  const prazo = prazoDoCartaz(course)
  const preco = precoDoCartaz(course.price)
  const endereco = orgAddressLines(org)
  return (
    <Document title={`Cartaz - ${course.title}`} author={CARTAZ_TEXTOS.autor}>
      {/* Sem `wrap={false}`, como nos crachás; o conteúdo é medido para caber numa folha. */}
      <Page size="A4" style={styles.folha}>
        <View style={styles.faixa}>
          <Image src={SINDICATO_EMBLEMA_PNG} style={styles.emblema} />
          <View>
            <Text style={styles.faixaTitulo}>{CARTAZ_TEXTOS.programacao}</Text>
            <Text style={styles.faixaSub}>{preco ? CARTAZ_TEXTOS.cursos : CARTAZ_TEXTOS.gratuitos}</Text>
          </View>
        </View>

        {capa ? <Image src={capa} style={styles.capa} /> : null}

        <Text style={[styles.titulo, { fontSize: tamanhoDoTitulo }]} hyphenationCallback={semHifen}>{titulo}</Text>
        {instrutores.length > 0 ? (
          <Text style={styles.instrutor}>
            <Text style={styles.bold}>{instrutores.length > 1 ? CARTAZ_TEXTOS.instrutores : CARTAZ_TEXTOS.instrutor} </Text>
            {juntarComE(instrutores)}
          </Text>
        ) : null}

        {objetivo.length > 0 ? (
          <View style={styles.bloco}>
            <Text style={styles.rotulo}>{CARTAZ_TEXTOS.objetivo}</Text>
            <Text style={[styles.objetivo, { fontSize: tamanhoDoObjetivo(textoDoObjetivo(objetivo)) }]} hyphenationCallback={semHifen}>
              {objetivo.map((t, i) => (
                <Text key={i} style={t.titulo ? styles.bold : undefined}>{`${i > 0 ? ' ' : ''}${t.texto}`}</Text>
              ))}
            </Text>
          </View>
        ) : null}

        {quando.tipo === 'periodo' ? (
          <View style={styles.datas}>
            <View style={styles.data}>
              <Text style={styles.dataRotulo}>{CARTAZ_TEXTOS.inicio}</Text>
              <Text style={styles.dataValor}>{quando.inicio}</Text>
            </View>
            <View style={styles.data}>
              <Text style={styles.dataRotulo}>{CARTAZ_TEXTOS.termino}</Text>
              <Text style={styles.dataValor}>{quando.termino}</Text>
            </View>
            {quando.horario ? (
              <View style={styles.data}>
                <Text style={styles.dataRotulo}>{CARTAZ_TEXTOS.horario}</Text>
                <Text style={styles.dataValor}>{quando.horario}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.bloco}>
            <Text style={styles.rotulo}>{CARTAZ_TEXTOS.dias}</Text>
            {quando.linhas.map(l => <Text key={l} style={styles.dia}>{l}</Text>)}
            {quando.mais > 0 ? (
              <Text style={styles.dia}>{`e mais ${quando.mais} dias: a programação completa está no site.`}</Text>
            ) : null}
          </View>
        )}

        <View style={styles.info}>
          {course.location ? (
            <Text style={styles.infoLinha}><Text style={styles.bold}>{CARTAZ_TEXTOS.local} </Text>{course.location}</Text>
          ) : null}
          {prazo ? (
            <Text style={styles.infoLinha}><Text style={styles.bold}>{CARTAZ_TEXTOS.prazo} </Text>{prazo}</Text>
          ) : null}
          {preco ? <Text style={styles.valor}>{`${CARTAZ_TEXTOS.valor} ${preco}`}</Text> : null}
        </View>

        {/* O que sobra da folha fica entre o conteúdo e o rodapé, que vai sempre para o pé. */}
        <View style={styles.espaco} />

        <View style={styles.rodape}>
          <View style={styles.rodapeLado}>
            <Text style={styles.rodapeRotulo}>{CARTAZ_TEXTOS.preInscricao}</Text>
            <Text style={styles.site}>{site}</Text>
          </View>
          <View style={[styles.rodapeLado, { alignItems: 'flex-end' }]}>
            <Text style={[styles.rodapeTexto, styles.bold]}>{CARTAZ_TEXTOS.sindicato}</Text>
            {endereco.map(l => <Text key={l} style={styles.rodapeTexto}>{l}</Text>)}
            {org.phone ? <Text style={styles.rodapeTexto}>{`${CARTAZ_TEXTOS.telefone} ${org.phone}`}</Text> : null}
          </View>
        </View>
      </Page>
    </Document>
  )
}

/**
 * Baixa a capa do curso e devolve como data URL, para o PDF não depender de a imagem
 * carregar no meio da montagem. Só JPEG e PNG (o react-pdf não lê WebP); qualquer falha
 * devolve null, e o cartaz sai sem a capa (quem gerou é avisado).
 */
export async function carregarCapa(url: string | null | undefined): Promise<string | null> {
  if (!url) return null
  try {
    const resposta = await fetch(url)
    if (!resposta.ok) return null
    const blob = await resposta.blob()
    if (!/^image\/(jpeg|png)$/.test(blob.type)) return null
    return await new Promise<string | null>(resolve => {
      const leitor = new FileReader()
      leitor.onload = () => resolve(typeof leitor.result === 'string' ? leitor.result : null)
      leitor.onerror = () => resolve(null)
      leitor.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

/**
 * Gera o cartaz e baixa o PDF ("cartaz-<curso>.pdf"). `faltouCapa` = o curso tem capa, mas
 * ela não carregou e o cartaz saiu sem; curso sem capa não conta.
 */
export async function downloadCartazPdf(
  course: CartazCourse & { coverImage?: string | null },
  org: CartazOrg,
  site: string,
): Promise<{ faltouCapa: boolean }> {
  const capa = await carregarCapa(course.coverImage)
  const blob = await pdf(<CartazDocument course={course} org={org} site={site} capa={capa} />).toBlob()
  saveBlob(blob, nomeDoArquivoCartaz(course.title))
  return { faltouCapa: !!course.coverImage && !capa }
}
