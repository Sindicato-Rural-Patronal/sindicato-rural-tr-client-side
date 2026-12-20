import { apiFetch } from '@/lib/api'
import type { RoomBooking, RoomScheduleItem } from '@/hooks/useRoomBookings'
import type { Room } from '@/hooks/useRooms'
import { formatDateBr, itemsOfDay, lastDayOf, visibleRange, weekDays, type AgendaEntry, type AgendaItemLike } from '@/lib/agenda'
import { wallDate, wallEndLabel, wallTime, weekdayShort } from '@/lib/brasilia-time'

// Quadro da semana (SR-207): a agenda das salas impressa para os funcionários
// saberem onde organizar as salas. Uma linha por sala (todas, inclusive as
// vazias), uma coluna por dia de segunda a domingo e, em cada célula, só o
// horário e o título. Sem responsável, sem tipo, sem dado pessoal nenhum.
//
// É sempre a semana do dia em foco e ignora os filtros da tela (sala, tipo e
// busca). Funções puras: horários "de parede", como no resto da agenda.

/** Título maior que isso sai cortado com "…" (o quadro tem colunas estreitas). */
export const TITULO_DO_QUADRO_MAX = 60

/** Nome da linha dos horários em local externo (curso num sítio, decisão 008). */
export const LINHA_FORA_DO_SINDICATO = 'Fora do Sindicato'

/** Nome da linha do horário que chegasse sem sala e sem local (a API não manda; é só defesa). */
export const LINHA_SEM_SALA = 'Sem sala'

/** Um horário dentro de uma célula do quadro. */
export type QuadroHorario = {
  key: string
  /** "08:00–12:00"; no item de vários dias, a parte do dia ("20:00–24:00", "00:00–10:00" ou "Dia todo"). */
  hora: string
  /** O título, cortado em `TITULO_DO_QUADRO_MAX` letras. */
  titulo: string
  /** Só na linha "Fora do Sindicato": o nome do lugar ("Sítio São João"). */
  lugar: string | null
}

/** Uma linha do quadro: uma sala, ou a linha "Fora do Sindicato". */
export type QuadroLinha = {
  key: string
  nome: string
  tipo: 'sala' | 'fora' | 'sem-sala'
  /** Um item por dia da semana, de segunda a domingo; dia sem horário = lista vazia (célula em branco). */
  dias: QuadroHorario[][]
}

/** O cabeçalho de uma coluna: "Seg" e "21/12". */
export type QuadroDia = { date: string; semana: string; data: string }

export type QuadroDaSemana = {
  from: string
  to: string
  dias: QuadroDia[]
  linhas: QuadroLinha[]
  /** Quantos horários entram no quadro (o de vários dias conta uma vez): as "linhas" da auditoria. */
  horarios: number
}

/** A semana do quadro: segunda a domingo do dia em foco, esteja a tela em Dia ou em Semana. */
export function semanaDoQuadro(dia: string): { from: string; to: string } {
  return visibleRange(dia, 'week')
}

/** Título numa linha só e com no máximo `max` letras; o corte tenta cair entre palavras. */
export function tituloDoQuadro(titulo: string, max = TITULO_DO_QUADRO_MAX): string {
  const texto = titulo.replace(/\s+/g, ' ').trim()
  if (texto.length <= max) return texto
  const corte = texto.slice(0, max - 1)
  const espaco = corte.lastIndexOf(' ')
  // Só volta até o espaço se não perder muito do título (palavra comprida no fim).
  const base = espaco >= Math.floor(max * 0.6) ? corte.slice(0, espaco) : corte
  return `${base.replace(/[\s.,;:–-]+$/, '')}…`
}

/**
 * A parte do dia que o item ocupa: "08:00–12:00" ("19:00–24:00" quando vai até a
 * meia-noite). O item de vários dias aparece em cada dia com o pedaço daquele dia:
 * "20:00–24:00" no primeiro, "Dia todo" no meio e "00:00–10:00" no último.
 */
export function horaNoDia(item: AgendaItemLike, ymd: string): string {
  const comecouAntes = wallDate(item.startTime) < ymd
  const terminaDepois = lastDayOf(item) > ymd
  if (comecouAntes && terminaDepois) return 'Dia todo'
  const inicio = comecouAntes ? '00:00' : wallTime(item.startTime)
  const fim = terminaDepois ? '24:00' : wallEndLabel(item.endTime, item.startTime)
  return `${inicio}–${fim}`
}

/** "21 a 27/12/2026"; "28/09 a 04/10/2026" (mês diferente); "28/12/2026 a 03/01/2027" (ano diferente). */
export function periodoDoQuadro(from: string, to: string): string {
  const de = formatDateBr(from)
  const ate = formatDateBr(to)
  if (from.slice(0, 7) === to.slice(0, 7)) return `${de.slice(0, 2)} a ${ate}`
  if (from.slice(0, 4) === to.slice(0, 4)) return `${de.slice(0, 5)} a ${ate}`
  return `${de} a ${ate}`
}

