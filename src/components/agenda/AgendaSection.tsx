import { useId, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  CalendarCheck, CalendarRange, ChevronLeft, ChevronRight, Download, List, Loader2, Plus, Printer, Search, X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { DatePicker } from '@/components/ui/date-picker'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AgendaItemCard } from '@/components/agenda/AgendaItem'
import { BookingDialog } from '@/components/agenda/BookingDialog'
import { RoomOccupancy } from '@/components/agenda/RoomOccupancy'
import { WeekAgenda } from '@/components/agenda/WeekAgenda'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { usePermissions } from '@/hooks/usePermissions'
import { useIsMobile } from '@/hooks/use-mobile'
import { useRooms } from '@/hooks/useRooms'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { EmptyState } from '@/components/EmptyState'
import { SegmentedControl } from '@/components/SegmentedControl'
import { useRoomBookings, useRoomSchedule, type RoomBooking } from '@/hooks/useRoomBookings'
import { ApiError } from '@/lib/api'
import { apiErrorMessage } from '@/lib/api-error-message'
import { downloadExport } from '@/lib/export'
import { alvoDoDocumento, periodoDoDocumento, registrarDocumento } from '@/lib/registrar-documento'
import { buscasDoQuadro, periodoDoQuadro, quadroDaSemana, semanaDoQuadro } from '@/lib/agenda-quadro'
import {
  ItensDoMontador, MontadorAberto, type AberturaDoMontador, type FonteDoMontador,
} from '@/components/export/MontadorDeFontes'
import { textosDaAgenda } from '@/components/export/filter-texts'
import {
  KIND_LABEL, addDays, agendaCountLabel, agendaCounts, agendaEntries, formatDateBr, isValidYmd, itemsByDay, itemsOfDay,
  plusOneHour, rangeLabel, visibleRange, weekDays, weekdayLong,
  type AgendaEntry, type AgendaTypeFilter, type AgendaView, type BookingType,
} from '@/lib/agenda'
import { cn } from '@/lib/utils'

// Agenda das salas do Painel Geral: cursos, eventos e reuniões do dia ou da
// semana. É por aqui que se marca, edita, exclui, exporta e imprime. Tudo o que
// aparece vem das MESMAS duas buscas do período visível (uma por período, nunca
// uma por dia), então a lista, a semana e a faixa de ocupação nunca discordam.
// O Exportar também tem "Montar relatório…" (decisão 006, SR-103), com o
// período, a sala, o tipo e a busca da tela. O Imprimir é um menu (SR-207):
// "Lista detalhada" (o que está na tela) e "Quadro da semana" (todas as salas,
// de segunda a domingo, sem dados pessoais, para a equipe).

type DialogState = {
  open: boolean
  /** Reserva a editar; null = nova reserva. */
  booking: RoomBooking | null
  defaults: { date?: string; roomId?: string; startHour?: string; endHour?: string }
}

const CLOSED: DialogState = { open: false, booking: null, defaults: {} }

/** A semana do quadro não carregou (rede): em português, não o "Failed to fetch" do navegador. */
const SEMANA_NAO_CARREGOU = 'Não deu para carregar a semana. Confira a internet e tente de novo.'

function bookingTypeOf(tipo: AgendaTypeFilter): BookingType | undefined {
  return tipo === 'EVENT' || tipo === 'MEETING' ? tipo : undefined
}

