import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch, apiUpload } from '@/lib/api'
import type { Course } from '@/@types/course'
import type { Registration } from '@/hooks/useAdmin'
import type { CourseView } from '@/lib/course-views'
import type { CourseSessionInput } from '@/lib/course-schedule'

export type CreateCourseBody = {
  name: string
  description: string
  /**
   * Programação (decisão 008). Com ela, a API calcula `startTime`, `endTime` e
   * `roomId` (sala principal) e ignora os do corpo; o front manda os três
   * derivados para a API de antes da F3 (6.2).
   */
  schedule?: CourseSessionInput[]
  /** Sala principal derivada; ausente no curso sem sala. */
  roomId?: string
  status?: 'PUBLIC' | 'PRIVATE' | 'UNPUBLISHED' | 'IN_PROGRESS' | 'COMPLETED'
  startTime: string
  endTime: string
  /** Vagas do curso; ausente = a capacidade da sala principal (obrigatório sem sala). */
  seats?: number
  price?: number
  workloadHours?: number
  registrationDeadline?: string
  observations?: string
  eventNumber?: string
  minStudents?: number
  // "Duplicar curso": o backend copia a capa (arquivo próprio) e os instrutores.
  copyCoverFromCourseId?: string
  copyInstructorsFromCourseId?: string
  /** Só estes vínculos do curso de origem; ausente = todos. */
  instructorAssignmentIds?: string[]
}

/** Resposta do POST /courses; os campos de cópia só vêm quando pedidos. */
export type CreateCourseResponse = {
  id: string
  coverCopied?: boolean
  instructorsCopied?: number
}

export type UpdateCourseBody = Partial<Omit<CreateCourseBody, 'registrationDeadline' | 'observations' | 'eventNumber' | 'price' | 'workloadHours' | 'minStudents' | 'seats'>> & {
  /** `null` volta para a capacidade da sala principal; ausente mantém. */
  seats?: number | null
  /** `null` apaga o valor gravado (nos números vira 0); ausente mantém. */
  price?: number | null
  workloadHours?: number | null
  minStudents?: number | null
  registrationDeadline?: string | null
  observations?: string | null
  eventNumber?: string | null
  preEnrolled?: number
  waitlist?: number
}

export type CourseCardItem = {
  id: string
  status: 'PUBLIC' | 'PRIVATE' | 'UNPUBLISHED' | 'IN_PROGRESS' | 'COMPLETED'
  title: string
  eventNumber: string | null
  startDate: string
  endDate: string | null
  startTime: string | null
  endTime: string | null
  enrolled: number
  maxStudents: number
  price: number
  coverImage: string | null
  /** Miniatura WebP (~640px) para o cartão; null → usa coverImage. */
  coverImageThumb?: string | null
  photoCount: number
  description?: string | null
  registrationDeadline: string | null
  location: string | null
  instructorName: string | null
  workloadHours: number | null
}

export type PaginatedCourses = {
  data: CourseCardItem[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export function useAdminCourses(params: {
  page: number
  limit: number
  status?: 'PUBLIC' | 'PRIVATE' | 'UNPUBLISHED' | 'IN_PROGRESS' | 'COMPLETED'
  search?: string
  /** Ano de início. Filtro próprio — a busca por texto não deduz ano. */
  year?: number
  /**
   * Aba da tela de gerenciamento: `upcoming` (o dia do início ainda não chegou) ou
   * `stored` (o dia do início é hoje ou já passou). Sem `view` a lista é a de
   * sempre — é o caso do Painel Geral.
   */
  view?: CourseView
}) {
  const { page, limit, status, search, year, view } = params
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (status) qs.set('status', status)
  if (search?.trim()) qs.set('search', search.trim())
  if (year) qs.set('year', String(year))
  if (view) qs.set('view', view)

  return useQuery<PaginatedCourses>({
    // `view` na chave: cada aba tem a sua lista no cache (a mesma página 1 de
    // Próximos e de Armazenados não pode se misturar).
    queryKey: ['admin', 'courses', page, limit, status ?? '', search ?? '', year ?? '', view ?? ''],
    queryFn: () => apiFetch(`/admin/courses?${qs}`).then(r => r.json()),
  })
}

/** Anos que têm curso, para o filtro da tela não oferecer ano vazio. */
export function useCourseYears() {
  return useQuery<number[]>({
    queryKey: ['admin', 'courses', 'years'],
    queryFn: () => apiFetch('/admin/courses/years').then(r => r.json()),
    staleTime: 5 * 60_000,
  })
}

/** Detalhe do curso no painel; também usado com `queryClient.fetchQuery` (menu do card). */
export function adminCourseQuery(id: string) {
  return {
    queryKey: ['admin', 'courses', id],
    queryFn: (): Promise<Course> => apiFetch(`/admin/courses/${id}`).then(r => r.json()),
  }
}

export function useAdminCourse(id: string) {
  return useQuery<Course>({
    ...adminCourseQuery(id),
    enabled: !!id,
  })
}

/** `ended: 'exclude'` deixa só os cursos que não terminaram (a home); o padrão traz os terminados no fim. */
export function useCourses(params: { page?: number; limit?: number; ended?: 'include' | 'exclude' } = {}) {
  const { page = 1, limit = 20, ended = 'include' } = params
  return useQuery<{ data: Course[]; total: number; page: number; limit: number; totalPages: number }>({
    queryKey: ['courses', page, limit, ended],
    queryFn: () => apiFetch(`/courses?page=${page}&limit=${limit}${ended === 'exclude' ? '&ended=exclude' : ''}`).then(r => r.json()),
  })
}

export function useCourse(id: string) {
  return useQuery<Course>({
    queryKey: ['courses', id],
    queryFn: () => apiFetch(`/courses/${id}`).then(r => r.json()),
    enabled: !!id,
  })
}

export function useCreateCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateCourseBody) =>
      apiFetch('/courses', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'], exact: false })
    },
  })
}

