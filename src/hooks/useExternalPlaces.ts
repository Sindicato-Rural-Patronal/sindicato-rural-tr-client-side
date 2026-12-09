import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

/** Lugar fora do Sindicato já usado em algum curso (decisão 008, 6.5). */
export type ExternalPlace = {
  id: string
  name: string
  /** Endereço, referência, contato, link do mapa. Aparece no site do curso. */
  description: string | null
  /** Quantos cursos não excluídos têm horário neste lugar. */
  courseCount: number
  /** Maior início de horário neste lugar (hora de parede). */
  lastUsedAt: string | null
}

/**
 * Sugestões do campo "Nome" do local externo: `GET /admin/external-places`
 * (READ_COURSE), do uso mais recente para o mais antigo. Busca vazia = os mais
 * recentes. A busca ignora acento e maiúscula (quem compara é a API).
 */
export function useExternalPlaces(search: string, options: { enabled?: boolean; limit?: number } = {}) {
  const { enabled = true, limit = 10 } = options
  const term = search.trim()
  return useQuery<ExternalPlace[]>({
    queryKey: ['admin', 'external-places', term, limit],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: String(limit) })
      if (term) qs.set('search', term)
      return apiFetch(`/admin/external-places?${qs}`)
        .then(r => r.json())
        .then(d => (Array.isArray(d) ? d : (d?.data ?? [])) as ExternalPlace[])
    },
    enabled,
    staleTime: 60_000,
    // Digitar mantém as sugestões anteriores na tela até a resposta chegar.
    placeholderData: previous => previous,
  })
}
