import { useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle, ExternalLink, Eye, EyeOff, FileText, FileUp, Pencil, Plus, Trash2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { AjudaLink } from '@/components/ajuda/AjudaLink'
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { FilterBar, FilterField } from '@/components/FilterBar'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { PageContainer, PageHeader } from '@/components/PageHeader'
import { RowActions, type RowAction } from '@/components/RowActions'
import { DocumentDialog } from '@/components/documentos/DocumentDialog'
import {
  openAdminDocumentFile, useAdminPublicDocuments, useDeletePublicDocument, useUpdatePublicDocument,
  useUploadPublicDocumentFile,
} from '@/hooks/usePublicDocuments'
import { usePermissions } from '@/hooks/usePermissions'
import { apiErrorMessage } from '@/lib/api-error-message'
import { CONVENCOES, DOCUMENT_CATEGORIES, documentCategory, documentCategoryLabel } from '@/lib/document-categories'
import {
  DOCUMENT_MESSAGES, adminFileLabel, documentDateLabel, documentStatusLabel, documentStatusTone,
  expiredConventionNotice, groupAdminDocuments, validatePdfFile, type AdminPublicDocument,
} from '@/lib/public-documents'

// Documentos do site (decisão 012, A5): os PDFs da página /documentos
// (convenções trabalhistas, estatuto, demarcação de terras, institucional).
// Ver com READ_BANNER (a guarda da rota), criar com CREATE_BANNER, mudar,
// trocar o PDF e publicar com UPDATE_BANNER, excluir com DELETE_BANNER. O
// primeiro PDF do documento vai com CREATE_BANNER ou UPDATE_BANNER.

type DialogState = { doc: AdminPublicDocument | null; category: string }

export function DocumentsPage() {
  const { can } = usePermissions()
  const canCreate = can('CREATE_BANNER')
  const canUpdate = can('UPDATE_BANNER')
  const canDelete = can('DELETE_BANNER')

  const { data, isLoading, isError, isFetching, refetch } = useAdminPublicDocuments()
  const update = useUpdatePublicDocument()
  const upload = useUploadPublicDocumentFile()
  const remove = useDeletePublicDocument()

  const [category, setCategory] = useState('')
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [deleting, setDeleting] = useState<AdminPublicDocument | null>(null)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  // "Trocar PDF" da linha: um campo de arquivo só, escondido, com o documento da vez.
  const fileRef = useRef<HTMLInputElement>(null)
  const [fileTarget, setFileTarget] = useState<AdminPublicDocument | null>(null)

  const docs = data ?? []
  const groups = groupAdminDocuments(docs, category || undefined)
  const notice = expiredConventionNotice(docs)

  function openNew(cat = category || DOCUMENT_CATEGORIES[0].value) {
    setDialog({ doc: null, category: cat })
  }

  function pickFileFor(doc: AdminPublicDocument) {
    setFileTarget(doc)
    fileRef.current?.click()
  }

  async function sendFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const doc = fileTarget
    if (!file || !doc) return
    const problem = validatePdfFile(file)
    if (problem) {
      toast.error(problem)
      return
    }
    setUploadingId(doc.id)
    try {
      await upload.mutateAsync({ id: doc.id, file })
      toast.success(doc.file ? `PDF de "${doc.title}" trocado.` : `PDF de "${doc.title}" enviado.`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao enviar o PDF.'))
    } finally {
      setUploadingId(null)
    }
  }

  async function togglePublished(doc: AdminPublicDocument) {
    setPublishingId(doc.id)
    try {
      await update.mutateAsync({ id: doc.id, body: { isPublished: !doc.isPublished } })
      toast.success(doc.isPublished
        ? `"${doc.title}" virou rascunho e saiu do site.`
        : `"${doc.title}" está no site.`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao salvar o documento.'))
    } finally {
      setPublishingId(null)
    }
  }

  async function viewFile(doc: AdminPublicDocument) {
    setOpeningId(doc.id)
    try {
      await openAdminDocumentFile(doc)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Não foi possível abrir o PDF.'))
    } finally {
      setOpeningId(null)
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting.id)
      toast.success(`Documento "${deleting.title}" excluído.`)
      setDeleting(null)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao excluir o documento.'))
    }
  }

  const categoryLabel = category ? documentCategoryLabel(category) : ''

  return (
    <PageContainer>
      <PageHeader
        title="Documentos do site"
        description="PDFs que qualquer pessoa pode baixar na página Documentos do site."
        help={<AjudaLink topico="documentos-do-site" titulo="Documentos do site" />}
        actions={
          <>
            <Button variant="outline" className="h-11 md:h-9" asChild>
              <a href="/documentos" target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-4" aria-hidden /> Ver no site<span className="sr-only"> (abre em outra aba)</span>
              </a>
            </Button>
            {canCreate && (
              <Button className="h-11 md:h-9" onClick={() => openNew()}>
                <Plus className="size-4" aria-hidden /> Novo documento
              </Button>
            )}
          </>
        }
      />

      {notice && (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {notice}
          </p>
          {canCreate && (
            <Button size="sm" variant="outline" className="h-11 shrink-0 md:h-8" onClick={() => openNew(CONVENCOES)}>
              <Plus className="size-4" aria-hidden /> Nova convenção
            </Button>
          )}
        </div>
      )}

      {docs.length > 0 && (
        <FilterBar>
          <FilterField label="Categoria" htmlFor="doc-filter-category">
            <NativeSelect id="doc-filter-category" className="sm:w-64" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">Todas as categorias</option>
              {DOCUMENT_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </NativeSelect>
          </FilterField>
        </FilterBar>
      )}

      {isError && !data && (
        <LoadErrorRetry
          className="rounded-xl border border-border bg-card"
          message="Não foi possível carregar os documentos."
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}

      {isLoading && (
        <div className="overflow-hidden rounded-xl border border-border bg-card" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2 border-b border-border p-4 last:border-b-0">
              <Skeleton className="h-4 w-56" /><Skeleton className="h-3 w-72 max-w-full" />
            </div>
          ))}
        </div>
      )}

      {!isLoading && !isError && docs.length === 0 && (
        <EmptyState
          framed
          icon={FileText}
          title="Nenhum documento cadastrado"
          description="Cadastre as convenções trabalhistas, o estatuto e os outros PDFs que o site oferece para baixar."
          topico="documentos-do-site"
          action={canCreate ? <Button onClick={() => openNew()}><Plus className="size-4" aria-hidden /> Novo documento</Button> : undefined}
        />
      )}

      {docs.length > 0 && groups.length === 0 && (
        <EmptyState
          framed
          icon={FileText}
          title={`Nenhum documento em ${categoryLabel}`}
          action={canCreate ? <Button onClick={() => openNew()}><Plus className="size-4" aria-hidden /> Novo documento</Button> : undefined}
        />
      )}

      {groups.map(g => (
        <section key={g.category} aria-labelledby={`doc-group-${g.category}`}
          className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-baseline justify-between gap-2 px-4 py-3">
            <h2 id={`doc-group-${g.category}`} className="text-sm font-semibold text-foreground">{g.label}</h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {g.documents.length === 1 ? '1 documento' : `${g.documents.length} documentos`}
            </span>
          </div>
          <ul>
            {g.documents.map(d => (
              <DocumentRow
                key={d.id}
                doc={d}
                actions={[
                  { label: 'Ver PDF', icon: Eye, onClick: () => void viewFile(d), hidden: !d.file, busy: openingId === d.id },
                  { label: 'Editar', icon: Pencil, onClick: () => setDialog({ doc: d, category: d.category }), hidden: !canUpdate },
                  {
                    label: d.file ? 'Trocar PDF' : 'Enviar PDF',
                    icon: FileUp,
                    onClick: () => pickFileFor(d),
                    hidden: d.file ? !canUpdate : !canCreate && !canUpdate,
                    busy: uploadingId === d.id,
                    key: 'pdf',
                  },
                  {
                    label: d.isPublished ? 'Tirar do site' : 'Publicar no site',
                    icon: d.isPublished ? EyeOff : Eye,
                    onClick: () => void togglePublished(d),
                    hidden: !canUpdate,
                    disabled: !d.isPublished && !d.file,
                    reason: !d.isPublished && !d.file ? DOCUMENT_MESSAGES.publishWithoutFile : undefined,
                    busy: publishingId === d.id,
                    key: 'publicar',
                  },
                  { label: 'Excluir', icon: Trash2, onClick: () => setDeleting(d), destructive: true, hidden: !canDelete },
                ]}
              />
            ))}
          </ul>
        </section>
      ))}

      <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden"
        aria-label={fileTarget ? `Escolher o PDF de ${fileTarget.title}` : 'Escolher o PDF'} onChange={e => void sendFile(e)} />

      {dialog && (
        <DocumentDialog
          key={dialog.doc?.id ?? 'novo'}
          doc={dialog.doc}
          defaultCategory={dialog.category}
          canPublish={canUpdate}
          onClose={() => setDialog(null)}
        />
      )}

      <DeleteConfirmDialog
        open={!!deleting}
        onOpenChange={o => { if (!o) setDeleting(null) }}
        title={`Excluir o documento "${deleting?.title ?? ''}"`}
        description="O documento sai do site e do painel."
        confirmLabel="Excluir documento"
        onConfirm={() => void confirmDelete()}
        pending={remove.isPending}
      />
    </PageContainer>
  )
}

