import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { publicGet } from '@/lib/public-fetch'
import {
  applyOrder,
  type BoardMember, type BoardMemberBody, type BoardMemberPatch, type BoardTerm, type BoardTermBody, type PublicBoard,
} from '@/lib/board'

// Diretoria (decisão 009): a gestão atual na página Sobre (GET /board, público)
// e as gestões do painel (Configurações › Diretoria, /admin/board-terms, as
// permissões de usuários). Contrato: back CLAUDE.md, "Diretoria".

export const PUBLIC_BOARD_KEY = ['board'] as const
export const ADMIN_BOARD_KEY = ['admin', 'board-terms'] as const

/** A gestão atual para o site. Sem gestão atual, `{ term: null, groups: [] }` (o site esconde a seção). */
export function usePublicBoard() {
  return useQuery<PublicBoard>({
    queryKey: PUBLIC_BOARD_KEY,
    queryFn: () => publicGet<PublicBoard>('/board'),
  })
}

/** Todas as gestões (sem as excluídas), do início mais recente para o mais antigo, com os membros. */
export function useAdminBoardTerms(opts: { enabled?: boolean } = {}) {
  return useQuery<BoardTerm[]>({
    queryKey: ADMIN_BOARD_KEY,
    queryFn: () => apiFetch('/admin/board-terms').then(r => r.json()),
    enabled: opts.enabled ?? true,
  })
}

// Toda mudança do painel vale para o site também: pede as duas de novo.
// Devolve a promise (quem reordena espera a lista nova chegar).
function useInvalidateBoard() {
  const qc = useQueryClient()
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ADMIN_BOARD_KEY }),
    qc.invalidateQueries({ queryKey: PUBLIC_BOARD_KEY }),
  ])
}

export function useCreateBoardTerm() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: (body: BoardTermBody): Promise<BoardTerm> =>
      apiFetch('/admin/board-terms', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

export function useUpdateBoardTerm() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<BoardTermBody> }): Promise<BoardTerm> =>
      apiFetch(`/admin/board-terms/${id}`, { method: 'PATCH', body: JSON.stringify(body) }).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

/** Exclusão lógica: a gestão e os membros dela saem do painel (DELETE_USER). */
export function useDeleteBoardTerm() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/admin/board-terms/${id}`, { method: 'DELETE' }),
    onSuccess: () => { void invalidate() },
  })
}

export function useAddBoardMember() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: ({ termId, body }: { termId: string; body: BoardMemberBody }): Promise<BoardMember> =>
      apiFetch(`/admin/board-terms/${termId}/members`, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

export function useUpdateBoardMember() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: ({ termId, memberId, body }: { termId: string; memberId: string; body: BoardMemberPatch }): Promise<BoardMember> =>
      apiFetch(`/admin/board-terms/${termId}/members/${memberId}`, { method: 'PATCH', body: JSON.stringify(body) })
        .then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

/** Tira da gestão (exclusão lógica); o cadastro da pessoa continua. */
export function useRemoveBoardMember() {
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: ({ termId, memberId }: { termId: string; memberId: string }) =>
      apiFetch(`/admin/board-terms/${termId}/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: () => { void invalidate() },
  })
}

/**
 * Nova ordem dos membros (a lista inteira, `moveInBucket`). A tela muda na hora
 * (a ordem vai para o cache antes da resposta) e volta se a API recusar; o
 * `isPending` dura até a lista nova chegar, para os botões de mover ficarem
 * travados entre um clique e outro.
 */
export function useReorderBoardMembers() {
  const qc = useQueryClient()
  const invalidate = useInvalidateBoard()
  return useMutation({
    mutationFn: ({ termId, order }: { termId: string; order: string[] }) =>
      apiFetch(`/admin/board-terms/${termId}/members/reorder`, { method: 'PATCH', body: JSON.stringify({ order }) }),
    onMutate: async ({ termId, order }) => {
      await qc.cancelQueries({ queryKey: ADMIN_BOARD_KEY })
      const before = qc.getQueryData<BoardTerm[]>(ADMIN_BOARD_KEY)
      if (before) {
        qc.setQueryData<BoardTerm[]>(ADMIN_BOARD_KEY, before.map(t =>
          t.id === termId ? { ...t, members: applyOrder(t.members, order) } : t))
      }
      return { before }
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(ADMIN_BOARD_KEY, ctx.before)
    },
    onSettled: () => invalidate(),
  })
}
