import { useQueryClient } from '@tanstack/react-query'
import { apiErrorMessage } from '@/lib/api-error-message'
import { ApiError, apiUpload } from '@/lib/api'
import { useEffect, useState, useRef } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'
import MDEditor from '@uiw/react-md-editor'
import '@uiw/react-md-editor/markdown-editor.css'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslation } from 'react-i18next'
import { useAdminCourse, useCreateCourse, useUpdateCourse, useUploadBanner, useUploadGalleryPhoto } from '@/hooks/useCourse'
import type { CreateCourseResponse } from '@/hooks/useCourse'
import { useRooms } from '@/hooks/useRooms'
import { buildCourseBody } from '@/lib/course-body'
import { courseBaseSchema } from '@/lib/schemas'
import type { CourseFormData } from '@/lib/schemas'
import { courseToDuplicateForm } from '@/lib/course-duplicate'
import {
  conflictMessage, conflictsOf, emptySchedule, hoursLabel, normalizePlaceName, rowSignature, scheduleForDuplicate,
  scheduleFromCourse, scheduleToBody, seatsHint, sumHours, validateSchedule, validateSeats,
  type RoomLike, type ScheduleForm,
} from '@/lib/course-schedule'
import { Label } from '@/components/ui/label'
import { Images, X, ImageUp, ImagePlus, Upload } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DatePicker } from '@/components/ui/date-picker'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CourseScheduleEditor } from '@/components/courses/CourseScheduleEditor'
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form'
import type { Course } from '@/@types/course'
import { ErrorAlert } from '@/components/ErrorAlert'
import { EmptyState } from '@/components/EmptyState'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { ConfirmCloseDialog } from '@/components/confirm-close-dialog'
import { PhotoGrid } from '@/components/courses/PhotoGrid'
import { useConfirmDeletePhoto, photoCountLabel } from '@/hooks/useConfirmDeletePhoto'

// Formulário de criar, editar e duplicar curso. Fica fora do arquivo da rota:
// o que a rota exporta além de `Route` não é dividido pelo autoCodeSplitting e
// ia para o bundle inicial (junto com o editor de markdown), pesando o site público.

// O que cada status faz no site público (list-courses, get-course-detail e as
// regras de inscrição do backend).
const STATUS_HINTS: Record<Course['status'], string> = {
  UNPUBLISHED: 'Não aparece no site e a página do curso não abre. Ninguém consegue se inscrever.',
  PRIVATE: 'Não aparece na lista de cursos do site, mas quem tiver o link abre a página e pode se inscrever.',
  PUBLIC: 'Aparece na lista de cursos do site e aceita inscrições até o prazo.',
  IN_PROGRESS: 'Curso já começou: sai da lista do site; a página abre pelo link, mas não aceita novas inscrições.',
  COMPLETED: 'Curso concluído: não aparece na lista do site; a página abre pelo link, mas não aceita inscrições.',
}

// "Em andamento" e "Concluído" só aparecem no select ao editar um curso que já
// está num desses status (iniciar e concluir têm botões próprios); pela edição
// dá para desfazer a conclusão.
const courseFormSchema = courseBaseSchema

// ─── create / edit form dialog ────────────────────────────────────────────────

function emptyFormDefaults(): CourseFormData {
  return {
    name: '', description: '', status: 'UNPUBLISHED',
    schedule: emptySchedule(), seats: null,
    price: null, workloadHours: null,
    regDeadlineDate: '', regDeadlineHour: '', observations: '', eventNumber: '', minStudents: null,
  }
}

/** Curso para editar → formulário. Sem `schedule` (API de antes da F3), a programação sai do bloco. */
function courseToForm(c: Course, rooms: RoomLike[] | undefined): CourseFormData {
  return {
    name: c.title,
    description: c.description ?? '',
    status: c.status,
    schedule: scheduleFromCourse(c, rooms),
    seats: c.seats ?? null,
    price: c.price ?? null,
    workloadHours: c.workloadHours ?? null,
    regDeadlineDate: c.registrationDeadline ? c.registrationDeadline.slice(0, 10) : '',
    // A API manda o dia e, à parte, a hora do prazo (null = sem hora, vale o dia todo).
    regDeadlineHour: c.registrationDeadline ? (c.registrationDeadlineTime ?? c.registrationDeadline.slice(11, 16)) : '',
    observations: c.observations ?? '',
    eventNumber: c.eventNumber ?? '',
    minStudents: c.minStudents ?? null,
  }
}

