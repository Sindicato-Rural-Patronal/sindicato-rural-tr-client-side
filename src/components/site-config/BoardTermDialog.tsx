import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { ErrorAlert } from '@/components/ErrorAlert'
import { normalizeTermName, validateTermForm, type BoardTerm, type BoardTermBody } from '@/lib/board'
import { DIALOG_CLOSE_TOUCH, DIALOG_SCROLL_MOBILE } from '@/lib/dialog-touch'
import { cn } from '@/lib/utils'

// Criar ou editar uma gestão da diretoria (decisão 009, 5.1): nome, início e fim
// do mandato e "Mostrar no site". As regras são as da API (lib/board.ts), para
// avisar antes de enviar; o erro da API aparece aqui, como veio.

const THIS_YEAR = new Date().getFullYear()

export function BoardTermDialog({ term, pending, error, onClose, onSubmit }: {
  /** `null` = gestão nova. */
  term: BoardTerm | null
  pending: boolean
  /** A mensagem da API depois de tentar salvar. */
  error: string | null
  onClose: () => void
  onSubmit: (body: BoardTermBody) => void
}) {
  const [name, setName] = useState(term?.name ?? '')
  const [startDate, setStartDate] = useState(term?.startDate ?? '')
  const [endDate, setEndDate] = useState(term?.endDate ?? '')
  // Ao criar, vem desligada: a equipe monta, confere e só então publica.
  const [isPublished, setIsPublished] = useState(term?.isPublished ?? false)
  const [tried, setTried] = useState(false)

  const invalid = validateTermForm({ name, startDate, endDate })
  const shownError = (tried ? invalid : null) ?? error

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setTried(true)
    if (invalid) return
    onSubmit({ name: normalizeTermName(name), startDate, endDate, isPublished })
  }

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent className={cn('sm:max-w-md', DIALOG_CLOSE_TOUCH, DIALOG_SCROLL_MOBILE)}>
        <form className="flex min-w-0 flex-col gap-4" onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{term ? 'Editar gestão' : 'Nova gestão'}</DialogTitle>
            <DialogDescription>
              O mandato da diretoria. Os membros entram depois, na gestão escolhida.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="board-term-name">Nome</Label>
            <Input id="board-term-name" maxLength={80} placeholder="Ex.: Gestão 2024–2027" autoFocus
              value={name} onChange={e => setName(e.target.value)} />
            <p className="text-xs text-muted-foreground">Aparece no site, acima dos nomes.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="board-term-start">Início do mandato</Label>
              <DatePicker id="board-term-start" value={startDate} onChange={setStartDate}
                fromYear={1950} toYear={THIS_YEAR + 12} />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="board-term-end">Fim do mandato</Label>
              <DatePicker id="board-term-end" value={endDate} onChange={setEndDate}
                fromYear={1950} toYear={THIS_YEAR + 12} />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center gap-2 md:min-h-0">
              <input id="board-term-published" type="checkbox" className="size-4 accent-primary"
                checked={isPublished} onChange={e => setIsPublished(e.target.checked)}
                aria-describedby="board-term-published-hint" />
              <Label htmlFor="board-term-published" className="flex-1 cursor-pointer self-stretch text-sm">Mostrar no site</Label>
            </div>
            <p id="board-term-published-hint" className="text-xs text-muted-foreground">
              {term ? 'Desligada, a gestão vira rascunho e não aparece no site.' : 'Ligue depois de conferir os membros.'}
            </p>
          </div>

          <ErrorAlert message={shownError} />

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="h-11 md:h-9" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />} {term ? 'Salvar' : 'Criar gestão'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
