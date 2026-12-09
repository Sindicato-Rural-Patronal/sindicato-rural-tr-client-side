import { useId, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useExternalPlaces, type ExternalPlace } from '@/hooks/useExternalPlaces'
import {
  PLACE_DESCRIPTION_HINT, PLACE_PUBLIC_NOTICE, normalizePlaceName, placeUsageNotice, type PlaceForm, type RoomLike,
} from '@/lib/course-schedule'

// Local de um horário da programação (decisão 008, 8.1): uma sala do Sindicato
// ou um local externo (sítio, fazenda, escola). No local externo, o nome tem as
// sugestões dos lugares já usados (GET /admin/external-places), e a descrição
// aparece no site do curso.

const EXTERNO = '__externo__'

export function PlacePicker({
  place, rooms, roomsLoading, roomsError, onRetryRooms, retryingRooms, onChange, onDescriptionChange,
  showDescription, savedPlaces, invalid, idPrefix, trailing,
}: {
  place: PlaceForm
  rooms: RoomLike[] | undefined
  roomsLoading?: boolean
  roomsError?: boolean
  onRetryRooms?: () => void
  retryingRooms?: boolean
  onChange: (place: PlaceForm) => void
  /** A descrição é do lugar: o editor muda em todas as linhas do mesmo local. */
  onDescriptionChange: (description: string) => void
  /** Só a primeira linha de cada local externo mostra a descrição. */
  showDescription: boolean
  /** Lugares externos da programação salva deste curso (nomes normalizados). */
  savedPlaces?: Set<string>
  invalid?: boolean
  idPrefix?: string
  /**
   * Ao lado do select (no editor, o X de remover o horário). Fica na linha do
   * select para os campos do local externo, embaixo, usarem a largura toda.
   */
  trailing?: ReactNode
}) {
  const autoId = useId()
  const base = idPrefix ?? autoId
  const isExternal = place.kind === 'EXTERNAL'
  const roomInList = place.kind === 'ROOM' && !!rooms?.some(r => r.id === place.roomId)

  function pickValue(value: string) {
    if (value === EXTERNO) {
      if (!isExternal) onChange({ kind: 'EXTERNAL', name: '', description: '' })
      return
    }
    const room = rooms?.find(r => r.id === value)
    onChange({ kind: 'ROOM', roomId: value, ...(room ? { roomName: room.name } : {}) })
  }

  const selectValue = isExternal ? EXTERNO : place.roomId

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-start gap-2">
        <div className="min-w-0 flex-1">
          <NativeSelect
            id={`${base}-local`}
            aria-label="Local"
            value={selectValue}
            onChange={e => pickValue(e.target.value)}
            aria-invalid={invalid && !isExternal && !place.roomId ? true : undefined}
            className="h-11 w-full sm:h-9"
          >
            <option value="" disabled>{roomsLoading ? 'Carregando salas…' : 'Escolha o local'}</option>
            {rooms?.map(r => (
              <option key={r.id} value={r.id}>
                {r.name}{r.maxCapacity != null ? ` (cap. ${r.maxCapacity})` : ''}
              </option>
            ))}
            {/* Horário antigo numa sala que saiu da lista (excluída): continua como está. */}
            {place.kind === 'ROOM' && place.roomId && !roomInList && (
              <option value={place.roomId}>{place.roomName || 'Sala'}{rooms ? ' (fora da lista)' : ''}</option>
            )}
            <option value={EXTERNO}>Local externo…</option>
          </NativeSelect>
        </div>
        {trailing}
      </div>
      {roomsError && !rooms && (
        <LoadErrorRetry variant="inline" message="Não foi possível carregar as salas." onRetry={() => onRetryRooms?.()} retrying={retryingRooms} />
      )}

      {place.kind === 'EXTERNAL' && (
        <ExternalPlaceFields
          base={base}
          place={place}
          onChange={onChange}
          onDescriptionChange={onDescriptionChange}
          showDescription={showDescription}
          savedPlaces={savedPlaces}
          invalid={invalid}
        />
      )}
    </div>
  )
}

function ExternalPlaceFields({ base, place, onChange, onDescriptionChange, showDescription, savedPlaces, invalid }: {
  base: string
  place: Extract<PlaceForm, { kind: 'EXTERNAL' }>
  onChange: (place: PlaceForm) => void
  onDescriptionChange: (description: string) => void
  showDescription: boolean
  savedPlaces?: Set<string>
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const search = useDebouncedValue(place.name, 300).trim()
  const suggestions = useExternalPlaces(search)
  const list = suggestions.data ?? []
  const normalized = normalizePlaceName(place.name)
  const match = normalized ? list.find(p => normalizePlaceName(p.name) === normalized) : undefined
  const usage = match ? placeUsageNotice(match.courseCount, savedPlaces?.has(normalized) ?? false) : null
  const showList = open && (list.length > 0 || suggestions.isError)

  function choose(p: ExternalPlace) {
    onChange({ kind: 'EXTERNAL', name: p.name, description: p.description ?? place.description })
    setOpen(false)
  }

  // Digitou um nome igual a uma sugestão (sem acento nem maiúscula): usa o lugar que já existe.
  function adoptMatch() {
    if (!match) return
    if (match.name !== place.name || (!place.description.trim() && match.description)) {
      onChange({
        kind: 'EXTERNAL',
        name: match.name,
        description: place.description.trim() ? place.description : (match.description ?? ''),
      })
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-2.5">
      <div
        className="relative"
        data-escape-owner={showList ? '' : undefined}
        onBlur={e => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          setOpen(false)
          adoptMatch()
        }}
        onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}
      >
        <label htmlFor={`${base}-nome`} className="mb-1 block text-xs font-medium text-muted-foreground">Nome do local</label>
        <Input
          id={`${base}-nome`}
          value={place.name}
          onChange={e => { onChange({ ...place, name: e.target.value }); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          placeholder="Ex.: Sítio São João"
          autoComplete="off"
          aria-invalid={invalid && place.name.trim().length < 2 ? true : undefined}
          className="h-11 sm:h-9"
        />
        {showList && (
          <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-popover shadow-float">
            {suggestions.isError && list.length === 0 ? (
              <div onMouseDown={e => e.preventDefault()}>
                <LoadErrorRetry
                  variant="inline"
                  className="px-3 py-2"
                  message="Não foi possível carregar as sugestões."
                  onRetry={() => void suggestions.refetch()}
                  retrying={suggestions.isFetching}
                />
              </div>
            ) : (
              <>
                <p className="px-3 pt-2 text-xs text-muted-foreground">Locais já usados</p>
                {list.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => choose(p)}
                    className="flex min-h-11 w-full flex-col items-start justify-center gap-0.5 px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    <span className="max-w-full truncate font-medium">{p.name}</span>
                    {p.description && <span className="max-w-full truncate text-xs text-muted-foreground">{p.description}</span>}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {showDescription ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${base}-descricao`} className="block text-xs font-medium text-muted-foreground">Descrição</label>
          <Textarea
            id={`${base}-descricao`}
            value={place.description}
            onChange={e => onDescriptionChange(e.target.value)}
            placeholder={PLACE_DESCRIPTION_HINT}
            rows={2}
            aria-invalid={place.description.trim().length > 2000 ? true : undefined}
            className="min-h-16 text-sm"
          />
          <p className="text-xs text-muted-foreground">{PLACE_PUBLIC_NOTICE}</p>
          {usage && <p className="text-xs text-warning">{usage}</p>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          A descrição deste local está no primeiro horário em que ele aparece.
        </p>
      )}
    </div>
  )
}
