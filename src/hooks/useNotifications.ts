import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

// Notificações do painel (sino): avisos do que aconteceu (lidos/não lidos) e
// pendências calculadas na hora, conforme as permissões de quem está logado.

/** Aviso de algo que aconteceu (inscrição nova, mensagem recebida...). */
export type NotificationEvent = {
  id: string
  type: string
  title: string
  body: string | null
  /** Tela do painel a abrir, ex.: `/admin/mensagens`. */
  link: string | null
  createdAt: string
  /** Lido pelo sino ou com o assunto já resolvido (inscrição confirmada, mensagem lida...). */
  read: boolean
}

/** Pendência: algo que ainda precisa ser resolvido (some sozinha quando resolvido). */
export type PendingItem = {
  type: string
  title: string
  body: string | null
  count: number
  link: string | null
  severity: 'info' | 'warning'
}

export type NotificationsResponse = {
  unreadCount: number
  pendingCount: number
  events: NotificationEvent[]
  pending: PendingItem[]
}

export const NOTIFICATIONS_KEY = ['admin', 'notifications'] as const

/**
 * Chave do "marcar como lido". O QueryClient do app (lib/query-client.ts) atualiza o sino
 * depois de toda ação do painel que dá certo, menos esta, que já busca de novo sozinha.
 */
export const MARK_NOTIFICATIONS_READ_KEY = ['admin', 'notifications', 'read'] as const

// Marcações feitas na tela cujo PATCH ainda não voltou. Uma busca que chega nesse meio-tempo
// (abrir o sino, voltar à aba, outra ação do painel) pode ter sido respondida antes de o PATCH
// gravar: a marcação é aplicada de novo por cima da resposta, senão o aviso voltaria por um
// instante como não lido. Sai daqui antes da busca de conferência do fim do PATCH.
const marcacoesEmAndamento = new Map<number, string[] | undefined>()
let ultimaMarcacao = 0

async function fetchNotifications(): Promise<NotificationsResponse> {
  let data: NotificationsResponse = await apiFetch('/admin/notifications').then(r => r.json())
  for (const ids of marcacoesEmAndamento.values()) data = markReadLocally(data, ids)
  return data
}

export function useNotifications() {
  return useQuery<NotificationsResponse>({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: fetchNotifications,
    // Confere de minuto em minuto, ao voltar para a aba do painel e ao abrir o sino
    // (NotificationBell). Sem `staleTime` (o padrão do app é 1 min), voltar à aba busca
    // sempre: com o ciclo de 60 s, a lista nunca passava de 1 min e o foco não buscava.
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  })
}

/**
 * Marca avisos como lidos só na tela (antes da resposta do servidor).
 * Sem `ids` = todos. O contador desce pelos avisos que estavam não lidos.
 */
export function markReadLocally(data: NotificationsResponse, ids?: string[]): NotificationsResponse {
  if (!ids) {
    return { ...data, unreadCount: 0, events: data.events.map(e => (e.read ? e : { ...e, read: true })) }
  }
  const target = new Set(ids)
  let changed = 0
  const events = data.events.map(e => {
    if (e.read || !target.has(e.id)) return e
    changed++
    return { ...e, read: true }
  })
  return { ...data, events, unreadCount: Math.max(0, data.unreadCount - changed) }
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: MARK_NOTIFICATIONS_READ_KEY,
    mutationFn: (ids?: string[]): Promise<{ updated: number }> =>
      apiFetch('/admin/notifications/read', {
        method: 'PATCH',
        body: JSON.stringify(ids ? { ids } : {}),
      }).then(r => r.json()),
    onMutate: async ids => {
      const marcacao = ++ultimaMarcacao
      marcacoesEmAndamento.set(marcacao, ids)
      // Evita que uma consulta em andamento sobrescreva a marcação feita na tela.
      await qc.cancelQueries({ queryKey: NOTIFICATIONS_KEY })
      const previous = qc.getQueryData<NotificationsResponse>(NOTIFICATIONS_KEY)
      if (previous) qc.setQueryData(NOTIFICATIONS_KEY, markReadLocally(previous, ids))
      return { previous, marcacao }
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) qc.setQueryData(NOTIFICATIONS_KEY, context.previous)
    },
    onSettled: (_data, _error, _ids, context) => {
      if (context) marcacoesEmAndamento.delete(context.marcacao)
      return qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY })
    },
  })
}
