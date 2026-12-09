import type { Course, CourseSession } from '@/@types/course'
import {
  addDaysYmd, daysBetweenYmd, toWallIso, wallDate, wallDayLabel, wallEndLabel, wallTime, weekdayShort,
} from '@/lib/brasilia-time'

// Programação do curso (decisão 008): vários horários por dia, cada um numa sala
// do Sindicato ou num local externo. Funções PURAS do editor do formulário, do
// corpo que vai para a API e da leitura que o site e os PDFs fazem. Os horários
// são hora de parede (decisão 004): nada aqui usa o fuso do navegador.
//
// O editor guarda os dias pela DISTÂNCIA do primeiro (`offset`) e a data do
// primeiro dia à parte (`start`, o "Começa em"). Assim "Começa em" muda a data
// de todos os dias mantendo a distância entre eles, e o "Duplicar curso" copia
// a programação inteira sem data nenhuma até a pessoa escolher o primeiro dia.

// ── Tipos do formulário ─────────────────────────────────────────────────────

/** Lugar de uma linha: sala do Sindicato (`roomId` vazio = ainda não escolhida) ou local externo. */
export type PlaceForm =
  | {
      kind: 'ROOM'
      roomId: string
      /** Nome da sala gravada, para mostrar a sala que saiu da lista (excluída). */
      roomName?: string
    }
  | { kind: 'EXTERNAL'; name: string; description: string }

/** Uma linha do editor: início e término ("HH:MM"; o término pode ser "24:00") e o lugar. */
export type ScheduleRowForm = {
  key: string
  /** Horário que já existe na API (só na edição). */
  id?: string
  start: string
  end: string
  place: PlaceForm
}

/** Um dia do editor, pela distância em dias do primeiro dia. */
export type ScheduleDayForm = { key: string; offset: number; rows: ScheduleRowForm[] }

/** A programação inteira do formulário. */
export type ScheduleForm = {
  /** O primeiro dia ("AAAA-MM-DD"); vazio no "Duplicar curso" até a pessoa escolher. */
  start: string
  days: ScheduleDayForm[]
}

/** Um horário no corpo do POST/PATCH (decisão 008, 6.1). */
export type CourseSessionInput = {
  id?: string
  startTime: string
  endTime: string
  roomId?: string
  externalPlace?: { name: string; description?: string | null }
}

/** O que a API devolve em `conflicts[]` quando a sala está ocupada (400 no POST, 409 no PATCH). */
export type ScheduleConflict = {
  index: number
  startTime: string
  endTime: string
  roomId?: string | null
  roomName?: string | null
  occupant?: {
    kind: 'COURSE' | 'EVENT' | 'MEETING'
    id?: string
    title: string
    startTime: string
    endTime: string
  } | null
}

export type RoomLike = { id: string; name: string; maxCapacity?: number }

// ── Chaves das linhas e dos dias ────────────────────────────────────────────

let seq = 0
/** Chave nova para o React (dias e linhas do editor). */
export function newKey(prefix = 'k'): string {
  seq += 1
  return `${prefix}${seq}`
}

export function emptyRow(place: PlaceForm = { kind: 'ROOM', roomId: '' }, start = ''): ScheduleRowForm {
  return { key: newKey('r'), start, end: '', place: clonePlace(place) }
}

/** Curso novo: um dia (sem data) com uma linha vazia. */
export function emptySchedule(): ScheduleForm {
  return { start: '', days: [{ key: newKey('d'), offset: 0, rows: [emptyRow()] }] }
}

function clonePlace(place: PlaceForm): PlaceForm {
  return place.kind === 'ROOM'
    ? { kind: 'ROOM', roomId: place.roomId, ...(place.roomName ? { roomName: place.roomName } : {}) }
    : { kind: 'EXTERNAL', name: place.name, description: place.description }
}

/** Cópia da linha, sem o id (vira horário novo). */
function copyRow(row: ScheduleRowForm): ScheduleRowForm {
  return { key: newKey('r'), start: row.start, end: row.end, place: clonePlace(row.place) }
}

