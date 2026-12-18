import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch, apiUpload } from '@/lib/api'
import { publicGet } from '@/lib/public-fetch'
import type { AdminPublicDocument, PublicDocumentBody, PublicDocumentsResponse } from '@/lib/public-documents'
import { fileSlug, saveBlob } from '@/utils/download'

// Documentos do site (decisão 012, parte A): a página /documentos (GET
// /public-documents, público) e o painel "Documentos do site"
// (/admin/public-documents, as permissões de banner). Contrato: back CLAUDE.md,
// "Documentos do site".

export const PUBLIC_DOCUMENTS_KEY = ['public-documents'] as const
export const ADMIN_DOCUMENTS_KEY = ['admin', 'public-documents'] as const

/** Os publicados, por categoria. Nada publicado → `{ groups: [] }`. */
export function usePublicDocumentsList() {
  return useQuery<PublicDocumentsResponse>({
    queryKey: PUBLIC_DOCUMENTS_KEY,
    queryFn: () => publicGet<PublicDocumentsResponse>('/public-documents'),
  })
}

/** Todos os não excluídos (com os rascunhos), na ordem do site, sem o conteúdo do PDF. */
export function useAdminPublicDocuments() {
  return useQuery<AdminPublicDocument[]>({
    queryKey: ADMIN_DOCUMENTS_KEY,
    queryFn: () => apiFetch('/admin/public-documents').then(r => r.json()),
  })
}

// Toda mudança do painel vale para o site também: pede as duas de novo.
function useInvalidateDocuments() {
  const qc = useQueryClient()
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ADMIN_DOCUMENTS_KEY }),
    qc.invalidateQueries({ queryKey: PUBLIC_DOCUMENTS_KEY }),
  ])
}

/** Cria o documento, ainda sem PDF (`status: NO_FILE`). O PDF vai depois, em `useUploadPublicDocumentFile`. */
export function useCreatePublicDocument() {
  const invalidate = useInvalidateDocuments()
  return useMutation({
    mutationFn: (body: PublicDocumentBody): Promise<AdminPublicDocument> =>
      apiFetch('/admin/public-documents', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

/** Edita (só o que vier muda; `null` limpa os opcionais). Publicar e tirar do site é `isPublished`. */
export function useUpdatePublicDocument() {
  const invalidate = useInvalidateDocuments()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: PublicDocumentBody }): Promise<AdminPublicDocument> =>
      apiFetch(`/admin/public-documents/${id}`, { method: 'PATCH', body: JSON.stringify(body) }).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

/** Envia ou troca o PDF (multipart, campo `file`); a resposta é o documento. */
export function useUploadPublicDocumentFile() {
  const invalidate = useInvalidateDocuments()
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }): Promise<AdminPublicDocument> =>
      apiUpload(`/admin/public-documents/${id}/file`, file).then(r => r.json()),
    onSuccess: () => { void invalidate() },
  })
}

/** Exclusão lógica: o documento sai do site e do painel (o PDF fica no banco). */
export function useDeletePublicDocument() {
  const invalidate = useInvalidateDocuments()
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/admin/public-documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => { void invalidate() },
  })
}

/**
 * "Ver PDF" do painel: o PDF mesmo em rascunho, pela rota com login. A aba abre
 * JÁ, no clique (depois de esperar o download, o navegador a bloquearia), com
 * um texto de espera; se ela não abrir, o PDF é baixado. Falhou: a aba fecha e
 * o erro sobe para a tela mostrar.
 */
export async function openAdminDocumentFile(doc: { id: string; title: string }): Promise<void> {
  const aba = window.open('', '_blank')
  if (aba) {
    aba.opener = null
    try {
      aba.document.title = 'Abrindo o PDF…'
      aba.document.body.style.fontFamily = 'sans-serif'
      aba.document.body.textContent = 'Abrindo o PDF… Ele aparece nesta aba quando terminar de carregar.'
    } catch {
      // Só o texto de espera; o PDF chega do mesmo jeito.
    }
  }
  let blob: Blob
  try {
    blob = await apiFetch(`/admin/public-documents/${doc.id}/file`).then(r => r.blob())
  } catch (e) {
    aba?.close()
    throw e
  }
  const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
  if (aba && !aba.closed) {
    const url = URL.createObjectURL(pdf)
    aba.location.href = url
    // O leitor de PDF da aba já carregou o arquivo bem antes disso.
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
  } else {
    // O mesmo nome que o site dá ao arquivo (o título sem acento, com hífens).
    saveBlob(pdf, `${fileSlug(doc.title, 80) || 'documento'}.pdf`)
  }
}