export function useUpdateCourse(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateCourseBody) =>
      apiFetch(`/courses/${courseId}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

export function useDeleteCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (courseId: string) =>
      apiFetch(`/courses/${courseId}`, { method: 'DELETE' }),
    onSuccess: (_, courseId) => {
      queryClient.removeQueries({ queryKey: ['admin', 'courses', courseId] })
      queryClient.invalidateQueries({ queryKey: ['courses'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'], exact: false })
    },
  })
}

export function useUploadBanner(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => apiUpload(`/courses/${courseId}/banner`, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses', courseId] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

export function useUploadGalleryPhoto(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => apiUpload(`/courses/${courseId}/gallery`, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses', courseId] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

export function useAssignInstructor(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { instructorUserDataId: string; title?: string; category?: string }) =>
      apiFetch(`/admin/courses/${courseId}/instructors`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

export function useRemoveInstructorAssignment(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (assignmentId: string) =>
      apiFetch(`/admin/courses/${courseId}/instructors/${assignmentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

export type CpfLookup = { found: boolean; name: string | null }

/**
 * Consulta pública: o cadastro existe? Só responde `found: true` quando o CPF e
 * os 4 últimos dígitos de um telefone do cadastro batem (POST para o CPF não ir
 * na URL). Qualquer outro caso volta `found: false`; 5 erros por hora no mesmo
 * CPF dão 429.
 */
export function useLookupCpf() {
  return useMutation({
    mutationFn: (body: { cpf: string; phoneEnd: string }): Promise<CpfLookup> =>
      apiFetch('/users/lookup-cpf', {
        method: 'POST',
        body: JSON.stringify(body),
      }).then(r => r.json()),
  })
}

export function useRegisterByCpf(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { cpf: string; phoneEnd: string }) =>
      apiFetch(`/courses/${courseId}/register-by-cpf`, {
        method: 'POST',
        body: JSON.stringify(body),
      }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses', courseId] })
    },
  })
}

export type RegisterFullBody = {
  name: string
  phone: string
  email?: string
  cpf: string
  rg?: string
  birthDate?: string
  address: {
    type: string
    zipCode?: string
    street?: string
    number?: string
    neighborhood?: string
    city?: string
  }
}

export function useRegisterFull(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: RegisterFullBody) =>
      apiFetch(`/courses/${courseId}/register-full`, {
        method: 'POST',
        body: JSON.stringify(body),
      }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses', courseId] })
    },
  })
}