// ── Horas e datas ───────────────────────────────────────────────────────────

const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidHm(hm: string): boolean {
  return HM_RE.test(hm)
}

function isValidEnd(hm: string): boolean {
  return hm === '24:00' || HM_RE.test(hm)
}

/** "08:30" → 510; "24:00" → 1440. */
export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

/** Data do dia do editor ("" sem o "Começa em"). */
export function dayDate(form: ScheduleForm, day: ScheduleDayForm): string {
  return form.start ? addDaysYmd(form.start, day.offset) : ''
}

/** "seg, 05/10" (ou "Dia 2" quando ainda não há data). */
export function dayHeading(form: ScheduleForm, day: ScheduleDayForm): string {
  const date = dayDate(form, day)
  if (!date) return `Dia ${day.offset + 1}`
  return `${weekdayShort(date)}, ${wallDayLabel(date)}`
}

/** "No dia 05/10" das mensagens (ou "No dia 2" sem data). */
function dayRef(form: ScheduleForm, day: ScheduleDayForm): string {
  const date = dayDate(form, day)
  return date ? `No dia ${wallDayLabel(date)}` : `No dia ${day.offset + 1}`
}

function rowMinutes(row: ScheduleRowForm): number | null {
  if (!isValidHm(row.start) || !isValidEnd(row.end)) return null
  const diff = hmToMinutes(row.end) - hmToMinutes(row.start)
  return diff > 0 ? diff : null
}

/** Soma dos horários completos, em horas (pode ter fração: 7,5). */
export function sumHours(form: ScheduleForm): number {
  let minutes = 0
  for (const day of form.days) for (const row of day.rows) minutes += rowMinutes(row) ?? 0
  return minutes / 60
}

/** "7,5 h", "24 h". */
export function hoursLabel(hours: number): string {
  const rounded = Math.round(hours * 10) / 10
  return `${rounded.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`
}

/** O total do topo do editor: "3 dias · 24 h". */
export function scheduleSummary(form: ScheduleForm): string {
  const days = form.days.filter(d => d.rows.length > 0).length
  return `${days} ${days === 1 ? 'dia' : 'dias'} · ${hoursLabel(sumHours(form))}`
}

// ── Montar o editor ─────────────────────────────────────────────────────────

/**
 * Horários equivalentes a um bloco "início → término" (a regra da conversão dos
 * cursos que já existiam, decisão 008 item 4, a mesma do back): um horário por
 * dia com a hora de início e a de término; quando a hora de término é menor ou
 * igual à de início, o bloco contínuo cortado na meia-noite. Término antes ou
 * igual ao início → nenhum horário.
 */
export function entriesFromBlock(startIso: string, endIso: string): { startTime: string; endTime: string }[] {
  const ini = Date.parse(startIso)
  const fim = Date.parse(endIso)
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim <= ini) return []
  const firstDay = wallDate(startIso)
  const days = daysBetweenYmd(firstDay, wallDate(endIso))
  const sameHours = wallTime(endIso) > wallTime(startIso)
  const out: { startTime: string; endTime: string }[] = []
  for (let n = 0; n <= days; n++) {
    const day = addDaysYmd(firstDay, n)
    let s: string
    let e: string
    if (sameHours) {
      s = toWallIso(day, wallTime(startIso))
      e = toWallIso(day, wallTime(endIso))
    } else {
      const dayStart = toWallIso(day, '00:00')
      const nextStart = toWallIso(addDaysYmd(day, 1), '00:00')
      s = Date.parse(dayStart) > ini ? dayStart : startIso
      e = Date.parse(nextStart) < fim ? nextStart : endIso
    }
    if (Date.parse(e) > Date.parse(s)) out.push({ startTime: s, endTime: e })
  }
  return out
}

