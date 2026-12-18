// Documentos do site (decisão 012, parte A): os tipos da API, as regras puras do
// painel (/admin/documentos) e da página /documentos. Contrato: back CLAUDE.md,
// "Documentos do site". Quem decide se a convenção está vigente é a API
// (`isCurrent`, pelo dia de Brasília); aqui só se agrupa, ordena e escreve.

import { API_BASE } from '@/lib/api'
import { brasiliaToday } from '@/lib/brasilia-time'
import { CONVENCOES, documentCategory, documentCategoryLabel, documentCategoryRank } from '@/lib/document-categories'
import { formatDateFromString } from '@/utils/format-data-from-string'

// ─── Tipos da API ────────────────────────────────────────────────────────────

/** `PUBLISHED` = no site; `DRAFT` = rascunho com PDF; `NO_FILE` = rascunho ainda sem PDF. */
export type PublicDocumentStatus = 'PUBLISHED' | 'DRAFT' | 'NO_FILE'

/** O documento no painel (lista, POST, PATCH e envio do PDF). Datas puras "AAAA-MM-DD" ou null. */
export type AdminPublicDocument = {
  id: string
  category: string
  title: string
  description: string | null
  validFrom: string | null
  validUntil: string | null
  registrationNumber: string | null
  protocolDate: string | null
  isPublished: boolean
  status: PublicDocumentStatus
  isCurrent: boolean
  /** O fim da vigência é antes de hoje (só informa). */
  validityEnded: boolean
  file: { originalName: string; size: number; uploadedAt: string } | null
  createdById: string | null
  updatedById: string | null
  createdAt: string
  updatedAt: string
}

/** Corpo do POST (sem arquivo) e do PATCH (tudo opcional; `null` limpa os opcionais). */
export type PublicDocumentBody = {
  category?: string
  title?: string
  description?: string | null
  validFrom?: string | null
  validUntil?: string | null
  registrationNumber?: string | null
  protocolDate?: string | null
  isPublished?: boolean
}

/** Um documento publicado (GET /public-documents): nunca quem enviou nem o nome original do arquivo. */
export type PublicDocumentItem = {
  id: string
  title: string
  description: string | null
  validFrom: string | null
  validUntil: string | null
  isCurrent: boolean
  registrationNumber: string | null
  protocolDate: string | null
  /** `url` é o caminho na API ("/public-documents/…/file?v=…"): o site põe o prefixo. */
  file: { name: string; size: number; url: string }
}

export type PublicDocumentGroup = { category: string; label: string; documents: PublicDocumentItem[] }
export type PublicDocumentsResponse = { groups: PublicDocumentGroup[] }

// ─── Limites e mensagens (os da API, para avisar antes de enviar) ────────────

/** Teto de um PDF (o estatuto do site antigo tem 5,6 MB). */
export const PUBLIC_PDF_MAX_BYTES = 10 * 1024 * 1024

export const DOCUMENT_MESSAGES = {
  title: 'Dê um título ao documento (de 3 a 150 letras).',
  description: 'A descrição pode ter até 300 letras.',
  registration: 'O nº de registro pode ter até 40 letras.',
  date: 'Data inválida: use AAAA-MM-DD, com ano entre 1900 e 2999.',
  validity: 'O fim da vigência precisa ser no mesmo dia do início ou depois.',
  publishWithoutFile: 'Envie o PDF antes de publicar o documento.',
  emptyFile: 'Arquivo vazio.',
  tooBig: 'O PDF pode ter até 10 MB. Reduza o arquivo e envie de novo.',
  notPdf: 'O arquivo não é um PDF. Envie o documento em PDF.',
} as const

/** O lembrete da LGPD (decisão 012, A6), acima do campo do arquivo. */
export const DOCUMENT_LGPD_REMINDER =
  'Este PDF fica aberto para qualquer pessoa baixar. Confira se ele não tem CPF, RG, endereço, telefone ou documento pessoal de alguém.'

// ─── Textos ──────────────────────────────────────────────────────────────────

/** "1,2 MB" ou "265 KB" (a mesma conta da API). */
export function fileSizeLabel(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(1).replace('.', ',')} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

const yearOf = (ymd: string | null) => (ymd && /^\d{4}-/.test(ymd) ? ymd.slice(0, 4) : null)

/** O período da convenção pelos anos: "2026/2027"; no mesmo ano, "2026"; sem data, `null`. */
export function periodLabel(doc: { validFrom: string | null; validUntil: string | null }): string | null {
  const a = yearOf(doc.validFrom)
  const b = yearOf(doc.validUntil)
  if (a && b) return a === b ? a : `${a}/${b}`
  return a ?? b
}

