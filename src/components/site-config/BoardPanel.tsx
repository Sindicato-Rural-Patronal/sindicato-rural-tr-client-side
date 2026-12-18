import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import {
  AlertTriangle, ArrowDown, ArrowUp, Camera, Eye, EyeOff, ExternalLink, Landmark, Pencil, Plus, Trash2, UserMinus, UserPlus,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { InitialsAvatar } from '@/components/InitialsAvatar'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { RowActions } from '@/components/RowActions'
import { BoardMemberDialog } from '@/components/site-config/BoardMemberDialog'
import { BoardTermDialog } from '@/components/site-config/BoardTermDialog'
import {
  useAddBoardMember, useAdminBoardTerms, useCreateBoardTerm, useDeleteBoardTerm, useRemoveBoardMember,
  useReorderBoardMembers, useUpdateBoardMember, useUpdateBoardTerm,
} from '@/hooks/useBoard'
import { apiErrorMessage } from '@/lib/api-error-message'
import {
  BOARD_SECTIONS, groupMembers, initialTermId, mandateEndedNotice, memberPositionLabel, membersCountLabel,
  moveInBucket, publishedMessage, termStatusLabel, termStatusTone,
  type BoardGroup, type BoardMember, type BoardMemberBody, type BoardMemberPatch, type BoardTerm, type BoardTermBody,
} from '@/lib/board'
import { cn } from '@/lib/utils'
import { formatDateFromString } from '@/utils/format-data-from-string'

// Configurações › Diretoria (decisão 009, 5.1): as gestões da diretoria e os
// membros de cada uma. O site (página Sobre) mostra a gestão publicada mais
// recente que já começou; quem calcula a situação de cada gestão é a API.
// Ver com READ_USER; mudar com UPDATE_USER; excluir gestão com DELETE_USER.

/** Botões de subir/descer: 44 px no toque, 32 no computador (a regra do RowActions). */
const MOVE_BUTTON = 'size-11 text-muted-foreground hover:text-foreground md:size-8'

export function BoardPanel({ canEdit, canDelete }: { canEdit: boolean; canDelete: boolean }) {
  const { data, isLoading, isError, isFetching, refetch } = useAdminBoardTerms()
  const createTerm = useCreateBoardTerm()
  const updateTerm = useUpdateBoardTerm()
  const deleteTerm = useDeleteBoardTerm()
  const addMember = useAddBoardMember()
  const updateMember = useUpdateBoardMember()
  const removeMember = useRemoveBoardMember()
  const reorder = useReorderBoardMembers()

  const terms = data ?? []
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // A escolhida; sem escolha (ou se ela saiu), a atual; sem atual, a mais recente.
  const selected = terms.find(t => t.id === selectedId) ?? terms.find(t => t.id === initialTermId(terms)) ?? null

  const [termDialog, setTermDialog] = useState<{ term: BoardTerm | null } | null>(null)
  const [termError, setTermError] = useState<string | null>(null)
  const [deletingTerm, setDeletingTerm] = useState<BoardTerm | null>(null)
  const [memberDialog, setMemberDialog] = useState<{ member: BoardMember | null } | null>(null)
  const [memberError, setMemberError] = useState<string | null>(null)
  const [removingMember, setRemovingMember] = useState<BoardMember | null>(null)
  // "Grupo: vem o último usado."
  const [lastSection, setLastSection] = useState<string>(BOARD_SECTIONS[0].value)
  const [publishingId, setPublishingId] = useState<string | null>(null)

  function openTerm(term: BoardTerm | null) {
    setTermError(null)
    setTermDialog({ term })
  }

  function openMember(member: BoardMember | null) {
    setMemberError(null)
    setMemberDialog({ member })
  }

  async function saveTerm(body: BoardTermBody) {
    if (!termDialog) return
    setTermError(null)
    try {
      if (termDialog.term) {
        const saved = await updateTerm.mutateAsync({ id: termDialog.term.id, body })
        toast.success(`Gestão "${saved.name ?? body.name}" salva.`)
      } else {
        const created = await createTerm.mutateAsync(body)
        if (created?.id) setSelectedId(created.id)
        toast.success(`Gestão "${created?.name ?? body.name}" criada. Agora adicione os membros.`)
      }
      setTermDialog(null)
    } catch (e) {
      setTermError(apiErrorMessage(e, 'Erro ao salvar a gestão.'))
    }
  }

  async function togglePublished(term: BoardTerm) {
    setPublishingId(term.id)
    try {
      const saved = await updateTerm.mutateAsync({ id: term.id, body: { isPublished: !term.isPublished } })
      if (saved?.isPublished) toast.success(publishedMessage(saved))
      // Tirar a atual do site: a API passa a mostrar a publicada mais recente que já
      // começou; só sem nenhuma a seção some.
      else if (term.status === 'CURRENT') {
        toast.success(`"${term.name}" virou rascunho e saiu do site. O site volta a mostrar a gestão publicada anterior; sem nenhuma, a seção Diretoria some.`)
      }
      else toast.success(`"${term.name}" virou rascunho e não aparece no site.`)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao salvar a gestão.'))
    } finally {
      setPublishingId(null)
    }
  }

  async function confirmDeleteTerm() {
    if (!deletingTerm) return
    try {
      await deleteTerm.mutateAsync(deletingTerm.id)
      toast.success(`Gestão "${deletingTerm.name}" excluída.`)
      if (selectedId === deletingTerm.id) setSelectedId(null)
      setDeletingTerm(null)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao excluir a gestão.'))
    }
  }

  async function saveMember(body: BoardMemberBody, personName: string) {
    if (!memberDialog || !selected) return
    setMemberError(null)
    try {
      if (memberDialog.member) {
        // A pessoa não muda na edição: o PATCH não leva o userDataId.
        const patch: BoardMemberPatch = { section: body.section, position: body.position, isSubstitute: body.isSubstitute }
        if (body.showPhoto !== undefined) patch.showPhoto = body.showPhoto
        await updateMember.mutateAsync({ termId: selected.id, memberId: memberDialog.member.id, body: patch })
        toast.success(`Membro salvo: ${personName}.`)
      } else {
        await addMember.mutateAsync({ termId: selected.id, body })
        toast.success(`${personName} entrou na gestão.`)
      }
      setLastSection(body.section)
      setMemberDialog(null)
    } catch (e) {
      setMemberError(apiErrorMessage(e, 'Erro ao salvar o membro.'))
    }
  }

  async function confirmRemoveMember() {
    if (!removingMember || !selected) return
    try {
      await removeMember.mutateAsync({ termId: selected.id, memberId: removingMember.id })
      toast.success(`${removingMember.person.name} saiu da gestão.`)
      setRemovingMember(null)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao tirar o membro da gestão.'))
    }
  }

  async function move(member: BoardMember, direction: -1 | 1) {
    if (!selected) return
    const order = moveInBucket(selected.members, member.id, direction)
    if (!order) return
    try {
      await reorder.mutateAsync({ termId: selected.id, order })
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao reordenar.'))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Quem aparece na seção Diretoria da página Sobre. O site mostra a gestão publicada mais recente que já começou.
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" className="h-11 md:h-9" asChild>
            <a href="/sobre#diretoria" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" aria-hidden /> Ver no site<span className="sr-only"> (abre em outra aba)</span>
            </a>
          </Button>
          {canEdit && (
            <Button className="h-11 md:h-9" onClick={() => openTerm(null)}>
              <Plus className="size-4" aria-hidden /> Nova gestão
            </Button>
          )}
        </div>
      </div>

      {isError && !data && (
        <LoadErrorRetry
          className="rounded-xl border border-border bg-card"
          message="Não foi possível carregar as gestões."
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}

      {isLoading && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2 border-b border-border p-4 last:border-b-0">
              <Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-64" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && !isError && terms.length === 0 && (
        <EmptyState
          framed
          icon={Landmark}
          title="Nenhuma gestão cadastrada"
          description="Crie a gestão (o mandato), adicione os membros e publique no site."
          topico="diretoria"
          action={canEdit ? <Button onClick={() => openTerm(null)}><Plus className="size-4" aria-hidden /> Nova gestão</Button> : undefined}
        />
      )}

      {terms.length > 0 && (
        <section aria-labelledby="board-terms-title" className="flex flex-col gap-2">
          <h3 id="board-terms-title" className="text-sm font-semibold text-foreground">Gestões</h3>
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            {terms.map(t => {
              const active = t.id === selected?.id
              const notice = mandateEndedNotice(t)
              return (
                <li
                  key={t.id}
                  className={cn(
                    'relative flex flex-col gap-2 border-b border-border p-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-3',
                    // Escolhida: um tom acima e a linha verde à esquerda (o destaque do sistema).
                    active && 'bg-muted before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary',
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(t.id)}
                    className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center gap-1 rounded-md px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium wrap-break-word text-foreground">{t.name}</span>
                      <Badge variant={termStatusTone(t.status)}>{termStatusLabel(t)}</Badge>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <TermPeriod term={t} /> · {membersCountLabel(t.members.length)}
                    </span>
                    {notice && (
                      <span className="flex items-start gap-1.5 text-xs text-warning">
                        <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden /> {notice}
                      </span>
                    )}
                  </button>
                  <RowActions
                    className="self-end sm:self-auto"
                    label={`Ações da gestão ${t.name}`}
                    actions={[
                      { label: 'Editar', icon: Pencil, onClick: () => openTerm(t), hidden: !canEdit },
                      {
                        label: t.isPublished ? 'Tirar do site' : 'Publicar no site',
                        icon: t.isPublished ? EyeOff : Eye,
                        onClick: () => void togglePublished(t),
                        hidden: !canEdit,
                        busy: publishingId === t.id,
                        key: 'publicar',
                      },
                      { label: 'Excluir', icon: Trash2, onClick: () => setDeletingTerm(t), destructive: true, hidden: !canDelete },
                    ]}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {selected && (
        <section aria-labelledby="board-members-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h3 id="board-members-title" className="text-base font-semibold wrap-break-word text-foreground">
                Membros · {selected.name}
              </h3>
              <p className="text-sm text-muted-foreground">
                Mandato de <TermPeriod term={selected} />
              </p>
            </div>
            {canEdit && (
              <Button className="h-11 shrink-0 md:h-9" onClick={() => openMember(null)}>
                <UserPlus className="size-4" aria-hidden /> Adicionar membro
              </Button>
            )}
          </div>

          {!selected.isPublished && (
            <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-sm text-warning">
                <EyeOff className="size-4 shrink-0" aria-hidden /> Esta gestão não aparece no site.
              </p>
              {canEdit && (
                <Button size="sm" className="h-11 shrink-0 md:h-8" disabled={publishingId === selected.id}
                  onClick={() => void togglePublished(selected)}>
                  <Eye className="size-4" aria-hidden /> Publicar no site
                </Button>
              )}
            </div>
          )}
          {selected.status === 'CURRENT' && selected.members.length === 0 && (
            <p className="text-sm text-muted-foreground">
              A gestão está no site, mas a seção Diretoria só aparece quando ela tem pelo menos um membro.
            </p>
          )}

          {groupMembers(selected.members).map(g => (
            <BoardGroupCard
              key={g.section}
              group={g}
              canEdit={canEdit}
              moving={reorder.isPending}
              onMove={move}
              onEdit={m => openMember(m)}
              onRemove={m => setRemovingMember(m)}
            />
          ))}
        </section>
      )}

      {termDialog && (
        <BoardTermDialog
          key={termDialog.term?.id ?? 'nova'}
          term={termDialog.term}
          pending={createTerm.isPending || updateTerm.isPending}
          error={termError}
          onClose={() => setTermDialog(null)}
          onSubmit={body => void saveTerm(body)}
        />
      )}
      {memberDialog && selected && (
        <BoardMemberDialog
          key={memberDialog.member?.id ?? 'novo'}
          termName={selected.name}
          member={memberDialog.member}
          members={selected.members}
          defaultSection={lastSection}
          pending={addMember.isPending || updateMember.isPending}
          error={memberError}
          onClose={() => setMemberDialog(null)}
          onSubmit={(body, name) => void saveMember(body, name)}
        />
      )}

      <DeleteConfirmDialog
        open={!!deletingTerm}
        onOpenChange={o => { if (!o) setDeletingTerm(null) }}
        title={`Excluir a gestão "${deletingTerm?.name ?? ''}"`}
        // Como no "Tirar do site": a API passa a mostrar a gestão publicada mais recente que já começou.
        description="A gestão e os membros dela saem do painel. Se for a gestão atual, o site volta a mostrar a gestão publicada anterior; sem nenhuma, a seção Diretoria some."
        confirmLabel="Excluir gestão"
        onConfirm={() => void confirmDeleteTerm()}
        pending={deleteTerm.isPending}
      />
      <DeleteConfirmDialog
        open={!!removingMember}
        onOpenChange={o => { if (!o) setRemovingMember(null) }}
        title="Tirar da gestão"
        description={<><strong>{removingMember?.person.name}</strong> sai da gestão. O cadastro continua.</>}
        confirmLabel="Tirar da gestão"
        pendingLabel="Tirando..."
        onConfirm={() => void confirmRemoveMember()}
        pending={removeMember.isPending}
      />
    </div>
  )
}

/** "01/01/2024 a 31/12/2027": as datas em `num`, o "a" no texto normal. */
function TermPeriod({ term }: { term: Pick<BoardTerm, 'startDate' | 'endDate'> }) {
  return (
    <>
      <span className="num">{formatDateFromString(term.startDate)}</span>
      {' a '}
      <span className="num">{formatDateFromString(term.endDate)}</span>
    </>
  )
}

/** Um grupo da gestão escolhida: titulares e suplentes, cada um com subir/descer e as ações. */
function BoardGroupCard({ group, canEdit, moving, onMove, onEdit, onRemove }: {
  group: BoardGroup
  canEdit: boolean
  moving: boolean
  onMove: (m: BoardMember, direction: -1 | 1) => void
  onEdit: (m: BoardMember) => void
  onRemove: (m: BoardMember) => void
}) {
  const total = group.holders.length + group.substitutes.length
  const part = (title: string, list: BoardMember[]) => list.length > 0 && (
    <div>
      <p className="border-t border-border bg-muted/50 px-4 py-1.5 text-xs font-medium text-muted-foreground">{title}</p>
      <ul>
        {list.map((m, i) => (
          <li key={m.id} className="flex flex-col gap-2 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <InitialsAvatar name={m.person.name} avatar={m.person.avatar} />
              <div className="flex min-w-0 flex-col gap-1">
                <Link to="/admin/usuarios/$id" params={{ id: m.person.id }}
                  // No celular o toque vai a 44 px de altura (o ::after passa 12 px em cima e embaixo),
                  // sem mudar o desenho da linha; o que fica em volta não é clicável. O line-clamp
                  // fica no span de dentro: com overflow no link, o ::after seria cortado.
                  className="relative font-medium text-foreground after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] hover:underline md:after:content-none">
                  <span className="line-clamp-2 wrap-break-word">{m.person.name}</span>
                </Link>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className={cn(m.position && 'font-medium text-foreground')}>{memberPositionLabel(m)}</span>
                  {m.isSubstitute && <Badge variant="outline">Suplente</Badge>}
                  {m.showPhoto && m.person.avatar && <Badge variant="neutral"><Camera aria-hidden /> Foto no site</Badge>}
                </span>
              </div>
            </div>
            {canEdit && (
              <div className="flex shrink-0 items-center gap-0.5 self-end sm:self-auto">
                <Button size="icon-sm" variant="ghost" className={MOVE_BUTTON} disabled={i === 0 || moving}
                  onClick={() => onMove(m, -1)} aria-label={`Subir ${m.person.name}`} title="Subir"><ArrowUp /></Button>
                <Button size="icon-sm" variant="ghost" className={MOVE_BUTTON} disabled={i === list.length - 1 || moving}
                  onClick={() => onMove(m, 1)} aria-label={`Descer ${m.person.name}`} title="Descer"><ArrowDown /></Button>
                <RowActions
                  label={`Ações do membro ${m.person.name}`}
                  actions={[
                    { label: 'Editar', icon: Pencil, onClick: () => onEdit(m) },
                    { label: 'Tirar da gestão', icon: UserMinus, onClick: () => onRemove(m), destructive: true },
                  ]}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-baseline justify-between gap-2 px-4 py-3">
        <h4 className="text-sm font-semibold text-foreground">{group.label}</h4>
        {total > 0 && <span className="text-xs tabular-nums text-muted-foreground">{membersCountLabel(total)}</span>}
      </div>
      {total === 0 ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground">Ninguém neste grupo.</p>
      ) : (
        <>
          {part('Titulares', group.holders)}
          {part('Suplentes', group.substitutes)}
        </>
      )}
    </div>
  )
}