export function useDeleteGalleryPhoto(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (photoId: string) =>
      apiFetch(`/courses/${courseId}/gallery/${photoId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['courses', courseId] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId] })
    },
  })
}

// ─── inscrições (painel) ─────────────────────────────────────────────────────

/** Chave da lista completa de inscrições; fica sob a das páginas, então as mutations que já invalidam as páginas invalidam esta também. */
export function allRegistrationsKey(courseId: string) {
  return ['admin', 'courses', courseId, 'registrations', 'all'] as const
}

/** Busca TODAS as inscrições do curso paginando (não trunca em 1000). */
export async function fetchAllCourseRegistrations(courseId: string): Promise<Registration[]> {
  const limit = 500
  const acc: Registration[] = []
  for (let page = 1; ; page++) {
    const resp: { data?: Registration[]; totalPages?: number } = await apiFetch(
      `/admin/courses/${courseId}/registrations?page=${page}&limit=${limit}`,
    ).then(r => r.json())
    const batch = resp.data ?? []
    acc.push(...batch)
    if (batch.length < limit || page >= (resp.totalPages ?? 1)) break
  }
  return acc
}

/**
 * Todas as inscrições do curso (não só a página aberta): quem já está inscrito,
 * quantas faltam confirmar, telefones e e-mails para copiar.
 */
export function useAllCourseRegistrations(courseId: string) {
  return useQuery<Registration[]>({
    queryKey: allRegistrationsKey(courseId),
    queryFn: () => fetchAllCourseRegistrations(courseId),
    enabled: !!courseId,
  })
}

function invalidateRegistrations(queryClient: ReturnType<typeof useQueryClient>, courseId: string) {
  queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId, 'registrations'] })
  queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
  queryClient.invalidateQueries({ queryKey: ['courses'] }) // vagas na página pública
}

/** Inscrição feita pela equipe (pessoa do cadastro). Já nasce confirmada; ignora o prazo. */
export function useAdminRegisterPerson(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userDataId: string): Promise<{ registrationId: string }> =>
      apiFetch(`/admin/courses/${courseId}/registrations`, {
        method: 'POST',
        body: JSON.stringify({ userDataId }),
      }).then(r => r.json()),
    onSuccess: () => invalidateRegistrations(queryClient, courseId),
  })
}

/** Confirma todas as inscrições pendentes; devolve quantas foram confirmadas. */
export function useConfirmAllRegistrations(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (): Promise<{ confirmed: number }> =>
      apiFetch(`/admin/courses/${courseId}/registrations/confirm-all`, { method: 'PATCH' }).then(r => r.json()),
    onSuccess: () => invalidateRegistrations(queryClient, courseId),
  })
}

// ─── presença e conclusão ────────────────────────────────────────────────────

// No cache as inscrições ficam como página ({ data }) ou lista completa (array).
type RegistrationsCache = { data?: Registration[] } | Registration[] | undefined

function patchCachedRegistration(cache: RegistrationsCache, id: string, attended: boolean | null): RegistrationsCache {
  const patch = (list: Registration[]) => list.map(r => (r.id === id ? { ...r, attended } : r))
  if (Array.isArray(cache)) return patch(cache)
  if (cache?.data) return { ...cache, data: patch(cache.data) }
  return cache
}

/**
 * Presença de uma inscrição: true = presente, false = faltou, null = desmarcar.
 * O botão muda na hora (sem esperar a lista recarregar), para ninguém clicar de
 * novo achando que não foi — o segundo clique desmarcaria.
 */
export function useSetRegistrationAttendance(courseId: string) {
  const queryClient = useQueryClient()
  const registrationsKey = ['admin', 'courses', courseId, 'registrations']
  const mutationKey = ['registration-attendance', courseId]
  return useMutation({
    mutationKey,
    mutationFn: ({ id, attended }: { id: string; attended: boolean | null }): Promise<{ id: string; attended: boolean | null }> =>
      apiFetch(`/admin/registrations/${id}/attendance`, {
        method: 'PATCH',
        body: JSON.stringify({ attended }),
      }).then(r => r.json()),
    onMutate: async ({ id, attended }) => {
      await queryClient.cancelQueries({ queryKey: registrationsKey })
      const previous = queryClient.getQueriesData<RegistrationsCache>({ queryKey: registrationsKey })
      queryClient.setQueriesData<RegistrationsCache>({ queryKey: registrationsKey }, old => patchCachedRegistration(old, id, attended))
      return { previous }
    },
    onError: (_e, _vars, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data))
    },
    onSettled: () => {
      // Várias marcações seguidas: recarrega só depois da última, senão a lista
      // volta ao estado antigo enquanto as outras ainda estão sendo gravadas.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey: registrationsKey })
      }
    },
  })
}

/** "Todos presentes": marca as inscrições confirmadas ainda sem marcar; devolve quantas mudaram. */
export function useMarkUnmarkedAttendance(courseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (attended: boolean): Promise<{ updated: number }> =>
      apiFetch(`/admin/courses/${courseId}/registrations/attendance`, {
        method: 'PATCH',
        body: JSON.stringify({ attended }),
      }).then(r => r.json()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'courses', courseId, 'registrations'] }),
  })
}

/** Conclui um curso em andamento (status COMPLETED). */
export function useCompleteCourse() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (courseId: string): Promise<{ id: string; status: 'COMPLETED' }> =>
      apiFetch(`/admin/courses/${courseId}/complete`, { method: 'PATCH' }).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
      queryClient.invalidateQueries({ queryKey: ['courses'] })
    },
  })
}