/**
 * A vigência ou a data do documento, como o painel mostra: "01/05/2026 a
 * 30/04/2027" (convenção), "A partir de 01/05/2026", "Até 30/04/2027" ou só a
 * data (as outras categorias). Sem data, `null`.
 */
export function documentDateLabel(doc: { category: string; validFrom: string | null; validUntil: string | null }): string | null {
  const from = doc.validFrom ? formatDateFromString(doc.validFrom) : null
  const until = doc.validUntil ? formatDateFromString(doc.validUntil) : null
  if (documentCategory(doc.category).dates === 'single' && !until) return from
  if (from && until) return `${from} a ${until}`
  if (from) return `A partir de ${from}`
  if (until) return `Até ${until}`
  return null
}

/** O selo da situação no painel. */
export function documentStatusLabel(status: PublicDocumentStatus): string {
  switch (status) {
    case 'PUBLISHED': return 'No site'
    case 'DRAFT': return 'Rascunho'
    case 'NO_FILE': return 'Sem PDF'
  }
}

export function documentStatusTone(status: PublicDocumentStatus): 'success' | 'neutral' | 'warning' {
  if (status === 'PUBLISHED') return 'success'
  if (status === 'DRAFT') return 'neutral'
  return 'warning'
}

/** O arquivo na linha do painel: "cct.pdf · 1,2 MB". */
export function adminFileLabel(file: AdminPublicDocument['file']): string | null {
  return file ? `${file.originalName} · ${fileSizeLabel(file.size)}` : null
}

/** O endereço do PDF no site: o caminho da API com o prefixo (`/api` na própria origem). */
export function publicFileHref(file: { url: string }): string {
  return `${API_BASE}${file.url}`
}

// ─── Agrupar e ordenar ───────────────────────────────────────────────────────

/** Comparação de texto pelo código (datas "AAAA-MM-DD" e ISO ficam na ordem certa). */
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** O que a ordem lê; sem `category` (os itens de um grupo do site), só a data e o título. */
type Sortable = { category?: string; validFrom: string | null; title: string; createdAt?: string }

/**
 * A ordem do site e do painel (a mesma da API): categoria na ordem da lista
 * fixa; dentro dela, `validFrom` do mais novo para o mais antigo (sem data por
 * último), depois o título, depois o mais antigo cadastrado. A API já manda
 * assim: ordenar de novo só garante a tela se ela mudar.
 */
export function sortDocuments<T extends Sortable>(docs: readonly T[]): T[] {
  return docs
    .map((d, i) => ({ d, i }))
    .sort((x, y) => {
      const a = x.d
      const b = y.d
      return documentCategoryRank(a.category ?? '') - documentCategoryRank(b.category ?? '')
        || cmp(a.category ?? '', b.category ?? '')
        || cmp(b.validFrom ?? '', a.validFrom ?? '')
        || a.title.localeCompare(b.title, 'pt-BR')
        || cmp(a.createdAt ?? '', b.createdAt ?? '')
        || x.i - y.i
    })
    .map(x => x.d)
}

export type AdminDocumentGroup = { category: string; label: string; documents: AdminPublicDocument[] }

/** Os documentos do painel por categoria, na ordem do site; categoria sem documento não aparece. */
export function groupAdminDocuments(docs: readonly AdminPublicDocument[], category?: string): AdminDocumentGroup[] {
  const groups: AdminDocumentGroup[] = []
  for (const d of sortDocuments(docs.filter(x => !category || x.category === category))) {
    const last = groups[groups.length - 1]
    if (last && last.category === d.category) last.documents.push(d)
    else groups.push({ category: d.category, label: documentCategoryLabel(d.category), documents: [d] })
  }
  return groups
}

/**
 * A faixa de aviso do painel: só quando a convenção mais recente já venceu e
 * nenhuma está vigente (convenção antiga vencida é normal e não avisa).
 */
export function expiredConventionNotice(docs: readonly AdminPublicDocument[]): string | null {
  const conventions = sortDocuments(docs.filter(d => d.category === CONVENCOES))
  if (conventions.length === 0 || conventions.some(d => d.isCurrent)) return null
  const latest = conventions[0]
  if (!latest.validityEnded || !latest.validUntil) return null
  return `A convenção mais recente venceu em ${formatDateFromString(latest.validUntil)}. Quando a nova for registrada, cadastre aqui.`
}

// ─── Site: a convenção em destaque ───────────────────────────────────────────

export type ConventionHighlight = {
  /** A vigente; sem vigente, a mais recente. */
  featured: PublicDocumentItem
  /** O fim da vigência do destaque já passou (sem nenhuma vigente). */
  featuredEnded: boolean
  /** As outras, da mais nova para a mais antiga. */
  others: PublicDocumentItem[]
  /** Alguma das outras começa depois do destaque (uma convenção futura): o título não pode ser "Anteriores". */
  othersIncludeNewer: boolean
}