/** Horários da API → editor (agrupados por dia, em ordem). `keepIds` só na edição. */
export function scheduleFromSessions(sessions: CourseSession[], keepIds: boolean): ScheduleForm {
  const sorted = [...sessions].sort((a, b) => a.startTime.localeCompare(b.startTime))
  if (sorted.length === 0) return emptySchedule()
  const start = wallDate(sorted[0].startTime)
  const byOffset = new Map<number, ScheduleDayForm>()
  for (const s of sorted) {
    const offset = daysBetweenYmd(start, wallDate(s.startTime))
    let day = byOffset.get(offset)
    if (!day) {
      day = { key: newKey('d'), offset, rows: [] }
      byOffset.set(offset, day)
    }
    const place: PlaceForm = s.place.kind === 'EXTERNAL'
      ? { kind: 'EXTERNAL', name: s.place.name, description: s.place.description ?? '' }
      : { kind: 'ROOM', roomId: s.place.id, roomName: s.place.name }
    day.rows.push({
      key: newKey('r'),
      ...(keepIds ? { id: s.id } : {}),
      start: wallTime(s.startTime),
      end: wallEndLabel(s.endTime, s.startTime),
      place,
    })
  }
  return { start, days: [...byOffset.values()].sort((a, b) => a.offset - b.offset) }
}

/**
 * A programação do curso para o editor. Com a API de antes da F3 (sem
 * `schedule`), monta pelos campos antigos com a mesma regra da conversão
 * (decisão 008, 6.2); a sala vem do `roomId` ou, sem ele, pelo nome (`location`).
 */
export function scheduleFromCourse(course: Course, rooms?: RoomLike[], keepIds = true): ScheduleForm {
  if (Array.isArray(course.schedule) && course.schedule.length > 0) {
    return scheduleFromSessions(course.schedule, keepIds)
  }
  if (!course.startDate || !course.endDate) return emptySchedule()
  const roomId = course.roomId ?? rooms?.find(r => r.name === course.location)?.id ?? ''
  const blocks = entriesFromBlock(
    toWallIso(course.startDate.slice(0, 10), course.startTime || '00:00'),
    toWallIso(course.endDate.slice(0, 10), course.endTime || '00:00'),
  )
  if (blocks.length === 0) return emptySchedule()
  return scheduleFromSessions(blocks.map((b, i) => ({
    id: `bloco-${i}`,
    ...b,
    place: { kind: 'ROOM', id: roomId, name: course.location ?? '', description: null },
  })), false)
}

/** "Duplicar curso": os mesmos horários e lugares, sem ids e sem a data do primeiro dia. */
export function scheduleForDuplicate(course: Course, rooms?: RoomLike[]): ScheduleForm {
  const form = scheduleFromCourse(course, rooms, false)
  return { start: '', days: form.days }
}

// ── Mudanças do editor (todas devolvem uma programação nova) ────────────────

/**
 * Dias em ordem, sem dois com a mesma data (as linhas se juntam no dia que já
 * existia) e com o primeiro na distância 0: se o primeiro dia saiu ou mudou de
 * data, o "Começa em" acompanha.
 */
export function normalizeDays(form: ScheduleForm): ScheduleForm {
  const merged = new Map<number, ScheduleDayForm>()
  for (const day of form.days) {
    const existing = merged.get(day.offset)
    if (existing) existing.rows = [...existing.rows, ...day.rows]
    else merged.set(day.offset, { ...day })
  }
  const days = [...merged.values()].sort((a, b) => a.offset - b.offset)
  if (days.length === 0) return { start: form.start, days }
  const shift = days[0].offset
  if (shift === 0) return { start: form.start, days }
  return {
    start: form.start ? addDaysYmd(form.start, shift) : form.start,
    days: days.map(d => ({ ...d, offset: d.offset - shift })),
  }
}

/** "Começa em": muda a data de todos os dias, mantendo a distância entre eles. */
export function shiftSchedule(form: ScheduleForm, newStart: string): ScheduleForm {
  return { ...form, start: newStart }
}