export function AgendaSection({
  dia, sala, tipo: tipoProp = 'ALL', onOpenCourse, onChangeDia,
  abrirNovaReserva = false, onNovaReservaAberta,
}: {
  /** Dia em foco ("YYYY-MM-DD"), o mesmo do calendário do painel. */
  dia: string
  /** Sala do filtro (id); vazio = todas. */
  sala?: string
  /** Tipo do filtro; "ALL" (ou "all", como vem da URL do painel) = todos. */
  tipo?: AgendaTypeFilter | 'all'
  /** Curso continua abrindo a tela de cursos. */
  onOpenCourse: (courseId: string) => void
  /** Trocar o dia em foco (a URL do painel manda no dia). */
  onChangeDia: (dia: string) => void
  /** Atalho "Nova reserva" do topo do painel (`?nova=reserva` na URL). */
  abrirNovaReserva?: boolean
  /** Avisa que o formulário abriu, para o painel tirar o atalho da URL. */
  onNovaReservaAberta?: () => void
}) {
  const tipo: AgendaTypeFilter = tipoProp === 'all' ? 'ALL' : tipoProp
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const idDaLista = useId()
  const idDoQuadro = useId()
  const canRead = can('READ_COURSE')
  const canCreate = can('CREATE_COURSE')
  const canUpdate = can('UPDATE_COURSE')
  const canDelete = can('DELETE_COURSE')
  const isMobile = useIsMobile()

  const [view, setView] = useState<AgendaView>('day')
  const [searchInput, setSearchInput] = useState('')
  const [dialog, setDialog] = useState<DialogState>(CLOSED)
  const [showOccupancy, setShowOccupancy] = useState(!isMobile)
  const [periodOpen, setPeriodOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  // Cada abertura do montador começa do zero (padrão ou último usado).
  const [montador, setMontador] = useState<AberturaDoMontador>({ aberto: false, vez: 0, alvo: 0 })

  const search = useDebouncedValue(searchInput, 350).trim()
  const { from, to } = visibleRange(dia, view)
  const showCourses = (tipo === 'ALL' || tipo === 'COURSE') && !search
  const showBookings = tipo !== 'COURSE'
  const bookingType = bookingTypeOf(tipo)

  const { data: salas, isLoading: salasCarregando, isError: salasErro, isFetching: salasBuscando, refetch: buscarSalas } = useRooms()

  // Uma busca por período: cursos (agenda das salas) e reservas (com o
  // responsável, que a agenda não traz). Nada é buscado dia a dia.
  // `includeExternal`: o curso num local externo também aparece na lista (sem a
  // faixa de ocupação, que é por sala); com uma sala escolhida, não vem.
  const schedule = useRoomSchedule({ from, to, roomId: sala, includeExternal: true }, { enabled: canRead })
  const bookings = useRoomBookings(
    { from, to, roomId: sala, type: bookingType, search: search || undefined },
    { enabled: canRead && showBookings },
  )

  const items = useMemo(
    () => agendaEntries(showCourses ? schedule.data ?? [] : [], showBookings ? bookings.data ?? [] : []),
    [schedule.data, bookings.data, showCourses, showBookings],
  )

  const days = useMemo(() => (view === 'day' ? [dia] : weekDays(dia)), [view, dia])
  const perDay = useMemo(() => itemsByDay(items, days), [items, days])
  const dayItems = useMemo(() => itemsOfDay(items, dia), [items, dia])

  // Contagem do que está na tela (item de vários dias conta uma vez só).
  const visiveis = useMemo(() => {
    const seen = new Map<string, AgendaEntry>()
    for (const day of perDay) for (const item of day.items) seen.set(item.key, item)
    return [...seen.values()]
  }, [perDay])
  // Cursos distintos: um curso de três horários conta uma vez.
  const contas = agendaCounts(visiveis)
  const contagem = agendaCountLabel(contas.courses, contas.bookings)

  const carregando = (canRead && showBookings && bookings.isLoading) || (canRead && showCourses && schedule.isLoading)
  const erro = (showBookings && bookings.isError) || (showCourses && schedule.isError)

  function openItem(item: AgendaEntry) {
    if (item.kind === 'COURSE') {
      onOpenCourse(item.id)
      return
    }
    const cheia = bookings.data?.find(b => b.id === item.id) ?? null
    if (!cheia) {
      toast.error('Não foi possível abrir esta reserva. Atualize a página e tente de novo.')
      return
    }
    setDialog({ open: true, booking: cheia, defaults: {} })
  }

  function newBooking(defaults: DialogState['defaults']) {
    setDialog({ open: true, booking: null, defaults: { date: dia, roomId: sala, ...defaults } })
  }

  // Atalho "Nova reserva" do topo do painel: abre o formulário aqui embaixo e
  // devolve o aviso, para o painel tirar `?nova=reserva` da URL (senão o
  // formulário reabriria ao voltar para esta página).
  const [atalhoAtendido, setAtalhoAtendido] = useState(false)
  if (abrirNovaReserva && !atalhoAtendido) {
    setAtalhoAtendido(true)
    if (canCreate) setDialog({ open: true, booking: null, defaults: { date: dia, roomId: sala } })
    onNovaReservaAberta?.()
  }
  if (!abrirNovaReserva && atalhoAtendido) setAtalhoAtendido(false)

  async function runExport(params: { from: string; to: string }) {
    setExporting(true)
    try {
      const count = await downloadExport('room-bookings', {
        from: params.from,
        to: params.to,
        roomId: sala,
        type: bookingType,
        search: search || undefined,
      })
      toast.success(count === 1 ? 'Planilha com 1 reserva baixada.'
        : count >= 0 ? `Planilha com ${count.toLocaleString('pt-BR')} reservas baixada.` : 'Planilha baixada.')
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao exportar.'))
    }
    setExporting(false)
  }

  const [printing, setPrinting] = useState(false)
  async function imprimirAgenda() {
    setPrinting(true)
    try {
      const { printAgendaPdf } = await import('@/lib/agenda-pdf')
      const filtros = {
        room: salas?.find(r => r.id === sala)?.name ?? null,
        kind: tipo === 'ALL' ? null : KIND_LABEL[tipo],
        search: search || null,
      }
      // Na auditoria antes de gerar ("Agenda: 05/10/2026 a 11/10/2026 · Sala: …");
      // se não registrar, o PDF não sai (a mensagem vem pelo apiErrorMessage).
      await registrarDocumento('agenda', {
        linhas: visiveis.length,
        alvo: alvoDoDocumento(
          periodoDoDocumento(from, to),
          filtros.room && `Sala: ${filtros.room}`,
          filtros.kind && `Tipo: ${filtros.kind}`,
          filtros.search && `Busca: ${filtros.search}`,
        ),
        escopo: 'com filtros',
      })
      await printAgendaPdf(perDay, from, to, filtros)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Não foi possível gerar o PDF da agenda.'))
    }
    setPrinting(false)
  }

  // Quadro da semana (SR-207): sempre de segunda a domingo da semana do dia em
  // foco, na vista Dia ou Semana, e sem os filtros da tela (todas as salas, com
  // cursos e reservas). Na vista Dia a tela só tem o dia: a semana é buscada com
  // as mesmas chaves dos hooks (na vista Semana sem filtros, vem do cache).
  const semanaDoMenu = semanaDoQuadro(dia)
  async function imprimirQuadro() {
    setPrinting(true)
    try {
      const buscas = buscasDoQuadro(semanaDoMenu)
      const pdf = import('@/lib/agenda-quadro-pdf')
      pdf.catch(() => {}) // a falha aparece no `await pdf`, lá embaixo
      const [horarios, reservas, listaDeSalas] = await Promise.all([
        queryClient.fetchQuery(buscas.horarios),
        queryClient.fetchQuery(buscas.reservas),
        salas ?? queryClient.fetchQuery(buscas.salas),
      ]).catch((err: unknown) => {
        throw err instanceof ApiError ? err : new Error(SEMANA_NAO_CARREGOU)
      })
      const { printQuadroDaSemana } = await pdf
      const quadro = quadroDaSemana(agendaEntries(horarios, reservas), listaDeSalas, dia)
      // Na auditoria antes de gerar ("Quadro da semana · 21/12/2026 a 27/12/2026");
      // se não registrar, o PDF não sai (a mensagem vem pelo apiErrorMessage).
      await registrarDocumento('agenda', {
        linhas: quadro.horarios,
        alvo: alvoDoDocumento('Quadro da semana', periodoDoDocumento(quadro.from, quadro.to)),
        escopo: 'todos',
      })
      await printQuadroDaSemana(quadro)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Não foi possível gerar o quadro da semana.'))
    }
    setPrinting(false)
  }

  const salasDaFaixa = sala ? (salas ?? []).filter(r => r.id === sala) : (salas ?? [])

  // O montador das reservas: o mesmo pedido da planilha "Este dia/Esta semana"
  // (os cursos não entram). O total é o da lista de reservas da tela, que é
  // buscada com os mesmos filtros.
  const montadorDasReservas: FonteDoMontador[] = [{
    rotulo: 'Montar relatório…',
    dataset: 'room-bookings',
    filters: { from, to, roomId: sala || undefined, type: bookingType, search: search || undefined },
    total: bookings.isError ? undefined : bookings.data?.length,
    filtered: true,
    filterTexts: textosDaAgenda({
      roomId: sala,
      sala: salas?.find(r => r.id === sala)?.name ?? bookings.data?.find(b => b.roomId === sala)?.roomName,
      type: bookingType,
    }),
  }]

  return (
    <Card>
      <CardHeader className="gap-3 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex min-w-0 items-center gap-2 text-base">
            <CalendarCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="capitalize">
              {view === 'day' ? `${weekdayLong(dia)}, ${formatDateBr(dia)}` : `Semana de ${rangeLabel(from, to)}`}
            </span>
          </CardTitle>
          <div className="flex items-center gap-2">
            {contagem && <Badge variant="neutral">{contagem}</Badge>}
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-9"
                aria-label={view === 'day' ? 'Dia anterior' : 'Semana anterior'}
                onClick={() => onChangeDia(addDays(dia, view === 'day' ? -1 : -7))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-9"
                aria-label={view === 'day' ? 'Próximo dia' : 'Próxima semana'}
                onClick={() => onChangeDia(addDays(dia, view === 'day' ? 1 : 7))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
            <SegmentedControl<AgendaView>
              label="Como ver a agenda"
              value={view}
              onChange={setView}
              options={[{ value: 'day', label: 'Dia' }, { value: 'week', label: 'Semana' }]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showBookings && (
            // No celular a busca fica numa linha só dela: espremida entre os
            // botões, não dava para ler o que foi digitado.
            <div className="relative w-full min-w-0 sm:w-auto sm:max-w-xs sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                id="agenda-busca"
                className="pl-9 pr-9"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Buscar por título ou responsável"
                aria-label="Buscar reserva por título ou responsável"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Limpar busca"
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          )}

          {canRead && showBookings && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={exporting}>
                  {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
                  Exportar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Planilha CSV das reservas (eventos e reuniões). Cursos não entram nesta planilha.
                </DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => runExport({ from, to })}>
                  {view === 'day' ? `Este dia (${formatDateBr(dia)})` : `Esta semana (${rangeLabel(from, to)})`}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setPeriodOpen(true)}>Escolher período…</DropdownMenuItem>
                <ItensDoMontador
                  fontes={montadorDasReservas}
                  onAbrir={alvo => setMontador(m => ({ aberto: true, vez: m.vez + 1, alvo }))}
                />
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              {/* 44 px de toque no celular sem mudar o desenho (SR-202): a caixa de dentro tem 34 px. */}
              <Button
                variant="outline"
                disabled={printing}
                className="relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-[5px]"
              >
                {printing ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
                Imprimir
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem
                onSelect={() => void imprimirAgenda()}
                aria-label="Lista detalhada"
                aria-describedby={idDaLista}
                className="items-start max-md:min-h-11"
              >
                <List className="mt-0.5 text-muted-foreground" />
                <span className="flex flex-col">
                  <span>Lista detalhada</span>
                  <span id={idDaLista} className="text-xs text-muted-foreground">
                    O que está na tela, com os filtros, o tipo e o responsável.
                  </span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => void imprimirQuadro()}
                aria-label="Quadro da semana"
                aria-describedby={idDoQuadro}
                className="items-start max-md:min-h-11"
              >
                <CalendarRange className="mt-0.5 text-muted-foreground" />
                <span className="flex flex-col">
                  <span>Quadro da semana</span>
                  <span id={idDoQuadro} className="text-xs text-muted-foreground">
                    Todas as salas, de {periodoDoQuadro(semanaDoMenu.from, semanaDoMenu.to)}, para a equipe.
                    Sem responsável nem dados pessoais.
                  </span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {canCreate && (
            <Button onClick={() => newBooking({})}>
              <Plus className="size-4" /> Nova reserva
            </Button>
          )}
        </div>

        {search && (
          <p className="text-xs text-muted-foreground">
            A busca procura em eventos e reuniões (título e responsável). Cursos não entram na busca.
          </p>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {erro && (
          <LoadErrorRetry
            variant="inline"
            className="rounded-lg border bg-card px-4 py-3"
            message="Não foi possível carregar a agenda das salas."
            onRetry={() => { void schedule.refetch(); void bookings.refetch() }}
            retrying={schedule.isFetching || bookings.isFetching}
          />
        )}

        {carregando && !erro ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
          </div>
        ) : view === 'week' ? (
          <WeekAgenda
            days={days}
            items={items}
            selected={dia}
            onSelectDay={ymd => { onChangeDia(ymd); setView('day') }}
            onOpenItem={openItem}
          />
        ) : dayItems.length === 0 ? (
          search ? (
            <EmptyState
              icon={CalendarCheck}
              className="py-10"
              title={`Nada encontrado para “${search}”`}
              description="A busca vale só para eventos e reuniões."
              action={<Button variant="outline" size="sm" onClick={() => setSearchInput('')}>Limpar busca</Button>}
            />
          ) : (
            <EmptyState
              icon={CalendarCheck}
              className="py-10"
              title="Nada marcado neste dia"
              description="Selecione outro dia no calendário"
            />
          )
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {dayItems.map(item => (
              <li key={item.key}>
                <AgendaItemCard item={item} onOpen={() => openItem(item)} />
              </li>
            ))}
          </ul>
        )}

        {/* Ocupação das salas no dia (fechada no celular). O horário aparece
            escrito em cada linha, então o título não precisa mais dizer a faixa
            — no celular a lista mostra até o que cai fora das 07:00–22:00. */}
        {view === 'day' && !erro && (
          <div className="border-t pt-3">
            <Button
              variant="ghost"
              className="h-10 w-full justify-between px-2 text-sm font-medium aria-expanded:bg-transparent hover:aria-expanded:bg-accent"
              aria-expanded={showOccupancy}
              onClick={() => setShowOccupancy(v => !v)}
            >
              Ocupação das salas neste dia
              <ChevronRight className={cn('size-4 transition-transform', showOccupancy && 'rotate-90')} aria-hidden />
            </Button>
            {showOccupancy && salasErro && !salas && (
              // Sem a lista, a ocupação dizia "Nenhuma sala cadastrada".
              <LoadErrorRetry variant="inline" className="pt-3" message="Não foi possível carregar as salas." onRetry={() => void buscarSalas()} retrying={salasBuscando} />
            )}
            {showOccupancy && salasCarregando && <p className="pt-3 text-sm text-muted-foreground">Carregando salas…</p>}
            {showOccupancy && salas && (
              <div className="pt-3">
                <RoomOccupancy
                  date={dia}
                  items={dayItems}
                  rooms={salasDaFaixa}
                  canCreate={canCreate}
                  onOpenItem={openItem}
                  onNewBooking={(roomId, startHour) =>
                    newBooking({ roomId, startHour, endHour: plusOneHour(startHour) })}
                />
              </div>
            )}
          </div>
        )}
      </CardContent>

      <BookingDialog
        open={dialog.open}
        booking={dialog.booking}
        defaults={dialog.defaults}
        canUpdate={canUpdate}
        canDelete={canDelete}
        onClose={() => setDialog(prev => ({ ...prev, open: false }))}
      />

      {/* Fora do menu (o conteúdo do menu some ao fechar); sem READ_COURSE, nem pede o catálogo. */}
      {canRead && (
        <MontadorAberto
          fontes={montadorDasReservas}
          abertura={montador}
          onOpenChange={aberto => setMontador(m => ({ ...m, aberto }))}
        />
      )}

      <ExportPeriodDialog
        open={periodOpen}
        from={from}
        to={to}
        busy={exporting}
        onClose={() => setPeriodOpen(false)}
        onConfirm={range => { setPeriodOpen(false); void runExport(range) }}
      />
    </Card>
  )
}

/** Exportar as reservas de um período maior (de/até escolhidos à mão). */
function ExportPeriodDialog({ open, from, to, busy, onClose, onConfirm }: {
  open: boolean
  from: string
  to: string
  busy: boolean
  onClose: () => void
  onConfirm: (range: { from: string; to: string }) => void
}) {
  const [inicio, setInicio] = useState(from)
  const [fim, setFim] = useState(to)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    // Cada abertura começa no período que está na tela.
    if (open) { setInicio(from); setFim(to) }
  }
  const valido = isValidYmd(inicio) && isValidYmd(fim) && fim >= inicio

  return (
    <Dialog open={open} onOpenChange={isOpen => { if (!isOpen) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Exportar por período</DialogTitle>
          <DialogDescription>
            Planilha das reservas (eventos e reuniões) entre as duas datas. Os cursos não entram nesta planilha.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agenda-export-de" className="text-sm font-medium">De *</Label>
            <DatePicker id="agenda-export-de" value={inicio} onChange={setInicio} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agenda-export-ate" className="text-sm font-medium">Até *</Label>
            <DatePicker id="agenda-export-ate" value={fim} onChange={setFim} />
          </div>
        </div>
        {!valido && (
          <p role="alert" className="text-sm text-destructive">
            Informe as duas datas; a data final precisa ser igual ou depois da inicial.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={!valido || busy} onClick={() => onConfirm({ from: inicio, to: fim })}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            Exportar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
