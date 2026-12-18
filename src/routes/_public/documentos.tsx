import { createFileRoute } from '@tanstack/react-router'
import { PublicDocumentsPage } from '@/components/documentos/PublicDocumentsPage'

// Documentos do site (decisão 012): a página mora em components/documentos.
export const Route = createFileRoute('/_public/documentos')({
  component: PublicDocumentsPage,
})