/** Troca a data de um dia (se cair num dia que já existe, as linhas se juntam). */
export function setDayDate(form: ScheduleForm, dayKey: string, ymd: string): ScheduleForm {
  if (!form.start || !ymd) return form
  const offset = daysBetweenYmd(form.start, ymd)
  if (!Number.isFinite(offset)) return form
  return normalizeDays({ ...form, days: form.days.map(d => (d.key === dayKey ? { ...d, offset } : d)) })
}

export function removeDay(form: ScheduleForm, dayKey: string): ScheduleForm {
  return normalizeDays({ ...form, days: form.days.filter(d => d.key !== dayKey) })
}

/** Último horário do editor (o do último dia, na ordem da tela). */
function lastRow(form: ScheduleForm): ScheduleRowForm | undefined {
  for (let i = form.days.length - 1; i >= 0; i--) {
    const rows = form.days[i].rows
    if (rows.length > 0) return rows[rows.length - 1]
  }
  return undefined
}

/** "Adicionar dia": o dia seguinte ao último, com uma linha vazia no local do último horário. */
export function addDay(form: ScheduleForm): ScheduleForm {
  const last = form.days[form.days.length - 1]
  const offset = last ? last.offset + 1 : 0
  const place = lastRow(form)?.place ?? { kind: 'ROOM' as const, roomId: '' }
  return { ...form, days: [...form.days, { key: newKey('d'), offset, rows: [emptyRow(place)] }] }
}

/** "Copiar o último dia": o dia seguinte com cópias das linhas do último dia. */
export function copyLastDay(form: ScheduleForm): ScheduleForm {
  const last = form.days[form.days.length - 1]
  if (!last) return addDay(form)
  const rows = last.rows.length > 0 ? last.rows.map(copyRow) : [emptyRow()]
  return { ...form, days: [...form.days, { key: newKey('d'), offset: last.offset + 1, rows }] }
}

/** "Copiar o dia anterior": troca as linhas do dia por cópias das linhas do dia anterior. */
export function copyDay(form: ScheduleForm, dayKey: string): ScheduleForm {
  const index = form.days.findIndex(d => d.key === dayKey)
  if (index <= 0) return form
  const previous = form.days[index - 1]
  return {
    ...form,
    days: form.days.map((d, i) => (i === index ? { ...d, rows: previous.rows.map(copyRow) } : d)),
  }
}

/** O dia tem alguma linha com algo preenchido (pede confirmação antes de copiar por cima). */
export function dayHasContent(day: ScheduleDayForm): boolean {
  return day.rows.some(r =>
    !!r.start || !!r.end
    || (r.place.kind === 'ROOM' ? !!r.place.roomId : !!r.place.name.trim() || !!r.place.description.trim()))
}

/** "Adicionar horário": começa no término da linha anterior, no mesmo local, com o término vazio. */
export function addRow(form: ScheduleForm, dayKey: string): ScheduleForm {
  return {
    ...form,
    days: form.days.map(d => {
      if (d.key !== dayKey) return d
      const prev = d.rows[d.rows.length - 1]
      const start = prev && isValidHm(prev.end) ? prev.end : ''
      return { ...d, rows: [...d.rows, emptyRow(prev?.place, start)] }
    }),
  }
}

export function removeRow(form: ScheduleForm, dayKey: string, rowKey: string): ScheduleForm {
  return {
    ...form,
    days: form.days.map(d => (d.key === dayKey ? { ...d, rows: d.rows.filter(r => r.key !== rowKey) } : d)),
  }
}

export function updateRow(
  form: ScheduleForm, rowKey: string, patch: Partial<Omit<ScheduleRowForm, 'key' | 'id'>>,
): ScheduleForm {
  return {
    ...form,
    days: form.days.map(d => ({ ...d, rows: d.rows.map(r => (r.key === rowKey ? { ...r, ...patch } : r)) })),
  }
}

/**
 * A descrição é do LUGAR, não do horário: mudar numa linha muda em todas as
 * linhas do mesmo local externo (mesmo nome sem acento nem maiúscula). Assim a
 * programação nunca manda duas descrições para o mesmo lugar.
 */
