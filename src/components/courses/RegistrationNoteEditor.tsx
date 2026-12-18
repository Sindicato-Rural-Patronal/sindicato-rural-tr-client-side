import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

// Observação da equipe numa inscrição (SR-198; contrato da SR-197): "chega às 9h",
// "precisa de rampa". Fica só no painel: não sai no site, nas planilhas nem nos PDFs.

/** O limite da API, contado depois de tirar os espaços das pontas. */
const OBSERVACAO_MAX = 500

/** O que vai para a API: sem os espaços das pontas; vazia (ou só espaços) = null, que apaga. */
function observacaoParaSalvar(texto: string): string | null {
  const limpo = texto.trim()
  return limpo ? limpo : null
}

/**
 * O campo que abre na linha da inscrição. Esc cancela só o campo (o `data-escape-owner`
 * impede a janela do curso de fechar junto) e Ctrl+Enter salva.
 */
export function RegistrationNoteEditor({ nome, inicial, salvando, erro, onSalvar, onCancelar }: {
  nome: string
  inicial: string | null | undefined
  salvando: boolean
  erro: string | null
  onSalvar: (notes: string | null) => void
  onCancelar: () => void
}) {
  const [texto, setTexto] = useState(inicial ?? '')
  const id = useId()
  const salvar = () => { if (!salvando) onSalvar(observacaoParaSalvar(texto)) }
  return (
    <div
      data-escape-owner
      role="group"
      aria-label={`Observação da inscrição de ${nome}`}
      className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/50 p-2"
    >
      <label htmlFor={id} className="text-xs font-medium text-foreground">Observação</label>
      <Textarea
        id={id}
        autoFocus
        rows={2}
        value={texto}
        maxLength={OBSERVACAO_MAX}
        placeholder="Ex.: chega às 9h, precisa de rampa de acesso"
        aria-describedby={`${id}-dica`}
        aria-invalid={erro ? true : undefined}
        onChange={e => setTexto(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); if (!salvando) onCancelar() }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); salvar() }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span id={`${id}-dica`}>Só a equipe vê: não sai no site nem nos documentos.</span>
        <span className="tabular-nums">{texto.length}/{OBSERVACAO_MAX}</span>
      </div>
      {erro && <p role="alert" className="text-xs text-destructive">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="h-11 md:h-9 lg:h-8" disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando...' : 'Salvar observação'}
        </Button>
        <Button size="sm" variant="ghost" className="h-11 md:h-9 lg:h-8" disabled={salvando} onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