/** Separa a convenção em destaque das outras. Sem convenção, `null`. */
export function conventionHighlight(
  documents: readonly PublicDocumentItem[],
  today: string = brasiliaToday(),
): ConventionHighlight | null {
  const sorted = sortDocuments(documents)
  if (sorted.length === 0) return null
  // Duas vigentes ao mesmo tempo (um aditivo): a de início mais recente, a primeira da ordem.
  const featured = sorted.find(d => d.isCurrent) ?? sorted[0]
  const others = sorted.filter(d => d !== featured)
  const start = featured.validFrom ?? ''
  return {
    featured,
    featuredEnded: !featured.isCurrent && !!featured.validUntil && featured.validUntil < today,
    others,
    othersIncludeNewer: others.some(o => (o.validFrom ?? '') > start),
  }
}

// ─── Formulário (as regras da API, para avisar antes de enviar) ──────────────

export type DocumentForm = {
  category: string
  title: string
  description: string
  validFrom: string
  validUntil: string
  registrationNumber: string
  protocolDate: string
  isPublished: boolean
}

/** Espaços das pontas tirados e os do meio juntados, como a API grava. */
export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ')
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

function validYmd(v: string): boolean {
  const m = YMD.exec(v)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (y < 1900 || y > 2999) return false
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

/** A primeira regra que o formulário quebra (o texto da API); `null` se está tudo certo. */
export function validateDocumentForm(form: DocumentForm, hasFile: boolean): string | null {
  const title = normalizeTitle(form.title)
  if (title.length < 3 || title.length > 150) return DOCUMENT_MESSAGES.title
  if (form.description.trim().length > 300) return DOCUMENT_MESSAGES.description
  const cat = documentCategory(form.category)
  if (cat.registration && form.registrationNumber.trim().length > 40) return DOCUMENT_MESSAGES.registration
  const dates = [form.validFrom, cat.dates === 'validity' ? form.validUntil : '', cat.registration ? form.protocolDate : '']
  if (dates.some(d => d && !validYmd(d))) return DOCUMENT_MESSAGES.date
  if (cat.dates === 'validity' && form.validFrom && form.validUntil && form.validUntil < form.validFrom) {
    return DOCUMENT_MESSAGES.validity
  }
  if (form.isPublished && !hasFile) return DOCUMENT_MESSAGES.publishWithoutFile
  return null
}

/**
 * O corpo do POST/PATCH a partir do formulário. Os campos que a categoria não
 * mostra vão como `null` na edição (senão um dado escondido iria ao site) e
 * ficam de fora na criação. `isPublished` não entra: quem decide quando mandar
 * é o diálogo (só depois do PDF).
 */
export function documentBody(form: DocumentForm, editing: boolean): PublicDocumentBody {
  const cat = documentCategory(form.category)
  const opt = (v: string) => (v.trim() ? v.trim() : null)
  const fields: PublicDocumentBody = {
    category: form.category,
    title: normalizeTitle(form.title),
    description: opt(form.description),
    validFrom: opt(form.validFrom),
    validUntil: cat.dates === 'validity' ? opt(form.validUntil) : null,
    registrationNumber: cat.registration ? opt(form.registrationNumber) : null,
    protocolDate: cat.registration ? opt(form.protocolDate) : null,
  }
  if (editing) return fields
  // Na criação, só o que tem valor (a API não precisa dos nulls).
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null)) as PublicDocumentBody
}

/** O formulário de um documento (ou vazio, na categoria dada). */
export function documentForm(doc: AdminPublicDocument | null, category: string): DocumentForm {
  return {
    category: doc?.category ?? category,
    title: doc?.title ?? '',
    description: doc?.description ?? '',
    validFrom: doc?.validFrom ?? '',
    validUntil: doc?.validUntil ?? '',
    registrationNumber: doc?.registrationNumber ?? '',
    protocolDate: doc?.protocolDate ?? '',
    // Ao criar, vem desligada: a equipe confere o PDF e só então publica.
    isPublished: doc?.isPublished ?? false,
  }
}

/**
 * Conferência do arquivo antes de enviar: vazio, tamanho e extensão (ou tipo).
 * A API confere de novo pela assinatura do arquivo (`%PDF-`).
 */
export function validatePdfFile(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  if (!isPdf) return DOCUMENT_MESSAGES.notPdf
  if (file.size === 0) return DOCUMENT_MESSAGES.emptyFile
  if (file.size > PUBLIC_PDF_MAX_BYTES) return DOCUMENT_MESSAGES.tooBig
  return null
}