// Botão "Enviar capa" sempre visível sobre a capa (no celular não há hover).
function BannerPickButton({ label, disabled }: { label: string; disabled?: boolean }) {
  return (
    <div className="absolute bottom-2 right-2">
      <Button variant="secondary" size="sm" type="button" disabled={disabled} className="shadow-float">
        <ImageUp className="size-4" />
        {label}
      </Button>
    </div>
  )
}

function BannerTab({ courseId }: { courseId: string | null }) {
  const { data: editing, isError, isFetching, refetch } = useAdminCourse(courseId ?? '')
  const uploadBanner = useUploadBanner(courseId ?? '')
  const uploadPhoto = useUploadGalleryPhoto(courseId ?? '')
  const removePhoto = useConfirmDeletePhoto(courseId ?? '')
  const bannerRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [bannerCacheBust, setBannerCacheBust] = useState(0)
  const { t } = useTranslation()

  // Sem isto a aba ficava em "Carregando…" para sempre quando o curso não vinha.
  if (courseId && !editing && isError) {
    return (
      <LoadErrorRetry
        className="py-12"
        message="Não foi possível carregar a capa e as fotos deste curso."
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    )
  }

  if (!courseId || !editing) {
    return (
      <EmptyState framed icon={Upload} title={t('admin.courses.form.save')} description={t('common.loading')} />
    )
  }

  async function handleBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setBannerError(null)
    try {
      await uploadBanner.mutateAsync(file)
      setBannerCacheBust(v => v + 1)
      toast.success('Banner atualizado.')
    } catch (err: unknown) {
      const msg = apiErrorMessage(err, 'Upload error.')
      setBannerError(msg)
      toast.error(msg)
    }
    e.target.value = ''
  }

  async function handlePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoError(null)
    try {
      await uploadPhoto.mutateAsync(file)
      toast.success('Foto adicionada.')
    } catch (err: unknown) {
      const msg = apiErrorMessage(err, 'Upload error.')
      setPhotoError(msg)
      toast.error(msg)
    }
    e.target.value = ''
  }

  const photos = editing.photoGallery ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Banner */}
      <div className="flex flex-col gap-3">
        <Label>{t('admin.courses.bannerUpload')}</Label>
        <div
          className="relative h-40 rounded-xl overflow-hidden bg-muted flex items-center justify-center border border-border cursor-pointer"
          onClick={() => bannerRef.current?.click()}
        >
          {editing.coverImage
            ? <img src={`${editing.coverImage}${bannerCacheBust ? `?v=${bannerCacheBust}` : ''}`} alt="Banner" className="h-full w-full object-cover" />
            : <ImageUp className="size-10 text-faint-foreground" aria-hidden />
          }
          <BannerPickButton label={t('admin.courses.bannerUpload')} disabled={uploadBanner.isPending} />
        </div>
        <input ref={bannerRef} type="file" accept="image/*" className="hidden" onChange={handleBanner} />
        <ErrorAlert message={bannerError} />
      </div>

      {/* Gallery */}
      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <div>
            <Label>{t('admin.courses.tabs.images')}</Label>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{photoCountLabel(photos.length)}</p>
          </div>
          <Button size="sm" variant="outline" type="button" onClick={() => photoRef.current?.click()} disabled={uploadPhoto.isPending}>
            <ImagePlus className="size-4" />
            {t('admin.courses.galleryUpload')}
          </Button>
        </div>
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
        <ErrorAlert message={photoError} />

        {photos.length === 0
          ? <EmptyState framed icon={Images} title={t('admin.courses.galleryEmpty')} className="py-8" />
          : <PhotoGrid
              photos={photos.map(p => ({ key: p.id, url: p.url, caption: p.caption }))}
              onRemove={removePhoto.ask}
              disabled={removePhoto.pending}
            />
        }
      </div>

      {removePhoto.dialog}
    </div>
  )
}