export function setPlaceDescription(form: ScheduleForm, rowKey: string, description: string): ScheduleForm {
  let target = ''
  for (const d of form.days) for (const r of d.rows) {
    if (r.key === rowKey && r.place.kind === 'EXTERNAL') target = normalizePlaceName(r.place.name)
  }
  return {
    ...form,
    days: form.days.map(d => ({
      ...d,
      rows: d.rows.map(r => {
        if (r.place.kind !== 'EXTERNAL') return r
        const same = r.key === rowKey || (!!target && normalizePlaceName(r.place.name) === target)
        return same ? { ...r, place: { ...r.place, description } } : r
      }),
    })),
  }
}

// ── Locais externos ─────────────────────────────────────────────────────────

/** Nome como a API grava: sem espaços nas pontas e com espaços repetidos reduzidos a um. */
export function cleanPlaceName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

export const PLACE_DESCRIPTION_HINT = 'Endereço, ponto de referência, contato, link do mapa'
export const PLACE_PUBLIC_NOTICE = 'Aparece no site do curso para quem vai se inscrever.'

/** "Usado em 3 cursos: mudar a descrição muda em todos." (só quando outro curso usa o lugar). */
export function placeUsageNotice(courseCount: number, usedByThisCourse: boolean): string | null {
  const others = courseCount - (usedByThisCourse ? 1 : 0)
  if (others < 1) return null
  return `Usado em ${courseCount} ${courseCount === 1 ? 'curso' : 'cursos'}: mudar a descrição muda em todos.`
}

