import { MutationCache, QueryClient, matchMutation } from '@tanstack/react-query'
import { MARK_NOTIFICATIONS_READ_KEY, NOTIFICATIONS_KEY } from '@/hooks/useNotifications'
import { shouldRetryQuery } from '@/lib/query-retry'

/**
 * Espera depois da última ação que deu certo antes de buscar o sino de novo. Uma sequência
 * de ações (o "Excluir selecionados" apaga em lotes, um item por chamada) vira uma busca só.
 */
export const ESPERA_DO_SINO_MS = 300

let buscaDoSino: ReturnType<typeof setTimeout> | undefined

// Toda ação do painel que dá certo pode ter resolvido uma pendência ou um aviso do sino
// (confirmar inscrição, iniciar ou concluir curso, lançar cotação, renovar associação, pôr
// foto em galeria, logo em parceiro...). Em vez de cada hook lembrar de avisar o sino, o
// sino é marcado como desatualizado aqui e buscado de novo logo depois.
function atualizarSino(client: QueryClient) {
  // Sem login (site público, convite, login) não há sino: buscar daria 401.
  if (!localStorage.getItem('token')) return
  // Marca na hora: quem abrir o sino ou montar a consulta busca de novo...
  void client.invalidateQueries({ queryKey: NOTIFICATIONS_KEY, refetchType: 'none' })
  // ...e o sino na tela é buscado uma vez só, depois da última ação de uma sequência.
  clearTimeout(buscaDoSino)
  buscaDoSino = setTimeout(() => {
    if (!localStorage.getItem('token')) return
    void client.refetchQueries({ queryKey: NOTIFICATIONS_KEY, type: 'active' })
  }, ESPERA_DO_SINO_MS)
}

export const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: (_data, _variables, _context, mutation) => {
      // O "marcar como lido" já busca o sino de novo no fim (useMarkNotificationsRead):
      // atualizar aqui também daria duas buscas.
      if (matchMutation({ mutationKey: MARK_NOTIFICATIONS_READ_KEY }, mutation)) return
      atualizarSino(queryClient)
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,       // 1 min — evita re-fetch em remounts (StrictMode)
      gcTime: 5 * 60 * 1000,      // 5 min de cache após sem subscribers
      retry: shouldRetryQuery,    // até 2x em falha de rede/5xx; nunca em 4xx (hook pode sobrescrever)
      refetchOnWindowFocus: false, // não re-fetcha ao trocar de aba (o sino liga só para ele)
    },
  },
})
