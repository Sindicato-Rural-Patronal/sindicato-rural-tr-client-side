// Data e hora do sistema (decisão 004). Três tipos de valor:
// - hora de parede: o horário de Terra Roxa escrito com Z ("…T08:00:00.000Z" =
//   08:00 em Brasília). Cursos, horários da programação, reservas, prazo de
//   inscrição e notícias. A tela lê os DÍGITOS: nunca `new Date(x).toLocale…`;
// - instante: UTC de verdade (createdAt, auditoria). Mostra convertendo para
//   America/Sao_Paulo (`formatDateTimeBrasilia`);
// - data pura: "AAAA-MM-DD".
// Função nova de data e hora vem para cá. "Agora" e "hoje" em Brasília saem de
// `nowWallClock` e `brasiliaToday`, calculados com Intl (não com −3 h fixo: se
// o horário de verão voltar, nada erra em silêncio).

export const BRASILIA_TZ = 'America/Sao_Paulo'

const PARTS_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: BRASILIA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const pad = (n: number, size = 2) => String(n).padStart(size, '0')

/** "Agora" no relógio de Brasília, escrito como hora de parede ("…T08:00:00.000Z"). */
export function nowWallClock(now: Date = new Date()): string {
  const parts: Record<string, string> = {}
  for (const p of PARTS_FORMAT.formatToParts(now)) parts[p.type] = p.value
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${pad(now.getUTCMilliseconds(), 3)}Z`
}

/** Hoje em Brasília, "AAAA-MM-DD" (o mesmo para quem abre de qualquer fuso). */
export function brasiliaToday(now: Date = new Date()): string {
  return nowWallClock(now).slice(0, 10)
}

// ── Leitura dos dígitos ─────────────────────────────────────────────────────

/** Dia do ISO da API ("2026-10-05T08:00:00.000Z" → "2026-10-05"). */
export function wallDate(iso: string): string {
  return iso.slice(0, 10)
}

/** Hora do ISO da API ("2026-10-05T08:00:00.000Z" → "08:00"). */
export function wallTime(iso: string): string {
  return iso.slice(11, 16)
}

/** Os mesmos nomes do módulo do back (`wallDay`, `wallHm`). */
export const wallDay = wallDate
export const wallHm = wallTime

/** Data + hora digitadas → ISO que a API espera ("2026-10-05", "08:00" → "2026-10-05T08:00:00.000Z"). */
export function toWallIso(date: string, hour: string): string {
  return `${date}T${hour || '00:00'}:00.000Z`
}

/** "05/10" (do ISO ou de "AAAA-MM-DD"). */
export function wallDayLabel(isoOrYmd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrYmd)
  return m ? `${m[3]}/${m[2]}` : ''
}

/**
 * Hora do término: "HH:MM", ou "24:00" quando termina às 00:00 do dia seguinte
 * (um horário que vai até a meia-noite pertence ao dia em que começou). Sem o
 * início, 00:00 também vira "24:00": nenhum horário termina no instante em que começa.
 */
export function wallEndLabel(endIso: string, startIso?: string): string {
  const hm = wallTime(endIso)
  if (hm !== '00:00') return hm
  if (startIso && wallDate(endIso) <= wallDate(startIso)) return hm
  return '24:00'
}

// ── Datas "AAAA-MM-DD" ──────────────────────────────────────────────────────

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function parseYmdUtc(ymd: string): Date | null {
  const m = YMD_RE.exec(ymd)
  if (!m) return null
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return date.toISOString().slice(0, 10) === ymd ? date : null
}

/** O dia `n` dias depois (ou antes, com `n` negativo). Conta em UTC, sem fuso. */
export function addDaysYmd(ymd: string, n: number): string {
  const date = parseYmdUtc(ymd)
  if (!date) return ymd
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}

/** Quantos dias de `from` até `to` ("AAAA-MM-DD"); NaN se alguma data for inválida. */
export function daysBetweenYmd(from: string, to: string): number {
  const a = parseYmdUtc(from)
  const b = parseYmdUtc(to)
  if (!a || !b) return Number.NaN
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** "seg", "ter"… pelo dia do calendário, sem fuso. */
export function weekdayShort(ymd: string): string {
  const date = parseYmdUtc(ymd.slice(0, 10))
  return date ? WEEKDAYS_SHORT[date.getUTCDay()] : ''
}

const MONTHS_SHORT = ['jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.']

/** "05 de out. de 2026", lido dos dígitos (como o `toLocaleDateString` com mês abreviado, sem fuso). */
export function wallDateMonthShort(isoOrYmd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrYmd)
  if (!m) return ''
  const month = MONTHS_SHORT[Number(m[2]) - 1]
  return month ? `${m[3]} de ${month} de ${m[1]}` : ''
}
