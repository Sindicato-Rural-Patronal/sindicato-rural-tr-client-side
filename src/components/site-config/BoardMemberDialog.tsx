import { useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { ErrorAlert } from '@/components/ErrorAlert'
import { InitialsAvatar } from '@/components/InitialsAvatar'
import { PersonPicker, type PickedPerson } from '@/components/PersonPicker'
import {
  BOARD_POSITION_SUGGESTIONS, BOARD_SECTIONS, boardSectionLabel, normalizePosition,
  type BoardMember, type BoardMemberBody,
} from '@/lib/board'
import { DIALOG_CLOSE_TOUCH, DIALOG_SCROLL_MOBILE } from '@/lib/dialog-touch'
import { cn } from '@/lib/utils'

// Pôr ou editar um membro numa gestão da diretoria (decisão 009, 5.1): a pessoa
// do cadastro, o grupo, o cargo (texto livre com sugestões), suplente e a foto no
// site (só com a autorização de uso de imagem; resposta 1 do usuário, opção A).

export const DUPLICATE_IN_SECTION = 'Esta pessoa já está neste grupo da gestão.'
const PHOTO_HINT = 'Só com a autorização da pessoa (termo de uso de imagem).'
const NO_PHOTO_HINT = 'A pessoa não tem foto no cadastro: aparecem as iniciais.'

export function BoardMemberDialog({ termName, member, members, defaultSection, pending, error, onClose, onSubmit }: {
  termName: string
  /** `null` = membro novo. Ao editar, a pessoa não muda (para trocar, tira e põe de novo). */
  member: BoardMember | null
  /** Os membros da gestão: quem já está no grupo escolhido não pode entrar de novo nele. */
  members: readonly BoardMember[]
  /** O último grupo usado nesta tela. */
  defaultSection: string
  pending: boolean
  /** A mensagem da API depois de tentar salvar. */
  error: string | null
  onClose: () => void
  /** O corpo do POST (na edição, o painel tira o `userDataId`) e o nome da pessoa, para o aviso. */
  onSubmit: (body: BoardMemberBody, personName: string) => void
}) {
  const [person, setPerson] = useState<PickedPerson | null>(
    member ? { id: member.person.id, name: member.person.name, cpf: null, avatar: member.person.avatar } : null,
  )
  const [section, setSection] = useState(member?.section ?? defaultSection)
  const [position, setPosition] = useState(member?.position ?? '')
  const [isSubstitute, setIsSubstitute] = useState(member?.isSubstitute ?? false)
  const [showPhoto, setShowPhoto] = useState(member?.showPhoto ?? false)
  const [tried, setTried] = useState(false)

  // Quem já está no grupo escolhido (menos o próprio membro, na edição).
  const inSection = new Set(members.filter(m => m.section === section && m.id !== member?.id).map(m => m.userDataId))
  const hasPhoto = !!person?.avatar
  const duplicate = !!person && inSection.has(person.id)
  const localError = tried && !person ? 'Escolha a pessoa.' : duplicate ? DUPLICATE_IN_SECTION : null
  const sections: string[] = BOARD_SECTIONS.map(s => s.value)
  // Grupo que a lista daqui não conhece (grupo novo no backend) continua escolhível na edição.
  if (!sections.includes(section)) sections.push(section)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setTried(true)
    if (!person || duplicate) return
    const body: BoardMemberBody = {
      userDataId: person.id,
      section,
      position: normalizePosition(position),
      isSubstitute,
    }
    // Sem foto no cadastro a caixa fica desligada; na edição, o que estava gravado fica
    // (se a foto voltar, a autorização dada continua valendo).
    if (hasPhoto) body.showPhoto = showPhoto
    else if (!member) body.showPhoto = false
    onSubmit(body, person.name)
  }

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className={cn('sm:max-w-lg', DIALOG_CLOSE_TOUCH, DIALOG_SCROLL_MOBILE)}>
        {/* `min-w-0`: sem ele, o nome comprido da pessoa alarga o formulário além da janela. */}
        <form className="flex min-w-0 flex-col gap-4" onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{member ? 'Editar membro' : 'Adicionar membro'}</DialogTitle>
            <DialogDescription>{termName}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            {/* Escolhida, a pessoa vira um cartão (não há campo para o rótulo apontar). */}
            <Label htmlFor={person ? undefined : 'board-member-person'}>Pessoa</Label>
            {person ? (
              <div className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-muted px-3 py-2">
                <InitialsAvatar name={person.name} avatar={person.avatar} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{person.name}</span>
                {!member && (
                  <Button type="button" variant="ghost" size="sm" className="h-11 md:h-8"
                    onClick={() => { setPerson(null); setShowPhoto(false) }}>
                    <X /> Trocar
                  </Button>
                )}
              </div>
            ) : (
              // As pessoas achadas, com 44 px no celular (a busca é de várias telas: só esta muda).
              <div className="max-md:[&_button]:min-h-11">
                <PersonPicker id="board-member-person" autoFocus excludeIds={inSection} excludedLabel="já está neste grupo"
                  onPick={p => { setPerson(p); setShowPhoto(false) }} />
              </div>
            )}
            {member && <p className="text-xs text-muted-foreground">Para trocar a pessoa, tire este membro e adicione outro.</p>}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="board-member-section">Grupo</Label>
              <NativeSelect id="board-member-section" value={section} onChange={e => setSection(e.target.value)}>
                {sections.map(s => <option key={s} value={s}>{boardSectionLabel(s)}</option>)}
              </NativeSelect>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="board-member-position">Cargo</Label>
              <Input id="board-member-position" list="board-position-suggestions" maxLength={80}
                placeholder="Ex.: Presidente" value={position} onChange={e => setPosition(e.target.value)} />
              <datalist id="board-position-suggestions">
                {BOARD_POSITION_SUGGESTIONS.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">O cargo aparece no site como foi digitado. Pode ficar vazio.</p>

          <div className="flex min-h-11 items-center gap-2 md:min-h-0">
            <input id="board-member-substitute" type="checkbox" className="size-4 accent-primary"
              checked={isSubstitute} onChange={e => setIsSubstitute(e.target.checked)} />
            <Label htmlFor="board-member-substitute" className="flex-1 cursor-pointer self-stretch text-sm">Suplente</Label>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center gap-2 md:min-h-0">
              <input id="board-member-photo" type="checkbox" className="size-4 accent-primary disabled:cursor-not-allowed"
                disabled={!hasPhoto} checked={hasPhoto && showPhoto} onChange={e => setShowPhoto(e.target.checked)}
                aria-describedby="board-member-photo-hint" />
              <Label htmlFor="board-member-photo"
                className={hasPhoto ? 'flex-1 cursor-pointer self-stretch text-sm' : 'flex-1 self-stretch text-sm text-muted-foreground'}>
                Mostrar a foto no site
              </Label>
            </div>
            <p id="board-member-photo-hint" className="text-xs text-muted-foreground">
              {person && !hasPhoto ? NO_PHOTO_HINT : PHOTO_HINT}
            </p>
          </div>

          <ErrorAlert message={localError ?? error} />

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="h-11 md:h-9" disabled={pending || duplicate}>
              {pending && <Loader2 className="size-4 animate-spin" />} {member ? 'Salvar' : 'Adicionar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
