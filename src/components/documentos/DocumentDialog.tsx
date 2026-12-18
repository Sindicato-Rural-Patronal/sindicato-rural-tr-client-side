import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { FileText, FileUp, Loader2, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { ErrorAlert } from '@/components/ErrorAlert'
import {
  useCreatePublicDocument, useUpdatePublicDocument, useUploadPublicDocumentFile,
} from '@/hooks/usePublicDocuments'
import { apiErrorMessage } from '@/lib/api-error-message'
import { DIALOG_CLOSE_TOUCH } from '@/lib/dialog-touch'
import { DOCUMENT_CATEGORIES, documentCategory } from '@/lib/document-categories'
import {
  DOCUMENT_LGPD_REMINDER, adminFileLabel, documentBody, documentForm, fileSizeLabel, validateDocumentForm,
  validatePdfFile, type AdminPublicDocument, type DocumentForm,
} from '@/lib/public-documents'
import { cn } from '@/lib/utils'

// Novo documento ou editar (decisão 012, A5): categoria, título, descrição, as
// datas e o registro que a categoria pede, o PDF e "Mostrar no site". Salvar
// faz as chamadas em sequência, como o contrato pede: cria (ou edita) o
// documento, envia o PDF e, se "Mostrar no site" estiver ligada, publica. Se o
// envio do PDF falhar, o documento fica "Sem PDF" e o diálogo continua aberto,
// já editando o documento criado (tentar de novo não cria outro). Se o formulário
// não mudou, a nova tentativa manda só o PDF: quem só tem CREATE_BANNER envia o
// primeiro PDF, mas não edita.

const THIS_YEAR = new Date().getFullYear()

const CANNOT_PUBLISH_HINT =
  'O documento fica como rascunho: quem tem a permissão de editar banners confere o PDF e publica.'

type Step = 'idle' | 'saving' | 'uploading' | 'publishing'

const STEP_LABEL: Record<Exclude<Step, 'idle'>, string> = {
  saving: 'Salvando…',
  uploading: 'Enviando o PDF…',
  publishing: 'Publicando…',
}

export function DocumentDialog({ doc, defaultCategory, canPublish = true, onClose }: {
  /** `null` = documento novo. */
  doc: AdminPublicDocument | null
  /** A categoria do documento novo (a do filtro da tela, ou a primeira). */
  defaultCategory: string
  /** Sem UPDATE_BANNER, "Mostrar no site" fica desligada, com o motivo. */
  canPublish?: boolean
  onClose: () => void
}) {
  const create = useCreatePublicDocument()
  const update = useUpdatePublicDocument()
  const upload = useUploadPublicDocumentFile()

  // O documento sendo editado: o que veio ou o criado aqui (se o PDF falhar, salvar de novo edita).
  const [saved, setSaved] = useState<AdminPublicDocument | null>(doc)
  const [form, setForm] = useState<DocumentForm>(() => documentForm(doc, defaultCategory))
  // O formulário como foi na última gravação (cada mudança cria outro objeto).
  const [savedForm, setSavedForm] = useState<DocumentForm | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const [step, setStep] = useState<Step>('idle')
  const fileRef = useRef<HTMLInputElement>(null)

  const cat = documentCategory(form.category)
  const invalid = validateDocumentForm(form, !!file || !!saved?.file)
  const shownError = (tried ? invalid : null) ?? error
  const busy = step !== 'idle'

  function set<K extends keyof DocumentForm>(key: K, value: DocumentForm[K]) {
    setForm(f => ({ ...f, [key]: value }))
  }

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null
    e.target.value = ''
    if (!picked) return
    const problem = validatePdfFile(picked)
    setFileError(problem)
    setFile(problem ? null : picked)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setTried(true)
    setError(null)
    if (invalid || busy) return

    let current = saved
    // Publicar (ou tirar do site) vai junto da edição quando não depende do PDF
    // que ainda vai ser enviado; senão, só depois dele.
    const publishWithFields = !!current && (!form.isPublished || (!!current.file && !file))
    if (!current || form !== savedForm) {
      try {
        setStep('saving')
        const body = documentBody(form, !!current)
        current = current
          ? await update.mutateAsync({ id: current.id, body: publishWithFields ? { ...body, isPublished: form.isPublished } : body })
          : await create.mutateAsync(body)
        setSaved(current)
        setSavedForm(form)
      } catch (err) {
        setError(apiErrorMessage(err, 'Erro ao salvar o documento.'))
        setStep('idle')
        return
      }
    }

    if (file) {
      const hadFile = !!current.file
      try {
        setStep('uploading')
        current = await upload.mutateAsync({ id: current.id, file })
        setSaved(current)
        setFile(null)
      } catch (err) {
        const msg = apiErrorMessage(err, 'Erro ao enviar o PDF.')
        setError(hadFile
          ? `O PDF não foi trocado: ${msg}`
          : `O documento foi salvo, mas o PDF não foi enviado: ${msg} Ele fica como "Sem PDF" até o envio dar certo.`)
        setStep('idle')
        return
      }
    }

    if (form.isPublished && !current.isPublished) {
      try {
        setStep('publishing')
        current = await update.mutateAsync({ id: current.id, body: { isPublished: true } })
        setSaved(current)
      } catch (err) {
        setError(`O documento foi salvo, mas não foi publicado: ${apiErrorMessage(err, 'Erro ao publicar.')}`)
        setStep('idle')
        return
      }
    }

    setStep('idle')
    toast.success(savedMessage(doc, current, canPublish))
    onClose()
  }

  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose() }}>
      <DialogContent className={cn('max-h-[90vh] overflow-y-auto sm:max-w-lg', DIALOG_CLOSE_TOUCH)}>
        <form className="flex min-w-0 flex-col gap-4" onSubmit={e => void submit(e)} noValidate>
          <DialogHeader>
            <DialogTitle>{doc ? 'Editar documento' : 'Novo documento'}</DialogTitle>
            <DialogDescription>
              Um PDF da página Documentos do site. Ele só aparece lá depois de publicado.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doc-category">Categoria</Label>
            <NativeSelect id="doc-category" value={form.category} onChange={e => set('category', e.target.value)}>
              {DOCUMENT_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              {!DOCUMENT_CATEGORIES.some(c => c.value === form.category) && <option value={form.category}>{cat.label}</option>}
            </NativeSelect>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doc-title">Título</Label>
            <Input id="doc-title" maxLength={150} placeholder={cat.titleExample} autoFocus={!doc}
              value={form.title} onChange={e => set('title', e.target.value)} />
            <p className="text-xs text-muted-foreground">Aparece no site como está escrito.</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doc-description">Descrição <span className="font-normal text-muted-foreground">(opcional)</span></Label>
            <Textarea id="doc-description" rows={2} maxLength={300}
              value={form.description} onChange={e => set('description', e.target.value)} />
          </div>

          {cat.dates === 'validity' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="doc-valid-from">Início da vigência</Label>
                <DatePicker id="doc-valid-from" value={form.validFrom} onChange={v => set('validFrom', v)}
                  fromYear={1990} toYear={THIS_YEAR + 5} />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="doc-valid-until">Fim da vigência</Label>
                <DatePicker id="doc-valid-until" value={form.validUntil} onChange={v => set('validUntil', v)}
                  fromYear={1990} toYear={THIS_YEAR + 6} />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Com o início e o fim, o site mostra em destaque a convenção vigente.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 sm:max-w-[50%]">
              <Label htmlFor="doc-date">Data do documento <span className="font-normal text-muted-foreground">(opcional)</span></Label>
              <DatePicker id="doc-date" value={form.validFrom} onChange={v => set('validFrom', v)}
                fromYear={1900} toYear={THIS_YEAR + 5} />
            </div>
          )}

          {cat.registration && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="doc-registration">Nº de registro</Label>
                <Input id="doc-registration" maxLength={40} placeholder="Ex.: MR002811/2025"
                  value={form.registrationNumber} onChange={e => set('registrationNumber', e.target.value)} />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="doc-protocol">Data de protocolo</Label>
                <DatePicker id="doc-protocol" value={form.protocolDate} onChange={v => set('protocolDate', v)}
                  fromYear={1990} toYear={THIS_YEAR + 5} />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Os dados do Mediador do Ministério do Trabalho. Se a convenção não possui registro, deixe vazio.
              </p>
            </div>
          )}

          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium text-foreground">Arquivo PDF</legend>
            <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {DOCUMENT_LGPD_REMINDER}
            </p>
            {saved?.file && !file && (
              <p className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 break-all">Arquivo atual: {adminFileLabel(saved.file)}</span>
              </p>
            )}
            {file && (
              <p className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 break-all">
                  {saved?.file ? 'Novo arquivo' : 'Arquivo escolhido'}: {file.name} · {fileSizeLabel(file.size)}
                </span>
              </p>
            )}
            <input ref={fileRef} id="doc-file" type="file" accept="application/pdf,.pdf" className="hidden"
              aria-label="Escolher o PDF" onChange={pickFile} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button type="button" variant="outline" className="h-11 md:h-9" disabled={busy}
                onClick={() => fileRef.current?.click()}>
                <FileUp className="size-4" aria-hidden />
                {file || saved?.file ? 'Escolher outro PDF' : 'Escolher o PDF'}
              </Button>
              <span className="text-xs text-muted-foreground">PDF de até 10 MB.</span>
            </div>
            {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
          </fieldset>

          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center gap-2 md:min-h-0">
              <input id="doc-published" type="checkbox" className="size-4 accent-primary disabled:cursor-not-allowed"
                disabled={!canPublish} checked={form.isPublished} onChange={e => set('isPublished', e.target.checked)}
                aria-describedby="doc-published-hint" />
              <Label htmlFor="doc-published"
                className={canPublish ? 'flex-1 cursor-pointer self-stretch text-sm' : 'flex-1 self-stretch text-sm text-muted-foreground'}>
                Mostrar no site
              </Label>
            </div>
            <p id="doc-published-hint" className="text-xs text-muted-foreground">
              {!canPublish ? CANNOT_PUBLISH_HINT
                : doc?.isPublished ? 'Desligada, o documento vira rascunho e sai do site.'
                : 'Ligue depois de conferir o PDF.'}
            </p>
          </div>

          <ErrorAlert message={shownError} />

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onClose} disabled={busy}>Cancelar</Button>
            <Button type="submit" className="h-11 md:h-9" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {busy ? STEP_LABEL[step as Exclude<Step, 'idle'>] : saved ? 'Salvar' : 'Criar documento'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** O aviso depois de salvar, pelo que aconteceu. Quem não publica lê quem faz isso, não "publique". */
function savedMessage(before: AdminPublicDocument | null, after: AdminPublicDocument, canPublish: boolean): string {
  const name = `"${after.title}"`
  if (after.isPublished && !before?.isPublished) return `${name} está no site.`
  if (!after.isPublished && before?.isPublished) return `${name} virou rascunho e saiu do site.`
  if (before) return `Documento ${name} salvo.`
  if (after.status === 'NO_FILE') {
    return `Documento ${name} criado sem PDF. ${canPublish
      ? 'Envie o PDF para poder publicar.'
      : 'Depois de enviar o PDF, quem tem a permissão de editar banners confere e publica.'}`
  }
  return `Documento ${name} criado como rascunho. ${canPublish
    ? 'Confira o PDF e publique no site.'
    : 'Quem tem a permissão de editar banners confere o PDF e publica.'}`
}
