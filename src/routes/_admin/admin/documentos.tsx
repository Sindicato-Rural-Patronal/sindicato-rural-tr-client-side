import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@/lib/auth-guard'
import { DocumentsPage } from '@/components/documentos/DocumentsPage'

// Documentos do site (decisão 012): a tela mora em components/documentos.
export const Route = createFileRoute('/_admin/admin/documentos')({
  beforeLoad: () => requirePermission('READ_BANNER'),
  component: DocumentsPage,
})
