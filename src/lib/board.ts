// Diretoria no site (decisão 009): os tipos da API, a lista fixa dos grupos e as
// regras puras que o painel (Configurações › Diretoria) e a página Sobre usam.
// Quem decide qual gestão é a atual é a API (`status`); aqui só se agrupa,
// ordena e escreve.

import { formatDateFromString } from '@/utils/format-data-from-string'

/**
 * Grupos da diretoria, na ordem em que aparecem no site. Lista fixa, IGUAL à do
 * backend (`lib/board-sections.ts` de lá): mudou uma, mude a outra. Um item por
 * linha, com o valor como primeiro texto entre aspas (é assim que o teste das
 * listas fixas do backend lê este arquivo).
 */
export const BOARD_SECTIONS = [
  { value: 'DIRETORIA', label: 'Diretoria executiva' },
  { value: 'CONSELHO_FISCAL', label: 'Conselho fiscal' },
  { value: 'DELEGADOS', label: 'Delegados representantes' },
] as const

export type BoardSection = (typeof BOARD_SECTIONS)[number]['value']

/** Rótulo do grupo; valor fora da lista (grupo novo no backend) sai como veio. */
export function boardSectionLabel(section: string): string {
  return BOARD_SECTIONS.find(s => s.value === section)?.label ?? section
}

/** Sugestões do campo Cargo (o cargo é texto livre: vai para o site como digitado). */
export const BOARD_POSITION_SUGGESTIONS = [
  'Presidente',
  'Vice-presidente',
  'Secretário',
  '2º Secretário',
  'Tesoureiro',
  '2º Tesoureiro',
  'Membro efetivo',
  'Delegado representante',
] as const

// ─── Tipos da API (back CLAUDE.md, "Diretoria") ──────────────────────────────

export type BoardTermStatus = 'CURRENT' | 'UPCOMING' | 'PAST' | 'DRAFT'

export type BoardMember = {
  id: string
  userDataId: string
  /** Uma chave de BOARD_SECTIONS (string, para não quebrar com grupo novo no backend). */
  section: string
  position: string | null
  isSubstitute: boolean
  showPhoto: boolean
  order: number
  person: { id: string; name: string; avatar: string | null }
}

export type BoardTerm = {
  id: string
  name: string
  /** "AAAA-MM-DD" (data pura, decisão 004). */
  startDate: string
  endDate: string
  isPublished: boolean
  status: BoardTermStatus
  /** O fim do mandato é antes de hoje: só para o aviso do painel. */
  mandateEnded: boolean
  members: BoardMember[]
  createdAt: string
  updatedAt: string
}

export type BoardTermBody = { name: string; startDate: string; endDate: string; isPublished?: boolean }
export type BoardMemberBody = {
  userDataId: string
  section: string
  position?: string | null
  isSubstitute?: boolean
  showPhoto?: boolean
}
export type BoardMemberPatch = Partial<Omit<BoardMemberBody, 'userDataId'>>

/** GET /board: a gestão atual para o site. Sem gestão atual, `{ term: null, groups: [] }`. */
export type PublicBoardMember = { name: string; position: string | null; isSubstitute: boolean; photo: string | null }
export type PublicBoardGroup = { section: string; label: string; members: PublicBoardMember[] }
export type PublicBoard = {
  term: { name: string; startDate: string; endDate: string } | null
  groups: PublicBoardGroup[]
}

// ─── Textos ──────────────────────────────────────────────────────────────────

/** "01/01/2024 a 31/12/2027". */
export function termPeriodLabel(term: { startDate: string; endDate: string }): string {
  return `${formatDateFromString(term.startDate)} a ${formatDateFromString(term.endDate)}`
}

/** O selo de cada situação no painel. */
export function termStatusLabel(term: Pick<BoardTerm, 'status' | 'startDate'>): string {
  switch (term.status) {
    case 'CURRENT': return 'No site agora'
    case 'UPCOMING': return `Entra no site em ${formatDateFromString(term.startDate)}`
    case 'PAST': return 'Encerrada'
    case 'DRAFT': return 'Rascunho: não aparece no site'
  }
}

/** O tom do selo: a atual em verde; a próxima com a linha; encerrada e rascunho neutros. */
export function termStatusTone(status: BoardTermStatus): 'success' | 'outline' | 'neutral' {
  if (status === 'CURRENT') return 'success'
  if (status === 'UPCOMING') return 'outline'
  return 'neutral'
}

/** O aviso da gestão atual com o mandato vencido (`mandateEnded`); `null` sem aviso. */
export function mandateEndedNotice(term: Pick<BoardTerm, 'status' | 'mandateEnded' | 'endDate'>): string | null {
  if (term.status !== 'CURRENT' || !term.mandateEnded) return null
  return `O mandato terminou em ${formatDateFromString(term.endDate)}. A gestão continua no site até outra ser publicada.`
}

/** O aviso depois de "Publicar no site", pela situação que a API devolveu. */
export function publishedMessage(term: Pick<BoardTerm, 'name' | 'status' | 'startDate'>): string {
  switch (term.status) {
    case 'CURRENT': return `"${term.name}" está no site.`
    case 'UPCOMING': return `"${term.name}" entra no site em ${formatDateFromString(term.startDate)}.`
    case 'PAST': return `"${term.name}" foi publicada, mas o site mostra uma gestão mais nova.`
    case 'DRAFT': return `"${term.name}" não aparece no site.`
  }
}

/** "1 membro", "12 membros". */
export function membersCountLabel(n: number): string {
  return n === 1 ? '1 membro' : `${n} membros`
}