// Imagens escolhidas antes do curso existir — sobem logo após o create.
export type StagedImage = { file: File; url: string }

function StagedImagesTab({
  stagedBanner, onBannerChange, stagedPhotos, onPhotosChange, copiedCover, onCopiedCoverRemove,
}: {
  stagedBanner: StagedImage | null
  onBannerChange: (img: StagedImage | null) => void
  stagedPhotos: StagedImage[]
  onPhotosChange: (imgs: StagedImage[]) => void
  /** "Duplicar curso": capa do curso original que será copiada (se nenhuma outra for escolhida). */
  copiedCover?: string | null
  onCopiedCoverRemove?: () => void
}) {
  const bannerRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const { t } = useTranslation()

  function pickBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (stagedBanner) URL.revokeObjectURL(stagedBanner.url)
    onBannerChange({ file, url: URL.createObjectURL(file) })
    e.target.value = ''
  }

  function pickPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    onPhotosChange([...stagedPhotos, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))])
    e.target.value = ''
  }

  function removePhoto(url: string) {
    URL.revokeObjectURL(url)
    onPhotosChange(stagedPhotos.filter(p => p.url !== url))
  }

  const showCopiedCover = !stagedBanner && !!copiedCover

  return (
    <div className="flex flex-col gap-6">
      <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
        As imagens serão enviadas automaticamente assim que o curso for criado.
      </p>

      {/* Banner */}
      <div className="flex flex-col gap-3">
        <Label>{t('admin.courses.bannerUpload')}</Label>
        <div
          className="relative h-40 rounded-xl overflow-hidden bg-muted flex items-center justify-center border border-border cursor-pointer"
          onClick={() => bannerRef.current?.click()}
        >
          {stagedBanner
            ? <img src={stagedBanner.url} alt="Banner" className="h-full w-full object-cover" />
            : showCopiedCover
              ? <img src={copiedCover!} alt="Capa do curso original" className="h-full w-full object-cover" />
              : <ImageUp className="size-10 text-faint-foreground" aria-hidden />
          }
          <BannerPickButton label={t('admin.courses.bannerUpload')} />
        </div>
        {showCopiedCover && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>A capa do curso original será copiada. Para usar outra, clique na imagem.</span>
            {onCopiedCoverRemove && (
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onCopiedCoverRemove}>
                <X className="size-3.5" /> Não copiar a capa
              </Button>
            )}
          </div>
        )}
        <input ref={bannerRef} type="file" accept="image/*" className="hidden" onChange={pickBanner} />
      </div>

      {/* Gallery */}
      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <div>
            <Label>{t('admin.courses.tabs.images')}</Label>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{photoCountLabel(stagedPhotos.length)}</p>
          </div>
          <Button size="sm" variant="outline" type="button" onClick={() => photoRef.current?.click()}>
            <ImagePlus className="size-4" />
            {t('admin.courses.galleryUpload')}
          </Button>
        </div>
        <input ref={photoRef} type="file" accept="image/*" multiple className="hidden" onChange={pickPhotos} />
        {stagedPhotos.length === 0
          ? <EmptyState framed icon={Images} title={t('admin.courses.galleryEmpty')} className="py-8" />
          : <PhotoGrid
              photos={stagedPhotos.map(p => ({ key: p.url, url: p.url }))}
              onRemove={removePhoto}
            />
        }
      </div>
    </div>
  )
}

type CourseFormDialogProps = {
  open: boolean
  editing: Course | null
  /** "Duplicar curso": abre a criação preenchida com os dados deste curso. */
  duplicateOf?: Course | null
  onClose: () => void
}

export function CourseFormDialog(props: CourseFormDialogProps) {
  // Cada abertura é uma sessão nova (formulário com os dados do curso ou vazio,
  // sem imagens pendentes). Fechar não troca a chave, então a animação de saída
  // continua com o mesmo conteúdo.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(props.open)
  if (props.open !== wasOpen) {
    setWasOpen(props.open)
    if (props.open) setSession(s => s + 1)
  }
  return <CourseFormDialogSession key={session} {...props} />
}

