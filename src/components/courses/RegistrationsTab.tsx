import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FaWhatsapp } from 'react-icons/fa'
import { useTranslation } from 'react-i18next'
import { usePermissions } from '@/hooks/usePermissions'
import { useOrgInfo } from '@/hooks/useSiteSettings'
import { useAdminCourse, adminCourseQuery, fetchAllCourseRegistrations, useAllCourseRegistrations, useAdminRegisterPerson, useConfirmAllRegistrations, useSetRegistrationAttendance, useMarkUnmarkedAttendance } from '@/hooks/useCourse'
import { useCourseRegistrations, useCancelRegistration, useConfirmRegistration, useUpdateRegistrationNotes, useStartCourse, useUploadRegistrationFicha, useDeleteRegistrationFicha, openRegistrationFicha } from '@/hooks/useAdmin'
import type { UserDataDetail, Registration } from '@/hooks/useAdmin'
import { apiErrorMessage } from '@/lib/api-error-message'
import { ApiError, apiFetch } from '@/lib/api'
import { alvoDoDocumento, erroDoDocumento, registrarDocumento, TEXTOS_DO_REGISTRO } from '@/lib/registrar-documento'
import { calcAge } from '@/utils/age'
import { hasCourseStarted } from '@/utils/course-status'
import { attendanceCounts, attendanceSummary } from '@/utils/course-attendance'
import { formatDateTimeBrasilia } from '@/utils/format-datetime-brasilia'
import { maskCPF, maskPhone } from '@/utils/masks'
import { whatsappUrl, telHref, uniqueContactLines, phoneKey } from '@/lib/contact-links'
import { copyText } from '@/lib/copy-text'
import { cn } from '@/lib/utils'
import { isByDay } from '@/lib/course-schedule'
import { ExportMenu } from '@/components/export/ExportMenu'
import { PermissionButton } from '@/components/PermissionButton'
import { SegmentedControl } from '@/components/SegmentedControl'
import type { SegmentedOption } from '@/components/SegmentedControl'
import { Camera, CheckCheck, CircleCheckBig, Circle, CircleOff, ClipboardList, Eye, FileDown, FileSignature, FileText, IdCard, Loader2, Tags, Mail, Paperclip, Phone, PlayCircle, StickyNote, UserCheck, UserPlus, UserRoundCheck, UserRoundX, UserX, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import type { Course } from '@/@types/course'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { Pagination } from '@/components/ui/pagination'
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog'
import { MemberBadge } from '@/components/MemberBadge'
import { EmptyState } from '@/components/EmptyState'
import { InitialsAvatar } from '@/components/InitialsAvatar'
import { RowActions } from '@/components/RowActions'
import { PersonPicker } from '@/components/PersonPicker'
import type { PickedPerson } from '@/components/PersonPicker'
import { RegistrationNoteEditor } from '@/components/courses/RegistrationNoteEditor'

// Inscrições de um curso (aba "Inscrições" da janela do curso), fora do arquivo da
// rota para poder ser testada. A API entrega da mais antiga para a mais nova
// (ordem de chegada): a tela mostra na ordem recebida, sem reordenar.

// O ícone do WhatsApp vem do react-icons; o RowActions só precisa de um componente que
// aceite `className` e `aria-hidden`, como os do lucide.
const WhatsAppIcon = FaWhatsapp as unknown as LucideIcon

/**
 * A ficha de inscrição (uma e "Exportar todas") lê a ficha completa da pessoa
 * (`GET /admin/users/:id`), que pede READ_USER além do READ_COURSE da janela do
 * curso. Sem ela, o botão fica desligado com este motivo (SR-111), como o campo
 * de pessoa no montador das inscrições.
 */
const FICHA_PEDE_LER_USUARIOS = 'Pede a permissão Visualizar usuários'

/**
 * A mensagem de quando a ficha não sai. O 403 da busca da pessoa (a permissão
 * tirada depois que a tela carregou) diz que falta permissão, como o 403 do
 * registro na auditoria, em vez do "Erro ao gerar a ficha de inscrição.".
 */
function erroDaFicha(e: unknown, fallback: string): string {
  if (e instanceof ApiError && e.status === 403) return TEXTOS_DO_REGISTRO.semPermissao
  return erroDoDocumento(e, fallback)
}

/**
 * O apelido da pessoa, para os crachás e as etiquetas: o `userData.nickname` da lista de
 * inscrições (SR-190). Sem apelido (ou na API de antes da SR-190), null, e sai o primeiro nome.
 */
function apelidoDaInscricao(userData: Pick<Registration['userData'], 'name' | 'nickname'>): string | null {
  return userData.nickname ?? null
}

// Mapeia com concorrência limitada para não inundar a API (preserva a ordem).
async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`
}

/**
 * Filtro da lista de inscrições (SR-158): Todas, Confirmadas ou A confirmar. Vira o
 * `confirmed` da página (`GET …/registrations?confirmed=true|false`; Todas não manda).
 * Só a lista e a paginação mudam: "Confirmar todas", "Todos presentes", a lista de
 * presença, as fichas, a planilha e "Copiar telefones/e-mails" continuam com todas.
 */
type FiltroInscricoes = 'todas' | 'confirmadas' | 'a-confirmar'

const CONFIRMED_DO_FILTRO: Record<FiltroInscricoes, boolean | undefined> = {
  todas: undefined,
  confirmadas: true,
  'a-confirmar': false,
}

/**
 * O controle de segmento empilha rótulo e número em três colunas quando a aba é
 * estreita (o celular: a 360 px a aba tem uns 275, e "Confirmadas" ocupa 82 dos 84
 * de cada coluna, por isso o `px-0.5`), sem rolar de lado; de 448 px para cima, numa
 * linha só. Mede o contêiner, não a tela.
 */
const FILTRO_ESTREITO = [
  'w-full @md:w-auto',
  '@max-md:grid @max-md:grid-cols-3',
  '@max-md:[&>button]:h-auto @max-md:[&>button]:min-h-11 @max-md:[&>button]:flex-col @max-md:[&>button]:justify-center',
  '@max-md:[&>button]:gap-0 @max-md:[&>button]:px-0.5 @max-md:[&>button]:py-1 @max-md:[&>button]:whitespace-normal',
  '@max-md:[&>button]:text-center @max-md:[&>button]:leading-tight',
].join(' ')

// Inscrição feita pela equipe: escolhe a pessoa do cadastro.
function AddRegistrationDialog({ courseId, open, onClose, registeredIds }: {
  courseId: string
  open: boolean
  onClose: () => void
  registeredIds?: Set<string>
}) {
  const register = useAdminRegisterPerson(courseId)
  const [picked, setPicked] = useState<PickedPerson | null>(null)

  function close() {
    setPicked(null)
    onClose()
  }

  async function submit() {
    if (!picked) return
    try {
      await register.mutateAsync(picked.id)
      toast.success(`${picked.name} foi inscrito(a) no curso.`)
      close()
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Não foi possível inscrever a pessoa.'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={isOpen => { if (!isOpen && !register.isPending) close() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Inscrever pessoa</DialogTitle>
          <DialogDescription>
            Busque a pessoa no cadastro. A inscrição já entra confirmada, mesmo depois do prazo de inscrição.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-72">
          {picked ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3">
              <div className="min-w-0">
                <p className="font-medium wrap-break-word">{picked.name}</p>
                {picked.cpf && <p className="text-xs text-muted-foreground font-mono">{maskCPF(picked.cpf)}</p>}
              </div>
              <Button variant="outline" size="sm" onClick={() => setPicked(null)} disabled={register.isPending}>
                Trocar
              </Button>
            </div>
          ) : (
            <PersonPicker
              onPick={setPicked}
              excludeIds={registeredIds}
              excludedLabel="já inscrita"
              autoFocus
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={register.isPending}>Cancelar</Button>
          <Button onClick={submit} disabled={!picked || register.isPending}>
            {register.isPending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
            {register.isPending ? 'Inscrevendo...' : 'Inscrever'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RegistrationsTab({
  courseId,
  eventNumber,
  courseTitle,
  courseStatus,
}: {
  courseId: string
  eventNumber: string | null
  courseTitle: string
  courseStatus: string
}) {
  const [page, setPage] = useState(1)
  const limit = 20
  // O filtro fica só no estado da aba: a aba da janela do curso não vai para a URL
  // (o `?aba=` da rota só abre a janela), então ele volta a "Todas" ao reabrir.
  const [filtro, setFiltro] = useState<FiltroInscricoes>('todas')
  const confirmed = CONFIRMED_DO_FILTRO[filtro]
  const { data: resp, isLoading, isError: regsError, isFetching: regsFetching, refetch: refetchRegs } = useCourseRegistrations(courseId, { page, limit, confirmed })
  // A API sem o filtro (a da produção até subir a SR-157) ignora o `confirmed` e
  // devolve todas: a página é filtrada aqui também, para a lista não mostrar o que
  // não foi pedido. Com a API nova não muda nada.
  const registrations = (resp?.data ?? []).filter(r => confirmed === undefined || r.confirmed === confirmed)
  // Da lista filtrada: paginação e vazio.
  const total = resp?.total ?? 0
  const totalPages = resp ? Math.ceil(total / limit) : 1
  // Todas as inscrições (não só a página): quem já está inscrito, pendentes e contatos.
  const allRegs = useAllCourseRegistrations(courseId)
  const cancelReg = useCancelRegistration(courseId)
  const confirmReg = useConfirmRegistration(courseId)
  const salvarNota = useUpdateRegistrationNotes(courseId)
  // A inscrição com o campo da observação aberto (um de cada vez) e o erro dele.
  const [notaAberta, setNotaAberta] = useState<string | null>(null)
  const [erroDaNota, setErroDaNota] = useState<string | null>(null)
  const confirmAll = useConfirmAllRegistrations(courseId)
  const startCourse = useStartCourse()
  const uploadFicha = useUploadRegistrationFicha(courseId)
  const deleteFicha = useDeleteRegistrationFicha(courseId)
  const [fichaBusyId, setFichaBusyId] = useState<string | null>(null)
  // Um seletor de arquivo só, para "Anexar ficha preenchida (PDF)": a ação fica no menu da linha.
  const fichaInputRef = useRef<HTMLInputElement>(null)
  const fichaTargetRef = useRef<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Registration | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  const [copying, setCopying] = useState<'phones' | 'emails' | null>(null)
  const [fichaId, setFichaId] = useState<string | null>(null)
  const [exportingAll, setExportingAll] = useState(false)
  const [startOpen, setStartOpen] = useState(false)
  const setAttendance = useSetRegistrationAttendance(courseId)
  const markAllPresent = useMarkUnmarkedAttendance(courseId)
  const [markAllOpen, setMarkAllOpen] = useState(false)
  const [exportingLista, setExportingLista] = useState(false)
  const [exportingTermo, setExportingTermo] = useState(false)
  const [exportingCrachas, setExportingCrachas] = useState(false)
  const [exportingEtiquetas, setExportingEtiquetas] = useState(false)
  const [exportingVerso, setExportingVerso] = useState(false)
  // Dados do Sindicato (Configurações) para o cabeçalho do termo de uso de imagem.
  const org = useOrgInfo()
  const { data: courseDetail } = useAdminCourse(courseId)
  const queryClient = useQueryClient()
  const { can, isLoading: carregandoPermissoes, isError: semAsPermissoes } = usePermissions()
  const canManage = can('UPDATE_COURSE')
  // Só depois de saber as permissões: carregando ou com falha, o botão fica ligado e quem decide é a API.
  const fichaSemPermissao = !carregandoPermissoes && !semAsPermissoes && !can('READ_USER') ? FICHA_PEDE_LER_USUARIOS : null
  const { t } = useTranslation()

  const inProgress = courseStatus === 'IN_PROGRESS'
  const completed = courseStatus === 'COMPLETED'
  const registeredIds = allRegs.data ? new Set(allRegs.data.map(r => r.userDataId)) : undefined
  const pendingCount = allRegs.data?.filter(r => !r.confirmed).length ?? 0
  // Quantas inscrições o curso tem, sem o filtro: o texto do topo, os botões que valem
  // para todas e o "Todos (N)" da planilha. Em "Todas" é o total da página, como antes.
  const totalTodas = filtro === 'todas' ? (resp ? total : undefined) : allRegs.data?.length
  const temInscricoes = (totalTodas ?? total) > 0
  // O número de cada opção do filtro sai da lista completa, sem chamada nova; enquanto
  // ela carrega, só o rótulo.
  const contagemDoFiltro: Record<FiltroInscricoes, number> | null = allRegs.data
    ? { todas: allRegs.data.length, confirmadas: allRegs.data.length - pendingCount, 'a-confirmar': pendingCount }
    : null
  // Presença: aparece quando o curso já começou (iniciado, concluído ou chegou o dia do início).
  const started = hasCourseStarted({ status: courseStatus, startDate: courseDetail?.startDate })
  const counts = allRegs.data ? attendanceCounts(allRegs.data) : null
  // "Todos presentes" só marca as confirmadas ainda sem marcar (mesma regra do backend).
  const unmarkedConfirmed = counts?.unmarked ?? 0

  // Página que ficou vazia volta para a última que existe: cancelar a última inscrição
  // de uma página > 1, ou confirmar a última de uma página com o filtro "A confirmar".
  const ultimaPagina = Math.max(totalPages, 1)
  if (resp && page > ultimaPagina) {
    setPage(ultimaPagina)
  }

  // Trocar o filtro volta para a página 1 (a página 3 de "Todas" pode não existir em "Confirmadas").
  function trocarFiltro(novo: FiltroInscricoes) {
    setFiltro(novo)
    setPage(1)
  }

  const opcoesDoFiltro: SegmentedOption<FiltroInscricoes>[] = ([
    ['todas', t('admin.courses.registrationFilter.all')],
    ['confirmadas', t('admin.courses.registrationFilter.confirmed')],
    ['a-confirmar', t('admin.courses.registrationFilter.pending')],
  ] as const).map(([value, rotulo]) => ({
    value,
    // Dois pedaços: numa linha no computador; rótulo em cima e número embaixo na aba
    // estreita. O espaço fica fora dos `span` para o nome do botão ser "Todas (3)" (o
    // flex não desenha o espaço solto; quem separa é o `gap` do botão).
    label: (
      <>
        <span>{rotulo}</span>
        {contagemDoFiltro && <>{' '}<span className="tabular-nums">({contagemDoFiltro[value]})</span></>}
      </>
    ),
  }))
  const vazioDoFiltro: Record<FiltroInscricoes, string> = {
    todas: t('admin.courses.noRegistrations'),
    confirmadas: t('admin.courses.registrationFilter.emptyConfirmed'),
    'a-confirmar': t('admin.courses.registrationFilter.emptyPending'),
  }

  async function handleStart() {
    try {
      await startCourse.mutateAsync(courseId)
      toast.success('Curso iniciado. Status: Em andamento.')
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Não foi possível iniciar o curso.'))
    } finally {
      setStartOpen(false)
    }
  }

  // Clicar no botão já marcado desmarca (volta a "sem marcar").
  function markAttendance(reg: Registration, value: boolean) {
    const attended = reg.attended === value ? null : value
    setAttendance.mutate(
      { id: reg.id, attended },
      { onError: e => toast.error(apiErrorMessage(e, `Não foi possível marcar a presença de ${reg.userData.name}.`)) },
    )
  }

  async function handleMarkAllPresent() {
    try {
      const { updated } = await markAllPresent.mutateAsync(true)
      toast.success(updated === 1 ? '1 inscrição marcada como presente.' : `${updated} inscrições marcadas como presentes.`)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Não foi possível marcar a presença.'))
    } finally {
      setMarkAllOpen(false)
    }
  }

  // Lista de presença para imprimir: confirmadas, em ordem alfabética, uma folha por dia.
  async function downloadListaPresenca() {
    setExportingLista(true)
    try {
      const { downloadListaPresencaPdf } = await import('@/lib/lista-presenca-pdf')
      const regs = await fetchAllCourseRegistrations(courseId)
      const confirmed = regs.filter(r => r.confirmed)
      if (confirmed.length === 0) {
        toast.error('Nenhuma inscrição confirmada para a lista de presença.')
        return
      }
      const detail: Course = courseDetail ?? await queryClient.fetchQuery<Course>(adminCourseQuery(courseId))
      const instructors = detail.instructors?.length
        ? detail.instructors.map(i => i.name)
        : [detail.instructorName].filter(Boolean)
      // Na auditoria antes de gerar; se não registrar, a lista não sai.
      await registrarDocumento('lista-presenca', {
        linhas: confirmed.length,
        alvo: courseTitle,
        ids: confirmed.map(r => r.id),
      })
      await downloadListaPresencaPdf(
        {
          title: courseTitle,
          eventNumber,
          startDate: detail.startDate,
          endDate: detail.endDate,
          startTime: detail.startTime,
          endTime: detail.endTime,
          location: detail.location,
          instructors,
          // BY_DAY (decisão 008): uma folha por dia que tem horário, com o horário e o local do dia.
          ...(isByDay(detail) ? { sessions: detail.schedule } : {}),
        },
        confirmed.map(r => ({ name: r.userData.name, cpf: r.userData.cpf })),
        `lista-presenca-${courseTitle}`,
      )
    } catch (e) {
      toast.error(erroDoDocumento(e, 'Erro ao gerar a lista de presença.'))
    } finally {
      setExportingLista(false)
    }
  }

  // Termo de autorização de uso de imagem e voz (SR-174), um por curso: as mesmas
  // inscrições da lista de presença (confirmadas, em ordem alfabética), com o espaço
  // para cada pessoa assinar.
  async function downloadTermoUsoImagem() {
    setExportingTermo(true)
    try {
      const { downloadTermoUsoImagemPdf } = await import('@/lib/termo-uso-imagem-pdf')
      const regs = await fetchAllCourseRegistrations(courseId)
      const confirmed = regs.filter(r => r.confirmed)
      if (confirmed.length === 0) {
        toast.error('Nenhuma inscrição confirmada para o termo de uso de imagem.')
        return
      }
      const detail: Course = courseDetail ?? await queryClient.fetchQuery<Course>(adminCourseQuery(courseId))
      // Na auditoria antes de gerar; se não registrar, o termo não sai.
      await registrarDocumento('termo-uso-imagem', {
        linhas: confirmed.length,
        alvo: courseTitle,
        ids: confirmed.map(r => r.id),
      })
      await downloadTermoUsoImagemPdf(
        {
          title: courseTitle,
          eventNumber,
          startDate: detail.startDate,
          endDate: detail.endDate,
          location: detail.location,
          // BY_DAY (decisão 008): as datas e os locais saem da programação.
          ...(isByDay(detail) ? { sessions: detail.schedule } : {}),
        },
        confirmed.map(r => ({ name: r.userData.name, cpf: r.userData.cpf })),
        org,
      )
    } catch (e) {
      toast.error(erroDoDocumento(e, 'Erro ao gerar o termo de uso de imagem.'))
    } finally {
      setExportingTermo(false)
    }
  }

  // Crachás (SR-189): as mesmas inscrições da lista de presença (confirmadas, em ordem
  // alfabética), 4 por folha. Só o nome e o apelido vão para o PDF: nada de CPF nem telefone.
  async function downloadCrachas() {
    setExportingCrachas(true)
    try {
      const { downloadCrachasPdf } = await import('@/lib/crachas-pdf')
      const regs = await fetchAllCourseRegistrations(courseId)
      const confirmed = regs.filter(r => r.confirmed)
      if (confirmed.length === 0) {
        toast.error('Nenhuma inscrição confirmada para os crachás.')
        return
      }
      // Na auditoria antes de gerar; se não registrar, os crachás não saem.
      await registrarDocumento('crachas', {
        linhas: confirmed.length,
        alvo: courseTitle,
        ids: confirmed.map(r => r.id),
      })
      await downloadCrachasPdf(
        { title: courseTitle },
        confirmed.map(r => ({ name: r.userData.name, nickname: apelidoDaInscricao(r.userData) })),
      )
    } catch (e) {
      toast.error(erroDoDocumento(e, 'Erro ao gerar os crachás.'))
    } finally {
      setExportingCrachas(false)
    }
  }

  // Etiquetas (SR-194): as mesmas inscrições dos crachás, 22 por folha A4. Só o nome e o
  // apelido vão para o PDF: nada de CPF nem telefone.
  async function downloadEtiquetas() {
    setExportingEtiquetas(true)
    try {
      const { downloadEtiquetasPdf } = await import('@/lib/etiquetas-pdf')
      const regs = await fetchAllCourseRegistrations(courseId)
      const confirmed = regs.filter(r => r.confirmed)
      if (confirmed.length === 0) {
        toast.error('Nenhuma inscrição confirmada para as etiquetas.')
        return
      }
      // Na auditoria antes de gerar; se não registrar, as etiquetas não saem.
      await registrarDocumento('etiquetas', {
        linhas: confirmed.length,
        alvo: courseTitle,
        ids: confirmed.map(r => r.id),
      })
      await downloadEtiquetasPdf(
        { title: courseTitle },
        confirmed.map(r => ({ name: r.userData.name, nickname: apelidoDaInscricao(r.userData) })),
      )
    } catch (e) {
      toast.error(erroDoDocumento(e, 'Erro ao gerar as etiquetas.'))
    } finally {
      setExportingEtiquetas(false)
    }
  }

  // Verso da ficha de inscrição do SENAR (SR-195): uma folha por curso para imprimir no
  // verso de cada ficha, com os dias do curso na coluna DATA. Não tem dado de pessoa, por
  // isso não passa pela auditoria.
  async function downloadVersoFicha() {
    setExportingVerso(true)
    try {
      const { downloadFichaVersoPdf } = await import('@/lib/ficha-verso-pdf')
      const detail: Course = courseDetail ?? await queryClient.fetchQuery<Course>(adminCourseQuery(courseId))
      await downloadFichaVersoPdf({
        title: courseTitle,
        eventNumber,
        startDate: detail.startDate,
        endDate: detail.endDate,
        schedule: detail.schedule,
      })
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao gerar o verso da ficha.'))
    } finally {
      setExportingVerso(false)
    }
  }

  function abrirObservacao(regId: string) {
    setErroDaNota(null)
    setNotaAberta(regId)
  }

  /** Salva a observação (null apaga); sem mudança, só fecha o campo. O erro fica no campo. */
  function salvarObservacao(reg: Registration, notes: string | null) {
    if (notes === (reg.notes ?? null)) { setNotaAberta(null); return }
    setErroDaNota(null)
    salvarNota.mutate(
      { id: reg.id, notes },
      {
        onSuccess: () => {
          setNotaAberta(null)
          toast.success(notes ? 'Observação salva.' : 'Observação apagada.')
        },
        onError: e => setErroDaNota(apiErrorMessage(e, 'Erro ao salvar a observação.')),
      },
    )
  }

  function toggleConfirmed(reg: Registration) {
    confirmReg.mutate(
      { id: reg.id, confirmed: !reg.confirmed },
      {
        onError: e => toast.error(apiErrorMessage(
          e,
          reg.confirmed ? 'Não foi possível desmarcar a confirmação.' : 'Não foi possível confirmar a inscrição.',
        )),
      },
    )
  }

  async function handleCancel() {
    if (!cancelTarget) return
    try {
      await cancelReg.mutateAsync(cancelTarget.id)
      toast.success('Inscrição cancelada.')
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Não foi possível cancelar a inscrição.'))
    } finally {
      setCancelTarget(null)
    }
  }

  async function handleConfirmAll() {
    try {
      const { confirmed } = await confirmAll.mutateAsync()
      toast.success(confirmed === 1 ? '1 inscrição confirmada.' : `${confirmed} inscrições confirmadas.`)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Não foi possível confirmar as inscrições.'))
    } finally {
      setConfirmAllOpen(false)
    }
  }

  // Todos os telefones ou e-mails das inscrições do curso, um por linha.
  async function copyContacts(kind: 'phones' | 'emails') {
    setCopying(kind)
    try {
      const regs = allRegs.data ?? await fetchAllCourseRegistrations(courseId)
      const lines = kind === 'phones'
        ? uniqueContactLines(regs.map(r => r.userData.phone), phoneKey)
        : uniqueContactLines(regs.map(r => r.userData.email))
      if (lines.length === 0) {
        toast.error(kind === 'phones' ? 'Nenhuma inscrição tem telefone.' : 'Nenhuma inscrição tem e-mail.')
        return
      }
      if (!await copyText(lines.join('\n'))) {
        toast.error('Não foi possível copiar. Tente de novo.')
        return
      }
      toast.success(kind === 'phones'
        ? `${plural(lines.length, 'telefone copiado', 'telefones copiados')}.`
        : `${plural(lines.length, 'e-mail copiado', 'e-mails copiados')}.`)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao buscar as inscrições.'))
    } finally {
      setCopying(null)
    }
  }

  // BY_DAY (decisão 008): a ficha ganha a página "Programação do curso".
  const course = {
    eventNumber,
    title: courseTitle,
    ...(courseDetail && isByDay(courseDetail) ? { sessions: courseDetail.schedule } : {}),
  }

  async function exportOne(userDataId: string, registrationId: string) {
    setFichaId(userDataId)
    try {
      const { downloadFichaPdf } = await import('@/lib/ficha-inscricao-pdf')
      const user: UserDataDetail = await apiFetch(`/admin/users/${userDataId}`).then(r => r.json())
      await registrarDocumento('ficha-inscricao', {
        linhas: 1,
        alvo: alvoDoDocumento(courseTitle, user.name),
        ids: [registrationId],
      })
      await downloadFichaPdf([{ course, user }], `ficha-${user.name}`)
    } catch (e) {
      toast.error(erroDaFicha(e, t('admin.courses.fichaError')))
    } finally {
      setFichaId(null)
    }
  }

  function baixarAutorizacao() {
    // Termo oficial SENAR (formulário em branco) servido como asset estático
    const a = document.createElement('a')
    a.href = '/termo-autorizacao-menor.pdf'
    a.download = 'termo-autorizacao-menor.pdf'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  async function anexarFicha(regId: string, file: File | undefined) {
    if (!file) return
    if (file.type !== 'application/pdf') {
      toast.error('Envie um arquivo PDF.')
      return
    }
    setFichaBusyId(regId)
    try {
      await uploadFicha.mutateAsync({ id: regId, file })
      toast.success('Ficha anexada.')
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao anexar a ficha.'))
    } finally {
      setFichaBusyId(null)
    }
  }

  async function verFicha(regId: string) {
    setFichaBusyId(regId)
    try {
      await openRegistrationFicha(regId)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao abrir a ficha.'))
    } finally {
      setFichaBusyId(null)
    }
  }

  async function removerFicha(regId: string) {
    setFichaBusyId(regId)
    try {
      await deleteFicha.mutateAsync(regId)
      toast.success('Ficha removida.')
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao remover a ficha.'))
    } finally {
      setFichaBusyId(null)
    }
  }

  async function exportAll() {
    setExportingAll(true)
    try {
      const { downloadFichaPdf } = await import('@/lib/ficha-inscricao-pdf')
      const regs = await fetchAllCourseRegistrations(courseId)
      if (regs.length === 0) {
        toast.error(t('admin.courses.noRegistrations'))
        return
      }
      const users: UserDataDetail[] = await mapWithConcurrency(regs, 5, r =>
        apiFetch(`/admin/users/${r.userDataId}`).then(res => res.json()),
      )
      // Uma linha só na auditoria, com todas as inscrições do curso.
      await registrarDocumento('ficha-inscricao', {
        linhas: users.length,
        alvo: courseTitle,
        ids: regs.map(r => r.id),
        escopo: 'todos',
      })
      await downloadFichaPdf(
        users.map(user => ({ course, user })),
        `fichas-${courseTitle}`,
      )
    } catch (e) {
      toast.error(erroDaFicha(e, t('admin.courses.fichaError')))
    } finally {
      setExportingAll(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground tabular-nums">
            {totalTodas !== undefined
              ? `${totalTodas} ${t('admin.courses.registrations').toLowerCase()}`
              // Com filtro, o total vem da lista completa: se ela falhou, fica sem número.
              : filtro !== 'todas' && allRegs.isError ? null : t('common.loading')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {inProgress && (
              <Badge variant="outline">
                <PlayCircle aria-hidden /> {t('admin.courses.form.statusInProgress')}
              </Badge>
            )}
            {completed && (
              <Badge variant="neutral">
                <CircleCheckBig aria-hidden /> Concluído
              </Badge>
            )}
            {canManage && pendingCount > 0 && (
              <Button size="sm" variant="outline" onClick={() => setConfirmAllOpen(true)}>
                <CheckCheck /> Confirmar todas <span className="tabular-nums">({pendingCount})</span>
              </Button>
            )}
            {canManage && temInscricoes && !inProgress && !completed && (
              <Button size="sm" variant="outline" disabled={startCourse.isPending} onClick={() => setStartOpen(true)}>
                {startCourse.isPending ? <Loader2 className="animate-spin" /> : <PlayCircle />}
                {t('admin.courses.startCourse')}
              </Button>
            )}
            {canManage && can('READ_USER') && (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <UserPlus /> Inscrever pessoa
              </Button>
            )}
          </div>
        </div>

        {started && temInscricoes && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2">
            <p className="text-sm text-foreground tabular-nums">
              <span className="font-medium">Presença:</span>{' '}
              {counts ? attendanceSummary(counts) : t('common.loading')}
            </p>
            {canManage && unmarkedConfirmed > 0 && (
              <Button size="sm" variant="outline" onClick={() => setMarkAllOpen(true)}>
                <UserRoundCheck /> Todos presentes <span className="tabular-nums">({unmarkedConfirmed})</span>
              </Button>
            )}
          </div>
        )}

        {/* A faixa inteira com 44 px de toque no celular; com os botões em várias linhas a 8 px
            uma da outra, áreas de toque maiores que o desenho se sobreporiam. */}
        {temInscricoes && (
          <div className="flex flex-wrap items-center gap-2 max-md:[&_button]:h-11">
            <Button size="sm" variant="outline" disabled={copying === 'phones'} onClick={() => copyContacts('phones')}>
              {copying === 'phones' ? <Loader2 className="animate-spin" /> : <Phone />}
              Copiar telefones
            </Button>
            <Button size="sm" variant="outline" disabled={copying === 'emails'} onClick={() => copyContacts('emails')}>
              {copying === 'emails' ? <Loader2 className="animate-spin" /> : <Mail />}
              Copiar e-mails
            </Button>
            <PermissionButton
              allowed={!fichaSemPermissao}
              noPermissionMessage={FICHA_PEDE_LER_USUARIOS}
              size="sm"
              variant="outline"
              disabled={exportingAll}
              onClick={exportAll}
            >
              {exportingAll ? <Loader2 className="animate-spin" /> : <FileDown />}
              {t('admin.courses.exportAllFichas')}
            </PermissionButton>
            <Button size="sm" variant="outline" disabled={exportingVerso} onClick={downloadVersoFicha} title="Verso da ficha de inscrição, com os dias do curso, para imprimir atrás de cada ficha">
              {exportingVerso ? <Loader2 className="animate-spin" /> : <FileText />}
              Verso da ficha
            </Button>
            {/* Planilha (CSV, Excel ou PDF) das inscrições, gerada no servidor; com o
                catálogo, também "Montar relatório…" (decisão 006). */}
            <ExportMenu
              dataset="registrations"
              label="Planilha"
              size="sm"
              filters={{ courseIds: [courseId] }}
              total={totalTodas}
              confirmedTotal={allRegs.data ? allRegs.data.length - pendingCount : undefined}
              filterTexts={{ courseIds: `Curso: ${courseTitle}` }}
            />
            <Button size="sm" variant="outline" disabled={exportingLista} onClick={downloadListaPresenca} title="Lista de presença para imprimir (inscrições confirmadas)">
              {exportingLista ? <Loader2 className="animate-spin" /> : <ClipboardList />}
              Lista de presença
            </Button>
            <Button size="sm" variant="outline" disabled={exportingTermo} onClick={downloadTermoUsoImagem} title="Termo de autorização de uso de imagem e voz para imprimir e assinar (inscrições confirmadas)">
              {exportingTermo ? <Loader2 className="animate-spin" /> : <Camera />}
              Termo de uso de imagem
            </Button>
            <Button size="sm" variant="outline" disabled={exportingCrachas} onClick={downloadCrachas} title="Crachás para imprimir e recortar, 4 por folha (inscrições confirmadas)">
              {exportingCrachas ? <Loader2 className="animate-spin" /> : <IdCard />}
              Crachás
            </Button>
            <Button size="sm" variant="outline" disabled={exportingEtiquetas} onClick={downloadEtiquetas} title="Etiquetas adesivas com o apelido e o curso, 22 por folha A4 (inscrições confirmadas)">
              {exportingEtiquetas ? <Loader2 className="animate-spin" /> : <Tags />}
              Etiquetas
            </Button>
          </div>
        )}
      </div>

      {/* O filtro fica junto da lista que ele filtra, embaixo das ações que valem para
          todas. Sem nenhuma inscrição, some (a não ser que esteja ligado). */}
      {(temInscricoes || filtro !== 'todas') && (
        <div className="@container">
          <SegmentedControl<FiltroInscricoes>
            label={t('admin.courses.registrationFilter.label')}
            value={filtro}
            onChange={trocarFiltro}
            options={opcoesDoFiltro}
            className={FILTRO_ESTREITO}
          />
        </div>
      )}

      {isLoading && (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex-1"><Skeleton className="mb-1 h-4 w-36" /><Skeleton className="h-3 w-48" /></div>
            </div>
          ))}
        </div>
      )}

      {regsError && !resp && (
        <LoadErrorRetry
          className="rounded-xl border border-border bg-card"
          message="Não foi possível carregar as inscrições deste curso."
          onRetry={() => void refetchRegs()}
          retrying={regsFetching}
        />
      )}

      {!isLoading && !regsError && registrations.length === 0 && (
        <EmptyState framed icon={UserCheck} title={vazioDoFiltro[filtro]} className="py-10" />
      )}

      {/* "Anexar ficha preenchida (PDF)": o seletor de arquivo da linha escolhida no menu. */}
      <input
        ref={fichaInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={e => {
          const input = e.currentTarget
          const f = input.files?.[0]
          input.value = ''
          const regId = fichaTargetRef.current
          fichaTargetRef.current = null
          if (regId) void anexarFicha(regId, f)
        }}
      />

      {registrations.map(reg => {
        const age = calcAge(reg.userData.birthDate)
        const minor = age !== null && age < 18
        const whatsapp = whatsappUrl(reg.userData.phone)
        const tel = telHref(reg.userData.phone)
        return (
          // Dados da pessoa em cima e botões embaixo, em qualquer largura: a janela do
          // curso é estreita e, com presença + ações na mesma linha, o nome sumia.
          <div key={reg.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <InitialsAvatar name={reg.userData.name} avatar={reg.userData.avatar} size="sm" className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-medium wrap-break-word text-foreground">{reg.userData.name}</p>
                  {/* Situação da inscrição: confirmada (verde) ou a confirmar (âmbar). */}
                  {reg.confirmed
                    ? <Badge variant="success">{t('admin.courses.confirmed')}</Badge>
                    : <Badge variant="warning">A confirmar</Badge>}
                  {/* A idade aparece para TODO mundo: quem organiza o curso precisa
                      saber a faixa da turma, não só quem é menor. Vermelho só para
                      o menor, que exige assinatura do responsável. */}
                  {age === null ? (
                    <Badge variant="neutral" title="Sem data de nascimento no cadastro">Idade não informada</Badge>
                  ) : minor ? (
                    <Badge variant="danger" title="Menor de idade — precisa da assinatura do responsável na ficha">
                      Menor · {age} anos
                    </Badge>
                  ) : (
                    <Badge variant="neutral" title="Maior de idade">{age} anos</Badge>
                  )}
                  <MemberBadge person={reg.userData} />
                  {reg.userData.companyMemberships.length > 0 && (
                    <Badge
                      variant="outline"
                      title={`Vinculado a empresa parceira: ${reg.userData.companyMemberships.map(m => m.company.tradeName || m.company.name).join(', ')}`}
                    >
                      Parceira
                    </Badge>
                  )}
                  {reg.userData.boardPosition && <Badge variant="outline">{reg.userData.boardPosition}</Badge>}
                  {reg.userData.publicContact?.title && <Badge variant="outline">{reg.userData.publicContact.title}</Badge>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {reg.userData.email && <span className="break-all">{reg.userData.email}</span>}
                  {reg.userData.phone && <span className="tabular-nums">{maskPhone(reg.userData.phone)}</span>}
                  {reg.userData.cpf && <span className="tabular-nums">{maskCPF(reg.userData.cpf)}</span>}
                </div>
                {/* Data e hora da inscrição (Brasília) em qualquer largura: a lista vem na
                    ordem de chegada e o horário desempata quem se inscreveu no mesmo dia. */}
                <p className="mt-0.5 text-xs text-faint-foreground">
                  Inscrito em{' '}
                  <time dateTime={reg.createdAt} className="num">{formatDateTimeBrasilia(reg.createdAt)}</time>
                </p>
                {/* A observação da equipe (SR-198): só no painel, como foi digitada. */}
                {reg.notes && notaAberta !== reg.id && (
                  <p className="mt-1.5 flex gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-foreground">
                    <StickyNote className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 whitespace-pre-line wrap-break-word">
                      <span className="sr-only">Observação: </span>{reg.notes}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {notaAberta === reg.id && (
              <RegistrationNoteEditor
                nome={reg.userData.name}
                inicial={reg.notes}
                salvando={salvarNota.isPending}
                erro={erroDaNota}
                onSalvar={notes => salvarObservacao(reg, notes)}
                onCancelar={() => setNotaAberta(null)}
              />
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
              {/* Presença só nas confirmadas; clicar de novo no botão marcado desmarca. */}
              {started && reg.confirmed && (
                <div role="group" aria-label={`Presença de ${reg.userData.name}`} className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-pressed={reg.attended === true}
                    title={reg.attended === true ? 'Marcado como presente. Clique para desmarcar.' : 'Marcar como presente'}
                    disabled={!canManage}
                    className={cn('h-9 lg:h-8', reg.attended === true && 'border-success/30 bg-success-soft text-success hover:bg-success-soft hover:text-success')}
                    onClick={() => markAttendance(reg, true)}
                  >
                    <UserRoundCheck /> Presente
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-pressed={reg.attended === false}
                    title={reg.attended === false ? 'Marcado como falta. Clique para desmarcar.' : 'Marcar falta'}
                    disabled={!canManage}
                    className={cn('h-9 lg:h-8', reg.attended === false && 'border-destructive/30 bg-destructive-soft text-destructive hover:bg-destructive-soft hover:text-destructive')}
                    onClick={() => markAttendance(reg, false)}
                  >
                    <UserRoundX /> Faltou
                  </Button>
                </div>
              )}
              {/* A confirmação pendente é a ação da linha: fica à vista, com o nome escrito. */}
              {!reg.confirmed && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 lg:h-8"
                  aria-label="Confirmar inscrição"
                  disabled={confirmReg.isPending}
                  onClick={() => toggleConfirmed(reg)}
                >
                  <Circle /> {t('admin.courses.confirm')}
                </Button>
              )}
              <RowActions
                className="ml-auto"
                label={`Ações da inscrição de ${reg.userData.name}`}
                // A observação fica à vista (a terceira): o campo abre na linha e, saindo de
                // um item do menu "Mais", o foco voltaria ao botão do menu e sairia do campo.
                visible={canManage ? 3 : 2}
                actions={[
                  { label: 'Conversar no WhatsApp', icon: WhatsAppIcon, hidden: !whatsapp, onClick: () => { if (whatsapp) window.open(whatsapp, '_blank', 'noopener,noreferrer') } },
                  { label: 'Ligar', icon: Phone, hidden: !tel, onClick: () => { if (tel) window.location.href = tel } },
                  {
                    label: reg.notes ? 'Editar observação' : 'Adicionar observação', key: 'observacao', icon: StickyNote,
                    hidden: !canManage, onClick: () => abrirObservacao(reg.id),
                  },
                  {
                    label: 'Baixar ficha de inscrição', icon: FileDown, busy: fichaId === reg.userDataId,
                    disabled: !!fichaSemPermissao, reason: fichaSemPermissao ?? undefined,
                    onClick: () => void exportOne(reg.userDataId, reg.id),
                  },
                  { label: 'Baixar termo de autorização do responsável (menor de idade)', icon: FileSignature, hidden: !minor, onClick: baixarAutorizacao },
                  reg.ficha
                    ? { label: `Ver ficha anexada (${reg.ficha.filename})`, key: 'ver-ficha', icon: Eye, busy: fichaBusyId === reg.id, onClick: () => void verFicha(reg.id) }
                    : {
                      label: 'Anexar ficha preenchida (PDF)', icon: Paperclip, busy: fichaBusyId === reg.id,
                      onClick: () => { fichaTargetRef.current = reg.id; fichaInputRef.current?.click() },
                    },
                  { label: 'Desmarcar confirmação', icon: CircleOff, hidden: !reg.confirmed, disabled: confirmReg.isPending, onClick: () => toggleConfirmed(reg) },
                  { label: 'Remover ficha anexada', icon: X, hidden: !reg.ficha, destructive: true, disabled: fichaBusyId === reg.id, onClick: () => void removerFicha(reg.id) },
                  { label: 'Cancelar inscrição', icon: UserX, destructive: true, onClick: () => setCancelTarget(reg) },
                ]}
              />
            </div>
          </div>
        )
      })}

      {totalPages > 1 && (
        <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} />
      )}

      <AddRegistrationDialog
        courseId={courseId}
        open={addOpen}
        onClose={() => setAddOpen(false)}
        registeredIds={registeredIds}
      />

      <DeleteConfirmDialog
        open={!!cancelTarget}
        onOpenChange={open => { if (!open && !cancelReg.isPending) setCancelTarget(null) }}
        title="Cancelar inscrição"
        description={<>Cancelar a inscrição de <strong>{cancelTarget?.userData.name}</strong> neste curso?</>}
        onConfirm={handleCancel}
        pending={cancelReg.isPending}
        confirmLabel={t('admin.courses.cancelRegistrationConfirm')}
        pendingLabel="Cancelando..."
        cancelLabel="Voltar"
      />

      <AlertDialog open={confirmAllOpen} onOpenChange={open => { if (!confirmAll.isPending) setConfirmAllOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar todas as inscrições</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingCount === 1
                ? '1 inscrição ainda não confirmada será confirmada.'
                : `${pendingCount} inscrições ainda não confirmadas serão confirmadas.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirmAll.isPending}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirmAll.isPending}
              onClick={e => { e.preventDefault(); handleConfirmAll() }}
            >
              {confirmAll.isPending ? 'Confirmando...' : `Confirmar ${pendingCount}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={startOpen} onOpenChange={open => { if (!startCourse.isPending) setStartOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar início do curso</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-2">
                <p>O curso passa para "Em andamento": sai da lista do site e não aceita novas inscrições.</p>
                {allRegs.data && (
                  <p className={pendingCount > 0 ? 'font-medium text-warning' : undefined}>
                    {pendingCount === 0
                      ? 'Todas as inscrições estão confirmadas.'
                      : pendingCount === 1
                        ? '1 inscrição ainda não foi confirmada. Dá para iniciar assim mesmo.'
                        : `${pendingCount} inscrições ainda não foram confirmadas. Dá para iniciar assim mesmo.`}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={startCourse.isPending}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={startCourse.isPending}
              onClick={e => { e.preventDefault(); handleStart() }}
            >
              {startCourse.isPending ? 'Iniciando...' : 'Iniciar curso'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={markAllOpen} onOpenChange={open => { if (!markAllPresent.isPending) setMarkAllOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marcar todos como presentes</AlertDialogTitle>
            <AlertDialogDescription>
              {unmarkedConfirmed === 1
                ? '1 inscrição confirmada ainda sem presença marcada será marcada como presente.'
                : `${unmarkedConfirmed} inscrições confirmadas ainda sem presença marcada serão marcadas como presentes.`}
              {' '}Quem já está marcado como presente ou falta não muda.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={markAllPresent.isPending}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={markAllPresent.isPending}
              onClick={e => { e.preventDefault(); handleMarkAllPresent() }}
            >
              {markAllPresent.isPending
                ? 'Marcando...'
                : unmarkedConfirmed === 1 ? 'Marcar 1 como presente' : `Marcar ${unmarkedConfirmed} como presentes`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