/** O cargo na linha do painel. */
export function memberPositionLabel(m: Pick<BoardMember, 'position'>): string {
  return m.position?.trim() || 'Sem cargo'
}

// ─── Agrupar e ordenar ───────────────────────────────────────────────────────

export type BoardBucket = { holders: BoardMember[]; substitutes: BoardMember[] }
export type BoardGroup = BoardBucket & { section: string; label: string }

/**
 * Os membros de uma gestão por grupo, na ordem do site: os grupos da lista fixa
 * (todos, mesmo vazios, para o painel dizer "Ninguém neste grupo.") e, depois,
 * algum grupo que a lista daqui ainda não conhece. Em cada grupo, titulares e
 * suplentes, cada parte pela `order` (no empate, a ordem em que vieram).
 */
export function groupMembers(members: readonly BoardMember[]): BoardGroup[] {
  const known: string[] = BOARD_SECTIONS.map(s => s.value)
  const extra = [...new Set(members.map(m => m.section).filter(s => !known.includes(s)))]
  const sorted = members
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.order - b.m.order || a.i - b.i)
    .map(x => x.m)
  return [...known, ...extra].map(section => {
    const inSection = sorted.filter(m => m.section === section)
    return {
      section,
      label: boardSectionLabel(section),
      holders: inSection.filter(m => !m.isSubstitute),
      substitutes: inSection.filter(m => m.isSubstitute),
    }
  })
}

/** Os ids na ordem do site (grupo, titulares, suplentes): o corpo do `reorder`. */
export function orderedIds(groups: readonly BoardGroup[]): string[] {
  return groups.flatMap(g => [...g.holders, ...g.substitutes].map(m => m.id))
}

/**
 * Subir (-1) ou descer (+1) um membro: troca com o vizinho do MESMO grupo e da
 * mesma parte (titulares ou suplentes) e devolve a lista inteira de ids, na
 * ordem do site, para `PATCH …/members/reorder`. O primeiro não sobe e o último
 * não desce: `null`.
 */
export function moveInBucket(members: readonly BoardMember[], memberId: string, direction: -1 | 1): string[] | null {
  const groups = groupMembers(members)
  for (const g of groups) {
    for (const part of ['holders', 'substitutes'] as const) {
      const list = g[part]
      const i = list.findIndex(m => m.id === memberId)
      if (i < 0) continue
      const j = i + direction
      if (j < 0 || j >= list.length) return null
      const moved = [...list]
      ;[moved[i], moved[j]] = [moved[j], moved[i]]
      return orderedIds(groups.map(x => (x === g ? { ...x, [part]: moved } : x)))
    }
  }
  return null
}

/** Os membros com a `order` da lista de ids (a resposta otimista do `reorder`). */
export function applyOrder(members: readonly BoardMember[], order: readonly string[]): BoardMember[] {
  const pos = new Map(order.map((id, i) => [id, i]))
  return members
    .map(m => (pos.has(m.id) ? { ...m, order: pos.get(m.id)! } : m))
    .sort((a, b) => a.order - b.order)
}

/** A gestão que o painel abre escolhida: a atual; sem atual, a mais recente (a primeira da lista). */
export function initialTermId(terms: readonly Pick<BoardTerm, 'id' | 'status'>[]): string | null {
  return terms.find(t => t.status === 'CURRENT')?.id ?? terms[0]?.id ?? null
}

// ─── Formulário da gestão (as regras da API, para avisar antes de enviar) ─────

/** Espaços das pontas tirados e os do meio juntados, como a API grava. */
export function normalizeTermName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

/** A primeira regra que o formulário da gestão quebra (o texto da API); `null` se está tudo certo. */
export function validateTermForm(form: { name: string; startDate: string; endDate: string }): string | null {
  const name = normalizeTermName(form.name)
  if (name.length < 2 || name.length > 80) return 'Dê um nome à gestão (de 2 a 80 letras).'
  if (!form.startDate || !form.endDate) return 'Informe o início e o fim do mandato.'
  const a = YMD.exec(form.startDate)
  const b = YMD.exec(form.endDate)
  const yearOk = (m: RegExpExecArray | null) => !!m && Number(m[1]) >= 1900 && Number(m[1]) <= 2999
  if (!yearOk(a) || !yearOk(b)) return 'Data inválida: use AAAA-MM-DD, com ano entre 1900 e 2999.'
  if (form.endDate < form.startDate) return 'O fim do mandato precisa ser no mesmo dia do início ou depois.'
  // O mesmo dia 10 anos depois ainda vale (a regra da API).
  const limit = `${String(Number(a![1]) + 10).padStart(4, '0')}-${a![2]}-${a![3]}`
  if (form.endDate > limit) return 'O mandato passa de 10 anos. Confira as datas.'
  return null
}

/** Cargo como a API grava: espaços juntados; vazio vira `null`. */
export function normalizePosition(position: string): string | null {
  const v = position.trim().replace(/\s+/g, ' ')
  return v ? v : null
}

// ─── Site ────────────────────────────────────────────────────────────────────

/** A seção do site só existe com gestão atual E pelo menos um membro. */
export function publicBoardHasMembers(board: PublicBoard | undefined): boolean {
  return !!board?.term && (board.groups ?? []).some(g => (g.members ?? []).length > 0)
}

/** Um grupo do site separado em titulares e suplentes (a API já manda na ordem). */
export function splitPublicGroup(group: PublicBoardGroup): { holders: PublicBoardMember[]; substitutes: PublicBoardMember[] } {
  const members = group.members ?? []
  return { holders: members.filter(m => !m.isSubstitute), substitutes: members.filter(m => m.isSubstitute) }
}