/** Nome do arquivo do quadro, sem extensão: "quadro-da-semana-2026-12-21-a-2026-12-27". */
export function quadroFileName(from: string, to: string): string {
  return `quadro-da-semana-${from}-a-${to}`
}

function cabecalhoDoDia(date: string): QuadroDia {
  const semana = weekdayShort(date)
  return { date, semana: semana.charAt(0).toUpperCase() + semana.slice(1), data: formatDateBr(date).slice(0, 5) }
}

/**
 * Monta o quadro: as salas na ordem da tela (inclusive as vazias), depois as salas
 * que só aparecem nos horários (sala excluída que ainda tem reserva antiga, ou a
 * lista de salas que não veio), e por último "Fora do Sindicato", só quando a
 * semana tem horário em local externo. Em cada célula, os horários em ordem.
 */
export function quadroDaSemana(
  entries: AgendaEntry[],
  salas: Pick<Room, 'id' | 'name'>[],
  dia: string,
): QuadroDaSemana {
  const datas = weekDays(dia)
  const linhas = new Map<string, QuadroLinha>()
  const novaLinha = (key: string, nome: string, tipo: QuadroLinha['tipo']): QuadroLinha =>
    ({ key, nome, tipo, dias: datas.map(() => []) })
  for (const sala of salas) {
    if (!linhas.has(sala.id)) linhas.set(sala.id, novaLinha(sala.id, sala.name, 'sala'))
  }

  const extras = new Map<string, QuadroLinha>()
  let fora: QuadroLinha | null = null
  let semSala: QuadroLinha | null = null
  const contados = new Set<string>()

  datas.forEach((date, i) => {
    for (const item of itemsOfDay(entries, date)) {
      let linha: QuadroLinha
      if (item.external) {
        linha = fora ??= novaLinha('fora-do-sindicato', LINHA_FORA_DO_SINDICATO, 'fora')
      } else if (!item.roomId) {
        linha = semSala ??= novaLinha('sem-sala', LINHA_SEM_SALA, 'sem-sala')
      } else {
        const naLista = linhas.get(item.roomId)
        if (naLista) linha = naLista
        else {
          let extra = extras.get(item.roomId)
          if (!extra) {
            extra = novaLinha(item.roomId, item.roomName || LINHA_SEM_SALA, 'sala')
            extras.set(item.roomId, extra)
          }
          linha = extra
        }
      }
      contados.add(item.key)
      linha.dias[i].push({
        key: item.key,
        hora: horaNoDia(item, date),
        titulo: tituloDoQuadro(item.title),
        lugar: item.external ? (item.roomName.trim() || 'Local externo') : null,
      })
    }
  })

  const salasExtras = [...extras.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  return {
    from: datas[0],
    to: datas[6],
    dias: datas.map(cabecalhoDoDia),
    linhas: [
      ...linhas.values(),
      ...salasExtras,
      ...(semSala ? [semSala] : []),
      ...(fora ? [fora] : []),
    ],
    horarios: contados.size,
  }
}

// ── Busca da semana ─────────────────────────────────────────────────────────

async function lista<T>(res: Response): Promise<T[]> {
  const data = await res.json()
  return Array.isArray(data) ? data : (data?.data ?? [])
}

/**
 * As buscas do quadro, com as MESMAS chaves e rotas de `useRoomSchedule`,
 * `useRoomBookings` e `useRooms` (sem filtro nenhum): na vista Semana sem filtros
 * o quadro usa o que já está no cache, e salvar uma reserva invalida as duas
 * (prefixos `['admin','room-schedule']` e `['admin','room-bookings']`). O teste
 * confere que as chaves são as dos hooks.
 */
export function buscasDoQuadro(semana: { from: string; to: string }) {
  const agenda = { from: semana.from, to: semana.to, includeExternal: 'true' }
  const reservas = { from: semana.from, to: semana.to }
  return {
    horarios: {
      queryKey: ['admin', 'room-schedule', agenda],
      queryFn: () => apiFetch(`/admin/room-schedule?${new URLSearchParams(agenda)}`).then(r => lista<RoomScheduleItem>(r)),
    },
    reservas: {
      queryKey: ['admin', 'room-bookings', reservas],
      queryFn: () => apiFetch(`/admin/room-bookings?${new URLSearchParams(reservas)}`).then(r => lista<RoomBooking>(r)),
    },
    salas: {
      queryKey: ['rooms'],
      queryFn: () => apiFetch('/rooms?limit=1000').then(r => lista<Room>(r)),
    },
  }
}