function CourseFormDialogSession({ open, editing, duplicateOf = null, onClose }: CourseFormDialogProps) {
  const { data: rooms, isLoading: roomsLoading, isError: roomsError, isFetching: roomsFetching, refetch: refetchRooms } = useRooms()
  const createCourse = useCreateCourse()
  const updateCourse = useUpdateCourse(editing?.id ?? '')
  const { t } = useTranslation()

  const isCreating = !editing
  const source = isCreating ? duplicateOf : null
  const startedStatus = editing?.status === 'IN_PROGRESS' || editing?.status === 'COMPLETED'
  const queryClient = useQueryClient()

  // imagens escolhidas antes do curso existir (modo criação)
  const [stagedBanner, setStagedBanner] = useState<StagedImage | null>(null)
  const [stagedPhotos, setStagedPhotos] = useState<StagedImage[]>([])
  // Libera as prévias (object URLs) quando esta sessão do formulário sai da tela.
  const stagedRef = useRef({ stagedBanner, stagedPhotos })
  useEffect(() => { stagedRef.current = { stagedBanner, stagedPhotos } }, [stagedBanner, stagedPhotos])
  useEffect(() => () => {
    const { stagedBanner: banner, stagedPhotos: photos } = stagedRef.current
    if (banner) URL.revokeObjectURL(banner.url)
    for (const photo of photos) URL.revokeObjectURL(photo.url)
  }, [])
  const [uploadingStaged, setUploadingStaged] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  // Duplicar: copiar a capa e quais instrutores do curso original.
  const [copyCover, setCopyCover] = useState(!!source?.coverImage)
  const [keptInstructors, setKeptInstructors] = useState<Set<string>>(
    () => new Set(source?.instructors.map(i => i.id) ?? []),
  )

  // Os valores iniciais são calculados uma vez por abertura (as linhas da
  // programação ganham chaves novas a cada cálculo).
  const [initialValues] = useState<CourseFormData>(() =>
    editing ? courseToForm(editing, rooms) : source ? courseToDuplicateForm(source, rooms) : emptyFormDefaults())

  const form = useForm<CourseFormData>({
    resolver: zodResolver(courseFormSchema),
    mode: 'onTouched',
    defaultValues: initialValues,
  })

  // API de antes da F3: o curso não traz a programação nem o `roomId`, e a sala
  // dos horários é achada pelo NOME (`location`) — mas a lista de salas costuma
  // chegar depois de o diálogo abrir. `reset` e não `setValue`: a sala gravada é
  // o ponto de partida do formulário, não uma alteração de quem abriu (com
  // `setValue`, fechar perguntaria "sair sem salvar?" sem ninguém ter mexido).
  const origem = editing ?? source
  useEffect(() => {
    if (!origem || !rooms || (origem.schedule?.length ?? 0) > 0 || origem.roomId) return
    const atual = form.getValues('schedule')
    const semSala = atual.days.some(d => d.rows.some(r => r.place.kind === 'ROOM' && !r.place.roomId))
    if (!semSala) return
    const schedule = editing ? scheduleFromCourse(origem, rooms) : scheduleForDuplicate(origem, rooms)
    if (schedule.days.some(d => d.rows.some(r => r.place.kind === 'ROOM' && r.place.roomId))) {
      form.reset({ ...form.getValues(), schedule })
    }
  }, [origem, editing, rooms, form])

  const [tab, setTab] = useState('info')
  // Os avisos da programação aparecem todos depois da primeira tentativa de salvar.
  const [showScheduleErrors, setShowScheduleErrors] = useState(false)
  // Conflitos de sala devolvidos pela API, por linha, com a assinatura da linha
  // na hora do erro: mexer na linha tira a marca.
  const [conflicts, setConflicts] = useState<Record<string, { message: string; signature: string }>>({})
  // A seção da programação: "Ver o horário" procura nela a linha marcada.
  const scheduleRef = useRef<HTMLDivElement>(null)

  // Carga horária (decisão 008, 6.6): acompanha a soma dos horários enquanto
  // bate com ela; digitar outro número deixa "corrigida à mão".
  const [workloadAuto, setWorkloadAuto] = useState(() => {
    const total = Math.round(sumHours(initialValues.schedule))
    if (initialValues.workloadHours == null) return !editing
    return initialValues.workloadHours === total
  })

  // Locais externos que este curso já usa (o aviso "Usado em N cursos" não conta o próprio curso).
  const [savedPlaces] = useState(() => new Set(
    (editing?.schedule ?? []).filter(s => s.place.kind === 'EXTERNAL').map(s => normalizePlaceName(s.place.name)),
  ))

  const schedule = useWatch({ control: form.control, name: 'schedule' }) as ScheduleForm
  const seats = useWatch({ control: form.control, name: 'seats' })
  const scheduleIssues = validateSchedule(schedule)
  const hours = sumHours(schedule)
  const hint = seatsHint(rooms, schedule)
  const visibleConflicts: Record<string, string> = {}
  for (const [rowKey, c] of Object.entries(conflicts)) {
    if (rowSignature(schedule, rowKey) === c.signature) visibleConflicts[rowKey] = c.message
  }

  function changeSchedule(next: ScheduleForm) {
    form.setValue('schedule', next, { shouldDirty: true })
    if (workloadAuto) {
      const total = Math.round(sumHours(next))
      form.setValue('workloadHours', total > 0 ? total : null, { shouldDirty: true })
    }
    if (form.formState.errors.seats) form.clearErrors('seats')
  }

  function applyScheduleSum() {
    setWorkloadAuto(true)
    const total = Math.round(sumHours(form.getValues('schedule')))
    form.setValue('workloadHours', total > 0 ? total : null, { shouldDirty: true, shouldValidate: true })
  }

  // Vagas que valem e o aviso "O curso já tem N inscritos." (só na edição).
  const effectiveSeats = seats ?? hint.roomCapacity
  const belowEnrolled = !!editing && effectiveSeats != null && effectiveSeats < (editing.enrolled ?? 0)

  const isPending = createCourse.isPending || updateCourse.isPending || uploadingStaged

  // Guard de alterações não salvas ao fechar.
  const formDirty = form.formState.isDirty || !!stagedBanner || stagedPhotos.length > 0
  function requestClose() {
    if (formDirty && !isPending) setConfirmClose(true)
    else onClose()
  }

  function toggleInstructor(id: string) {
    setKeptInstructors(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function onSubmit(data: CourseFormData) {
    // Mesmas regras da API (decisão 008, 6.1 e 6.8), conferidas antes de mandar.
    const issues = validateSchedule(data.schedule)
    const seatsError = validateSeats(data.seats, data.schedule)
    if (issues.length > 0 || seatsError) {
      setShowScheduleErrors(true)
      if (seatsError) form.setError('seats', { message: seatsError })
      form.setError('root', { message: issues[0]?.message ?? seatsError ?? '' })
      setTab('info')
      return
    }
    setConflicts({})
    const rowKeys = scheduleToBody(data.schedule, !!editing).rowKeys
    // Duplicar: a capa escolhida aqui vence a cópia; instrutores só os marcados.
    const wantCoverCopy = !!source && copyCover && !!source.coverImage && !stagedBanner
    const instructorIds = source ? source.instructors.filter(i => keptInstructors.has(i.id)).map(i => i.id) : []
    try {
      if (editing) {
        await updateCourse.mutateAsync(buildCourseBody(data, true))
      } else {
        const res = await createCourse.mutateAsync({
          ...buildCourseBody(data, false),
          ...(wantCoverCopy ? { copyCoverFromCourseId: source!.id } : {}),
          ...(instructorIds.length > 0
            ? { copyInstructorsFromCourseId: source!.id, instructorAssignmentIds: instructorIds }
            : {}),
        })
        const created = await res.json().catch(() => null) as CreateCourseResponse | null

        const copyProblems: string[] = []
        if (wantCoverCopy && created?.coverCopied === false) {
          copyProblems.push('a imagem de capa não foi copiada. Envie a imagem de capa pela edição')
        }
        if (instructorIds.length > 0 && (created?.instructorsCopied ?? instructorIds.length) < instructorIds.length) {
          copyProblems.push('nem todos os instrutores foram copiados. Confira a aba Instrutores')
        }
        if (copyProblems.length) toast.warning(`Curso criado, mas ${copyProblems.join('; ')}.`)

        // sobe as imagens escolhidas antes do curso existir
        if (created?.id && (stagedBanner || stagedPhotos.length > 0)) {
          setUploadingStaged(true)
          const failed: string[] = []
          if (stagedBanner) {
            try { await apiUpload(`/courses/${created.id}/banner`, stagedBanner.file) }
            catch { failed.push('banner') }
          }
          for (const photo of stagedPhotos) {
            try { await apiUpload(`/courses/${created.id}/gallery`, photo.file) }
            catch { failed.push(photo.file.name) }
          }
          setUploadingStaged(false)
          queryClient.invalidateQueries({ queryKey: ['admin', 'courses'] })
          queryClient.invalidateQueries({ queryKey: ['courses'] })
          if (failed.length) {
            // upload parcial: avisa e NÃO dispara o toast de sucesso
            toast.error(`Curso criado, mas falhou o upload de: ${failed.join(', ')}. Adicione pela edição.`)
            onClose()
            return
          }
        }
        if (copyProblems.length) {
          onClose()
          return
        }
      }
      toast.success(editing ? 'Curso atualizado com sucesso.' : 'Curso criado com sucesso.')
      onClose()
    } catch (e: unknown) {
      setUploadingStaged(false)
      const msg = apiErrorMessage(e, t('common.error'))
      form.setError('root', { message: msg })
      // Sala ocupada: a API manda todos os conflitos, com a posição do horário no
      // `schedule` enviado; a linha do editor fica marcada com o que ocupa a sala e
      // a frase da API fica na caixa de baixo, com "Ver o horário". Sem o aviso
      // flutuante: era a terceira vez que o conflito aparecia (SR-179).
      const found = e instanceof ApiError ? conflictsOf(e.data) : []
      if (found.length > 0) {
        const marks: Record<string, { message: string; signature: string }> = {}
        for (const c of found) {
          const rowKey = rowKeys[c.index]
          if (rowKey && !marks[rowKey]) marks[rowKey] = { message: conflictMessage(c), signature: rowSignature(data.schedule, rowKey) }
        }
        setConflicts(marks)
        setTab('info')
        return
      }
      toast.error(msg)
    }
  }

  // "Ver o horário": a caixa do erro fica fora da parte que rola, e a linha marcada
  // costuma estar fora da tela (no celular, quase sempre). Leva a primeira linha
  // marcada para o meio da aba e põe o foco nela; o Tab seguinte cai no Início.
  // Rola só a aba: o scrollIntoView rolaria também a janela do diálogo (que é
  // overflow-hidden, e o cabeçalho sumia para cima) e a página atrás dela.
  const conflictCount = Object.keys(visibleConflicts).length
  function showConflictRow() {
    flushSync(() => setTab('info'))
    const row = scheduleRef.current?.querySelector<HTMLElement>('[data-conflito]')
    if (!row) return
    const scroller = row.closest<HTMLElement>('[role="tabpanel"]')
    if (scroller) {
      const r = row.getBoundingClientRect()
      const s = scroller.getBoundingClientRect()
      scroller.scrollTop += r.top - s.top - Math.max(0, (s.height - r.height) / 2)
    }
    row.focus({ preventScroll: true })
  }

  const status = useWatch({ control: form.control, name: 'status' })

  return (
    <>
    <Dialog open={open} onOpenChange={isOpen => { if (!isOpen) requestClose() }}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogTitle className="text-xl">
            {editing ? t('admin.courses.editCourse') : source ? 'Duplicar curso' : t('admin.courses.newCourse')}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex-1 overflow-hidden flex flex-col">
            <Tabs value={tab} onValueChange={setTab} className="flex-1 overflow-hidden flex flex-col">
              <TabsList className="mx-6 mt-4 max-w-[calc(100%-3rem)]">
                <TabsTrigger value="info">{t('admin.courses.tabs.info')}</TabsTrigger>
                <TabsTrigger value="description">{t('admin.courses.tabs.description')}</TabsTrigger>
                <TabsTrigger value="images">{t('admin.courses.tabs.images')}</TabsTrigger>
              </TabsList>

              <TabsContent value="info" className="flex-1 overflow-y-auto px-6 pb-4 space-y-4">
                {source && (
                  <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                    Cópia de <strong className="text-foreground">{source.title}</strong>. A programação foi copiada: escolha a data do primeiro dia em "Começa em", preencha o prazo de inscrição e confira os dados antes de criar. A galeria de fotos não é copiada.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="status" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('admin.courses.form.status')}</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="UNPUBLISHED">{t('admin.courses.form.statusDraft')}</SelectItem>
                          <SelectItem value="PRIVATE">{t('admin.courses.form.statusPrivate')}</SelectItem>
                          <SelectItem value="PUBLIC">{t('admin.courses.form.statusPublic')}</SelectItem>
                          {startedStatus && (
                            <>
                              <SelectItem value="IN_PROGRESS">{t('admin.courses.form.statusInProgress')}</SelectItem>
                              <SelectItem value="COMPLETED">Concluído</SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="eventNumber" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('admin.courses.form.eventNumber')}</FormLabel>
                      <FormControl><Input {...field} placeholder="Ex: 261676" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  {status && (
                    <p className="col-span-2 -mt-2 text-xs text-muted-foreground">{STATUS_HINTS[status]}</p>
                  )}
                </div>

                <FormField control={form.control} name="name" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('admin.courses.form.title')}</FormLabel>
                    <FormControl><Input {...field} placeholder="Ex: Manejo Integrado de Pragas no Milho" /></FormControl>
                    <p className="text-xs text-muted-foreground">{t('admin.courses.form.titleHint')}</p>
                    <FormMessage />
                  </FormItem>
                )} />

                <div ref={scheduleRef} className="border-t pt-4">
                  <CourseScheduleEditor
                    value={schedule}
                    onChange={changeSchedule}
                    rooms={rooms}
                    roomsLoading={roomsLoading}
                    roomsError={roomsError}
                    onRetryRooms={() => void refetchRooms()}
                    retryingRooms={roomsFetching}
                    issues={scheduleIssues}
                    showErrors={showScheduleErrors}
                    conflicts={visibleConflicts}
                    savedPlaces={savedPlaces}
                  />
                </div>

                <FormItem>
                  <FormLabel>{t('admin.courses.form.regDeadlineDate')}</FormLabel>
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <FormField control={form.control} name="regDeadlineDate" render={({ field }) => (
                      <DatePicker value={field.value ?? ''} onChange={field.onChange} />
                    )} />
                    <FormField control={form.control} name="regDeadlineHour" render={({ field }) => (
                      <FormControl><Input type="time" {...field} className="w-27.5" /></FormControl>
                    )} />
                  </div>
                  <p className="text-xs text-muted-foreground">Sem hora: vale até o fim do dia.</p>
                </FormItem>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="price" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('admin.courses.form.price')}</FormLabel>
                      <FormControl><Input type="number" min="0" step="0.01" placeholder="0" value={field.value ?? ''} onChange={e => field.onChange(e.target.value === '' ? null : e.target.valueAsNumber)} onBlur={field.onBlur} ref={field.ref} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="workloadHours" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('admin.courses.form.workload')}</FormLabel>
                      <FormControl><Input type="number" min="0" placeholder="0" value={field.value ?? ''} onChange={e => { setWorkloadAuto(false); field.onChange(e.target.value === '' ? null : e.target.valueAsNumber) }} onBlur={field.onBlur} ref={field.ref} /></FormControl>
                      {workloadAuto ? (
                        <p className="text-xs text-muted-foreground">Acompanha a soma dos horários.</p>
                      ) : (
                        <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                          <span className="num">Soma dos horários: {hoursLabel(hours)}</span>
                          <span aria-hidden>·</span>
                          <button type="button" onClick={applyScheduleSum} className="inline-flex min-h-8 items-center font-medium text-primary underline underline-offset-4">
                            Usar a soma
                          </button>
                        </p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="minStudents" render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('admin.courses.form.minStudents')}</FormLabel>
                      <FormControl><Input type="number" min="0" placeholder="0" value={field.value ?? ''} onChange={e => field.onChange(e.target.value === '' ? null : e.target.valueAsNumber)} onBlur={field.onBlur} ref={field.ref} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  {/* Vagas (decisão 008, 6.8): vazio = a capacidade da sala principal (a do
                      primeiro horário em sala); sem sala nenhuma, obrigatório. */}
                  <FormField control={form.control} name="seats" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Vagas{hint.required ? ' *' : ''}</FormLabel>
                      <FormControl><Input type="number" min="1" step="1" placeholder={hint.placeholder} value={field.value ?? ''} onChange={e => field.onChange(e.target.value === '' ? null : e.target.valueAsNumber)} onBlur={field.onBlur} ref={field.ref} /></FormControl>
                      {belowEnrolled && (
                        <p className="text-xs text-warning">O curso já tem {editing!.enrolled} inscritos.</p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <FormField control={form.control} name="observations" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('admin.courses.form.observations')}</FormLabel>
                    <FormControl><Input {...field} placeholder="Ex: Maiores de 18 anos" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />

                {source && source.instructors.length > 0 && (
                  <div className="space-y-2">
                    <Label>Instrutores</Label>
                    <p className="text-xs text-muted-foreground">Os marcados serão copiados para o novo curso.</p>
                    <ul className="flex flex-col gap-1.5">
                      {source.instructors.map(i => (
                        <li key={i.id}>
                          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={keptInstructors.has(i.id)}
                              onChange={() => toggleInstructor(i.id)}
                            />
                            <span className="font-medium">{i.name}</span>
                            {(i.title || i.category) && (
                              <span className="text-xs text-muted-foreground">{[i.title, i.category].filter(Boolean).join(' · ')}</span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="description" className="flex-1 overflow-y-auto px-6 pb-4 space-y-4">
                <FormField control={form.control} name="description" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('admin.courses.form.fullDescription')}</FormLabel>
                    <FormControl>
                      <div data-color-mode="light" className="overflow-hidden rounded-lg border border-input">
                        <MDEditor
                          value={field.value ?? ''}
                          onChange={val => field.onChange(val ?? '')}
                          onBlur={field.onBlur}
                          height={380}
                          preview="live"
                          visibleDragbar={false}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </TabsContent>

              <TabsContent value="images" className="flex-1 overflow-y-auto px-6 pb-4">
                {isCreating
                  ? <StagedImagesTab
                      stagedBanner={stagedBanner}
                      onBannerChange={setStagedBanner}
                      stagedPhotos={stagedPhotos}
                      onPhotosChange={setStagedPhotos}
                      copiedCover={source && copyCover ? source.coverImage : null}
                      onCopiedCoverRemove={() => setCopyCover(false)}
                    />
                  : <BannerTab courseId={editing?.id ?? null} />}
              </TabsContent>
            </Tabs>

            {form.formState.errors.root && (
              <div className="px-6">
                <ErrorAlert
                  message={form.formState.errors.root.message ?? null}
                  action={conflictCount > 0 ? (
                    <button
                      type="button"
                      onClick={showConflictRow}
                      className="inline-flex min-h-11 items-center rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 md:min-h-8"
                    >
                      {conflictCount === 1 ? 'Ver o horário' : 'Ver o primeiro horário'}
                    </button>
                  ) : undefined}
                />
              </div>
            )}

            <div className="px-6 py-4 border-t bg-muted/30 flex justify-end gap-2 shrink-0">
              <Button type="button" variant="outline" onClick={requestClose}>{t('common.cancel')}</Button>
              {/* Sempre clicável (menos salvando): o que falta aparece ao clicar, na linha
                  da programação e no aviso de baixo — um botão desligado não dizia o porquê. */}
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? (isCreating ? t('admin.courses.form.creating') : t('admin.courses.form.saving'))
                  : (isCreating ? t('admin.courses.form.create') : t('admin.courses.form.save'))}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
    <ConfirmCloseDialog
      open={confirmClose}
      onConfirm={() => { setConfirmClose(false); onClose() }}
      onCancel={() => setConfirmClose(false)}
    />
    </>
  )
}
