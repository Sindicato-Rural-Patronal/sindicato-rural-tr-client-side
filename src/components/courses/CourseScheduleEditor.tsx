import { useState } from 'react'
import { CalendarPlus, Copy, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DatePicker } from '@/components/ui/date-picker'
import { ConfirmCloseDialog } from '@/components/confirm-close-dialog'
import { PlacePicker } from '@/components/courses/PlacePicker'
import {
  addDay, addRow, copyDay, copyLastDay, dayDate, dayHasContent, dayHeading, normalizePlaceName, removeDay,
  removeRow, scheduleSummary, setDayDate, setPlaceDescription, shiftSchedule, updateRow,
  type PlaceForm, type RoomLike, type ScheduleForm, type ScheduleIssue, type ScheduleRowForm,
} from '@/lib/course-schedule'
import { cn } from '@/lib/utils'

// Editor da programação do curso (decisão 008, 8.1), na aba Informações do
// formulário. Um cartão por dia, uma linha por horário (Início, Término e
// Local). As regras e as mensagens ficam em lib/course-schedule.ts; aqui é só
// a tela. Abaixo de 640 px cada linha vira duas (Início e Término lado a lado,
// o Local na largura toda) e os botões têm 44 px de altura.

export function CourseScheduleEditor({
  value, onChange, rooms, roomsLoading, roomsError, onRetryRooms, retryingRooms,
  issues, showErrors, conflicts, savedPlaces,
}: {
  value: ScheduleForm
  onChange: (next: ScheduleForm) => void
  rooms: RoomLike[] | undefined
  roomsLoading?: boolean
  roomsError?: boolean
  onRetryRooms?: () => void
  retryingRooms?: boolean
  /** O que `validateSchedule` achou. */
  issues: ScheduleIssue[]
  /** Depois de tentar salvar, mostra todas; antes, só as das linhas com início e término. */
  showErrors: boolean
  /** Conflito de sala que a API devolveu, por linha (some quando a linha muda). */
  conflicts: Record<string, string>
  /** Locais externos da programação salva deste curso (nomes normalizados). */
  savedPlaces?: Set<string>
}) {
  const [confirmCopy, setConfirmCopy] = useState<string | null>(null)

  const issueByRow = new Map<string, string>()
  for (const issue of issues) if (issue.rowKey && !issueByRow.has(issue.rowKey)) issueByRow.set(issue.rowKey, issue.message)
  const generalIssues = showErrors ? issues.filter(i => !i.rowKey) : []

  // A descrição de cada local externo aparece só na primeira linha em que ele está.
  const firstOfPlace = new Set<string>()
  const seenPlaces = new Set<string>()
  for (const day of value.days) {
    for (const row of day.rows) {
      if (row.place.kind !== 'EXTERNAL') continue
      const id = normalizePlaceName(row.place.name)
      if (!id) { firstOfPlace.add(row.key); continue }
      if (seenPlaces.has(id)) continue
      seenPlaces.add(id)
      firstOfPlace.add(row.key)
    }
  }

  function changePlace(row: ScheduleRowForm, place: PlaceForm) {
    let next = place
    // Nome igual ao de outra linha: usa a descrição que o lugar já tem no editor.
    if (place.kind === 'EXTERNAL' && !place.description.trim()) {
      const id = normalizePlaceName(place.name)
      const other = id ? value.days.flatMap(d => d.rows).find(r =>
        r.key !== row.key && r.place.kind === 'EXTERNAL' && normalizePlaceName(r.place.name) === id && r.place.description.trim()) : undefined
      if (other && other.place.kind === 'EXTERNAL') next = { ...place, description: other.place.description }
    }
    let form = updateRow(value, row.key, { place: next })
    if (next.kind === 'EXTERNAL' && next.description.trim()) form = setPlaceDescription(form, row.key, next.description)
    onChange(form)
  }

  function askCopy(dayKey: string) {
    const day = value.days.find(d => d.key === dayKey)
    if (day && dayHasContent(day)) setConfirmCopy(dayKey)
    else onChange(copyDay(value, dayKey))
  }

  return (
    <section aria-labelledby="programacao-titulo" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 id="programacao-titulo" className="text-sm font-semibold text-foreground">Programação</h3>
          <label htmlFor="programacao-comeca" className="text-xs font-medium text-muted-foreground">Começa em</label>
          <DatePicker
            id="programacao-comeca"
            value={value.start}
            onChange={ymd => onChange(shiftSchedule(value, ymd))}
            className="w-44"
          />
        </div>
        <p className="num text-sm text-muted-foreground" aria-live="polite">{scheduleSummary(value)}</p>
      </div>
      {!value.start && (
        <p className="text-xs text-muted-foreground">Escolha a data do primeiro dia. Os outros dias acompanham.</p>
      )}

      <ol className="flex flex-col gap-3">
        {value.days.map((day, dayIndex) => {
          const date = dayDate(value, day)
          return (
            <li key={day.key} className="rounded-xl border border-border bg-card p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="num min-w-20 text-sm font-semibold capitalize text-foreground">{dayHeading(value, day)}</p>
                <label htmlFor={`prog-dia-${day.key}`} className="sr-only">{`Data do dia ${dayIndex + 1}`}</label>
                <DatePicker
                  id={`prog-dia-${day.key}`}
                  value={date}
                  onChange={ymd => { if (ymd) onChange(setDayDate(value, day.key, ymd)) }}
                  disabled={!value.start}
                  className="w-44"
                />
                {value.days.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto h-11 text-muted-foreground sm:h-8"
                    onClick={() => onChange(removeDay(value, day.key))}
                  >
                    <Trash2 className="size-4" aria-hidden /> Remover dia
                  </Button>
                )}
              </div>

              {day.rows.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">Nenhum horário neste dia.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {day.rows.map((row, rowIndex) => {
                    const conflict = conflicts[row.key]
                    const issue = issueByRow.get(row.key)
                    const showIssue = !!issue && (showErrors || (!!row.start && !!row.end))
                    const message = conflict ?? (showIssue ? issue : undefined)
                    const idBase = `prog-${day.key}-${row.key}`
                    // Rótulos à vista no celular e na primeira linha do dia; nas outras, só para o leitor de tela.
                    const labelCls = cn('text-xs font-medium text-muted-foreground', rowIndex > 0 && 'sm:sr-only')
                    return (
                      <li
                        key={row.key}
                        className={cn(
                          'flex flex-col gap-1.5 rounded-lg',
                          message && 'border border-destructive/40 bg-destructive-soft/40 p-2',
                        )}
                      >
                        <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-2 sm:grid-cols-[7rem_7rem_minmax(0,1fr)_auto]">
                          <div className="flex flex-col gap-1">
                            <label htmlFor={`${idBase}-ini`} className={labelCls}>Início</label>
                            <Input
                              id={`${idBase}-ini`}
                              type="time"
                              value={row.start}
                              onChange={e => onChange(updateRow(value, row.key, { start: e.target.value }))}
                              aria-invalid={message ? true : undefined}
                              className="h-11 sm:h-9"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor={`${idBase}-fim`} className={labelCls}>Término</label>
                            {row.end === '24:00' ? (
                              // O "24:00" só existe nos cursos convertidos (bloco cortado na meia-noite) e fica como está.
                              <div className="flex h-11 items-center gap-1 rounded-lg border border-input bg-muted/40 px-2 text-sm sm:h-9">
                                <span id={`${idBase}-fim`} className="num" title="Até a meia-noite">24:00</span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="ml-auto h-7 px-1.5 text-xs"
                                  onClick={() => onChange(updateRow(value, row.key, { end: '' }))}
                                >
                                  Alterar
                                </Button>
                              </div>
                            ) : (
                              <Input
                                id={`${idBase}-fim`}
                                type="time"
                                value={row.end}
                                onChange={e => onChange(updateRow(value, row.key, { end: e.target.value }))}
                                aria-invalid={message ? true : undefined}
                                className="h-11 sm:h-9"
                              />
                            )}
                          </div>
                          <div className="col-[1/-1] row-start-2 flex min-w-0 flex-col gap-1 sm:col-[3/4] sm:row-start-1">
                            <label htmlFor={`${idBase}-local`} className={labelCls}>Local</label>
                            <PlacePicker
                              idPrefix={idBase}
                              place={row.place}
                              rooms={rooms}
                              roomsLoading={roomsLoading}
                              roomsError={roomsError}
                              onRetryRooms={onRetryRooms}
                              retryingRooms={retryingRooms}
                              onChange={place => changePlace(row, place)}
                              onDescriptionChange={text => onChange(setPlaceDescription(value, row.key, text))}
                              showDescription={firstOfPlace.has(row.key)}
                              savedPlaces={savedPlaces}
                              invalid={!!message}
                            />
                          </div>
                          <div className="col-[3/4] row-start-1 flex flex-col gap-1 sm:col-[4/5]">
                            <span aria-hidden className={cn(labelCls, 'invisible')}>.</span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-11 text-muted-foreground sm:size-9"
                              aria-label={`Remover o horário ${row.start || ''}${row.end ? `–${row.end}` : ''}`.trim()}
                              onClick={() => onChange(removeRow(value, day.key, row.key))}
                            >
                              <X className="size-4" aria-hidden />
                            </Button>
                          </div>
                        </div>
                        {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
                      </li>
                    )
                  })}
                </ul>
              )}

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 w-full sm:h-8 sm:w-auto"
                  onClick={() => onChange(addRow(value, day.key))}
                >
                  <Plus className="size-4" aria-hidden /> Adicionar horário
                </Button>
                {dayIndex > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 w-full sm:h-8 sm:w-auto"
                    onClick={() => askCopy(day.key)}
                  >
                    <Copy className="size-4" aria-hidden /> Copiar o dia anterior
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => onChange(addDay(value))}>
          <CalendarPlus className="size-4" aria-hidden /> Adicionar dia
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 sm:h-9"
          disabled={value.days.length === 0}
          onClick={() => onChange(copyLastDay(value))}
        >
          <Copy className="size-4" aria-hidden /> Copiar o último dia
        </Button>
      </div>

      {generalIssues.map(issue => (
        <p key={issue.message} role="alert" className="text-sm text-destructive">{issue.message}</p>
      ))}

      <ConfirmCloseDialog
        open={confirmCopy !== null}
        title="Copiar o dia anterior?"
        description="Os horários deste dia vão ser trocados pelos do dia anterior."
        confirmLabel="Copiar"
        cancelLabel="Cancelar"
        dismissible
        onConfirm={() => { if (confirmCopy) onChange(copyDay(value, confirmCopy)); setConfirmCopy(null) }}
        onCancel={() => setConfirmCopy(null)}
      />
    </section>
  )
}