/** Para comparar nomes: minúsculo, sem acento e com os espaços limpos ("Sítio São João " = "sitio sao joao"). */
export function normalizePlaceName(name: string): string {
  return cleanPlaceName(name).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

// ── Validação (as mesmas mensagens da API, decisão 008 6.1) ────────────────

export type ScheduleIssue = { message: string; dayKey?: string; rowKey?: string }

export const MAX_SESSIONS = 500
export const MAX_SPAN_DAYS = 366

/** Linhas do editor com o dia e o instante (em minutos desde o primeiro dia), em ordem. */
function flatRows(form: ScheduleForm) {
  const out: { day: ScheduleDayForm; row: ScheduleRowForm; from: number; to: number }[] = []
  for (const day of form.days) {
    for (const row of day.rows) {
      const ok = isValidHm(row.start) && isValidEnd(row.end)
      const from = ok ? day.offset * 1440 + hmToMinutes(row.start) : Number.NaN
      const to = ok ? day.offset * 1440 + hmToMinutes(row.end) : Number.NaN
      out.push({ day, row, from, to })
    }
  }
  return out
}

/**
 * O que impede de salvar a programação, linha a linha, com as mensagens da API.
 * Lista vazia = pode mandar. A primeira questão é a que vai no aviso geral.
 */
export function validateSchedule(form: ScheduleForm): ScheduleIssue[] {
  const rows = flatRows(form)
  if (rows.length === 0) return [{ message: 'Adicione pelo menos um horário na programação.' }]
  if (rows.length > MAX_SESSIONS) return [{ message: `A programação aceita até ${MAX_SESSIONS} horários.` }]

  const issues: ScheduleIssue[] = []
  if (!form.start) issues.push({ message: 'Escolha a data do primeiro dia.' })

  const withError = new Set<string>()
  const add = (issue: ScheduleIssue) => {
    if (issue.rowKey) {
      if (withError.has(issue.rowKey)) return
      withError.add(issue.rowKey)
    }
    issues.push(issue)
  }

  for (const { day, row } of rows) {
    const ref = dayRef(form, day)
    const base = { dayKey: day.key, rowKey: row.key }
    if (!isValidHm(row.start) || !isValidEnd(row.end)) {
      add({ ...base, message: `${ref}, preencha o início e o término do horário.` })
      continue
    }
    if (hmToMinutes(row.end) <= hmToMinutes(row.start)) {
      add({ ...base, message: `${ref}, o horário que começa às ${row.start} precisa terminar depois do início.` })
      continue
    }
    const range = `${ref}, das ${row.start} às ${row.end}`
    if (row.place.kind === 'ROOM') {
      if (!row.place.roomId) add({ ...base, message: `${range}: escolha uma sala do Sindicato ou um local externo.` })
      continue
    }
    const name = cleanPlaceName(row.place.name)
    if (!name) {
      add({ ...base, message: `${range}: escolha uma sala do Sindicato ou um local externo.` })
      continue
    }
    if (name.length < 2 || name.length > 120) {
      add({ ...base, message: 'Dê um nome ao local externo (de 2 a 120 letras).' })
      continue
    }
    if (row.place.description.trim().length > 2000) {
      add({ ...base, message: 'A descrição do local externo passa de 2.000 letras.' })
    }
  }

  // O mesmo lugar com duas descrições (a descrição vazia não conta: nunca apaga a que existe).
  const descriptions = new Map<string, { text: string; name: string }>()
  for (const { day, row } of rows) {
    if (row.place.kind !== 'EXTERNAL') continue
    const text = row.place.description.trim()
    if (!text) continue
    const id = normalizePlaceName(row.place.name)
    const seen = descriptions.get(id)
    if (!seen) descriptions.set(id, { text, name: cleanPlaceName(row.place.name) })
    else if (seen.text !== text) {
      add({ dayKey: day.key, rowKey: row.key, message: `O local externo "${seen.name}" aparece com duas descrições diferentes. Deixe uma só.` })
    }
  }

  // Dois horários do curso não podem se sobrepor, nem em lugares diferentes.
  const timed = rows.filter(r => Number.isFinite(r.from) && r.to > r.from).sort((a, b) => a.from - b.from)
  for (let i = 1; i < timed.length; i++) {
    const prev = timed.slice(0, i).find(p => p.to > timed[i].from)
    if (!prev) continue
    const cur = timed[i]
    const date = dayDate(form, cur.day)
    const label = date ? wallDayLabel(date) : String(cur.day.offset + 1)
    add({
      dayKey: cur.day.key, rowKey: cur.row.key,
      message: `Dois horários se sobrepõem no dia ${label}: ${prev.row.start}–${prev.row.end} e ${cur.row.start}–${cur.row.end}.`,
    })
  }

  const lastOffset = form.days.reduce((max, d) => (d.rows.length > 0 ? Math.max(max, d.offset) : max), 0)
  if (lastOffset + 1 > MAX_SPAN_DAYS) issues.push({ message: 'A programação passa de um ano. Confira as datas.' })
  return issues
}

// ── Vagas (decisão 008, 6.8) ────────────────────────────────────────────────

/** Sala principal: a do primeiro horário em sala, pela ordem de início. */
export function mainRoom(form: ScheduleForm): { roomId: string; roomName?: string } | null {
  const first = flatRows(form)
    .filter(r => r.row.place.kind === 'ROOM' && !!r.row.place.roomId)
    .sort((a, b) => (a.day.offset - b.day.offset) || a.row.start.localeCompare(b.row.start))[0]
  if (!first || first.row.place.kind !== 'ROOM') return null
  return { roomId: first.row.place.roomId, roomName: first.row.place.roomName }
}

export type SeatsHint = {
  /** O curso não usa sala do Sindicato: as vagas são obrigatórias. */
  required: boolean
  /** O texto de exemplo do campo. */
  placeholder: string
  /** As vagas da sala principal (quando o campo fica vazio). */
  roomCapacity: number | null
}

/** O texto de exemplo e a obrigatoriedade do campo "Vagas". */
export function seatsHint(rooms: RoomLike[] | undefined, form: ScheduleForm): SeatsHint {
  const main = mainRoom(form)
  if (!main) return { required: true, placeholder: 'Obrigatório: o curso não usa sala do Sindicato', roomCapacity: null }
  const room = rooms?.find(r => r.id === main.roomId)
  const name = room?.name ?? main.roomName ?? 'principal'
  const capacity = room?.maxCapacity ?? null
  return {
    required: false,
    placeholder: capacity != null ? `Vazio = capacidade da sala ${name} (${capacity})` : `Vazio = capacidade da sala ${name}`,
    roomCapacity: capacity,
  }
}

/** Erro do campo "Vagas" (mensagens da API), ou null. */
export function validateSeats(seats: number | null | undefined, form: ScheduleForm): string | null {
  if (seats == null) {
    return mainRoom(form) ? null : 'Informe o número de vagas: o curso não usa sala do Sindicato.'
  }
  if (!Number.isInteger(seats) || seats <= 0) return 'As vagas precisam ser um número inteiro maior que zero.'
  if (seats > 10_000) return 'As vagas vão até 10.000.'
  return null
}

// ── Corpo da API ────────────────────────────────────────────────────────────

export type ScheduleBody = {
  /** Os horários em ordem de início: o `index` dos conflitos é a posição aqui. */
  schedule: CourseSessionInput[]
  /** A chave da linha do editor de cada horário, na mesma ordem. */
  rowKeys: string[]
  /** O bloco derivado, que a API antiga usa (6.2): primeiro início, último término e sala principal. */
  startTime: string
  endTime: string
  roomId?: string
}

/** Editor → `schedule` do corpo (o editor tem de estar validado). `withIds` só na edição. */
export function scheduleToBody(form: ScheduleForm, withIds: boolean): ScheduleBody {
  const ordered = flatRows(form)
    .filter(r => Number.isFinite(r.from))
    .sort((a, b) => a.from - b.from || a.to - b.to)
  const schedule: CourseSessionInput[] = []
  const rowKeys: string[] = []
  for (const { day, row } of ordered) {
    const date = dayDate(form, day)
    const entry: CourseSessionInput = {
      ...(withIds && row.id ? { id: row.id } : {}),
      startTime: toWallIso(date, row.start),
      endTime: row.end === '24:00' ? toWallIso(addDaysYmd(date, 1), '00:00') : toWallIso(date, row.end),
    }
    if (row.place.kind === 'ROOM') entry.roomId = row.place.roomId
    else {
      const description = row.place.description.trim()
      // Descrição vazia não vai: ela nunca apaga a que o lugar já tem.
      entry.externalPlace = { name: cleanPlaceName(row.place.name), ...(description ? { description } : {}) }
    }
    schedule.push(entry)
    rowKeys.push(row.key)
  }
  const main = mainRoom(form)
  const ends = schedule.map(s => s.endTime).sort()
  return {
    schedule,
    rowKeys,
    startTime: schedule[0]?.startTime ?? '',
    endTime: ends[ends.length - 1] ?? '',
    ...(main ? { roomId: main.roomId } : {}),
  }
}

// ── Conflitos de sala (decisão 008, item 5) ─────────────────────────────────

const OCCUPANT_LABEL: Record<string, string> = { COURSE: 'Curso', EVENT: 'Evento', MEETING: 'Reunião' }

/** A mensagem da linha marcada: "Sala Auditório ocupada: Reunião "Diretoria" (06/10, 10:00–11:00)." */
export function conflictMessage(conflict: ScheduleConflict): string {
  const sala = conflict.roomName ? `Sala ${conflict.roomName} ocupada` : 'Sala ocupada'
  const o = conflict.occupant
  if (!o) return `${sala} neste horário.`
  const kind = OCCUPANT_LABEL[o.kind] ?? ''
  const when = `${wallDayLabel(o.startTime)}, ${wallTime(o.startTime)}–${wallEndLabel(o.endTime, o.startTime)}`
  return `${sala}: ${kind ? `${kind} ` : ''}"${o.title}" (${when}).`
}

/** `conflicts[]` da resposta de erro, se vier (a API antiga não manda). */
export function conflictsOf(data: unknown): ScheduleConflict[] {
  const list = (data as { conflicts?: unknown } | null)?.conflicts
  if (!Array.isArray(list)) return []
  return list.filter((c): c is ScheduleConflict => !!c && typeof c === 'object' && Number.isInteger((c as ScheduleConflict).index))
}

/** Assinatura da linha: o conflito só continua marcado enquanto a linha não muda. */
export function rowSignature(form: ScheduleForm, rowKey: string): string {
  for (const day of form.days) {
    for (const row of day.rows) {
      if (row.key !== rowKey) continue
      const place = row.place.kind === 'ROOM' ? `R:${row.place.roomId}` : `E:${normalizePlaceName(row.place.name)}`
      return `${dayDate(form, day)}|${row.start}|${row.end}|${place}`
    }
  }
  return ''
}

// ── Leitura (site, PDFs) ────────────────────────────────────────────────────

/** A programação mostra a lista dia a dia só no formato `BY_DAY`; os outros ficam como sempre. */
export function isByDay(course: Pick<Course, 'scheduleKind' | 'schedule'>): boolean {
  return course.scheduleKind === 'BY_DAY' && Array.isArray(course.schedule) && course.schedule.length > 0
}

export type SessionsOfDay = { date: string; sessions: CourseSession[] }

/** Horários agrupados por dia, em ordem. */
export function sessionsByDay(sessions: CourseSession[]): SessionsOfDay[] {
  const map = new Map<string, CourseSession[]>()
  for (const s of [...sessions].sort((a, b) => a.startTime.localeCompare(b.startTime))) {
    const day = wallDate(s.startTime)
    const list = map.get(day)
    if (list) list.push(s)
    else map.set(day, [s])
  }
  return [...map.entries()].map(([date, list]) => ({ date, sessions: list }))
}

/** "08:00–12:00" ("19:00–24:00" quando vai até a meia-noite). */
export function sessionTimeLabel(s: Pick<CourseSession, 'startTime' | 'endTime'>): string {
  return `${wallTime(s.startTime)}–${wallEndLabel(s.endTime, s.startTime)}`
}

/** Os horários de um dia por extenso: "08:00–12:00 e 13:30–17:00". */
export function dayTimesLabel(sessions: CourseSession[]): string {
  const parts = sessions.map(sessionTimeLabel)
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`
}

/** Os lugares de um dia, sem repetir: "Auditório; Sítio São João". */
export function dayPlacesLabel(sessions: CourseSession[]): string {
  return [...new Set(sessions.map(s => s.place.name))].join('; ')
}

/** "seg, 05/10" do dia de um horário. */
export function sessionDayLabel(ymd: string): string {
  return `${weekdayShort(ymd)}, ${wallDayLabel(ymd)}`
}

/** Quantos lugares diferentes a programação usa (para "Vários locais"). */
export function placeCount(sessions: CourseSession[]): number {
  return new Set(sessions.map(s => `${s.place.kind}:${s.place.id}`)).size
}

/**
 * A programação em texto, um dia por linha: "seg, 05/10: 08:00–12:00 ·
 * Auditório; 13:30–17:00 · Sítio São João". Vai na descrição do evento do
 * Google Agenda.
 */
export function scheduleText(sessions: CourseSession[]): string {
  return sessionsByDay(sessions)
    .map(day => `${sessionDayLabel(day.date)}: ${day.sessions.map(s => `${sessionTimeLabel(s)} · ${s.place.name}`).join('; ')}`)
    .join('\n')
}

export type TextPart = { text: string; href?: string }

/**
 * Descrição do local externo em pedaços: os links http(s) viram `href` e o resto
 * fica texto puro (a tela desenha com o React, sem HTML). A pontuação colada no
 * fim do link ("…/mapa).") fica fora dele.
 */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = []
  const re = /https?:\/\/[^\s<>"']+/gi
  let last = 0
  for (const m of text.matchAll(re)) {
    let url = m[0]
    const trail = /[.,;:!?)\]}]+$/.exec(url)
    if (trail) url = url.slice(0, -trail[0].length)
    const start = m.index ?? 0
    if (start > last) parts.push({ text: text.slice(last, start) })
    parts.push({ text: url, href: url })
    last = start + url.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}