/** Uma linha da lista: título, selos, data ou vigência, registro e arquivo, e as ações. */
function DocumentRow({ doc, actions }: { doc: AdminPublicDocument; actions: RowAction[] }) {
  const cat = documentCategory(doc.category)
  const date = documentDateLabel(doc)
  const file = adminFileLabel(doc.file)
  const meta: React.ReactNode[] = []
  if (date) meta.push(<span key="data" className="num">{date}</span>)
  if (cat.registration && doc.registrationNumber) meta.push(<span key="registro">Registro {doc.registrationNumber}</span>)
  if (file) meta.push(<span key="arquivo" className="break-all">{file}</span>)

  return (
    <li className="flex flex-col gap-2 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium wrap-break-word text-foreground">{doc.title}</span>
          <Badge variant={documentStatusTone(doc.status)}>{documentStatusLabel(doc.status)}</Badge>
          {doc.isCurrent && cat.dates === 'validity' && <Badge variant="outline">Vigente</Badge>}
        </span>
        {meta.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {meta.flatMap((m, i) => (i === 0 ? [m] : [<span key={`sep-${i}`} aria-hidden>·</span>, m]))}
          </span>
        )}
        {doc.description && <span className="text-xs text-muted-foreground wrap-break-word">{doc.description}</span>}
      </div>
      <RowActions className="self-end sm:self-auto" label={`Ações do documento ${doc.title}`} actions={actions} />
    </li>
  )
}
