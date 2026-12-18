import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { AdminPublicDocument } from '@/lib/public-documents'

// Diálogo do documento do site (decisão 012, A5): o PDF vai numa segunda
// chamada, e publicar só depois do PDF. Se o envio falhar, o documento fica
// "Sem PDF" e salvar de novo não cria outro. Os dados são inventados.

const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('sonner', () => ({ toast }))

const createDoc = vi.fn()
const updateDoc = vi.fn()
const uploadDoc = vi.fn()
const m = (fn: ReturnType<typeof vi.fn>) => ({ mutateAsync: fn, isPending: false })
vi.mock('@/hooks/usePublicDocuments', () => ({
  useCreatePublicDocument: () => m(createDoc),
  useUpdatePublicDocument: () => m(updateDoc),
  useUploadPublicDocumentFile: () => m(uploadDoc),
}))

const { DocumentDialog } = await import('@/components/documentos/DocumentDialog')
const { ApiError } = await import('@/lib/api')

function doc(over: Partial<AdminPublicDocument> = {}): AdminPublicDocument {
  return {
    id: 'd1', category: 'CONVENCOES', title: 'Convenção coletiva 2026/2027', description: null,
    validFrom: '2026-05-01', validUntil: '2027-04-30', registrationNumber: 'MR000001/2026', protocolDate: '2026-06-10',
    isPublished: false, status: 'NO_FILE', isCurrent: true, validityEnded: false, file: null,
    createdById: 'u1', updatedById: null, createdAt: '2026-06-11T12:00:00.000Z', updatedAt: '2026-06-11T12:00:00.000Z',
    ...over,
  }
}
const COM_PDF = { originalName: 'cct.pdf', size: 1234567, uploadedAt: '2026-06-11T12:00:00.000Z' }
const pdf = () => new File(['%PDF-1.4 %%EOF'], 'cct-2026.pdf', { type: 'application/pdf' })

function escolherArquivo(file: File) {
  fireEvent.change(document.getElementById('doc-file')!, { target: { files: [file] } })
}

const onClose = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
})

describe('DocumentDialog: o formulário', () => {
  it('convenção: vigência, nº de registro e protocolo; as outras categorias: a data do documento', () => {
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    expect(screen.getByLabelText('Início da vigência')).toBeInTheDocument()
    expect(screen.getByLabelText('Fim da vigência')).toBeInTheDocument()
    expect(screen.getByLabelText('Nº de registro')).toBeInTheDocument()
    expect(screen.getByLabelText('Data de protocolo')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveAttribute('placeholder', 'Ex.: Convenção 2026/2027')

    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'DEMARCACAO' } })
    expect(screen.queryByLabelText('Início da vigência')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nº de registro')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Data do documento/)).toBeInTheDocument()
  })

  it('o lembrete da LGPD fica acima do arquivo, e "Mostrar no site" vem desligada', () => {
    render(<DocumentDialog doc={null} defaultCategory="DEMARCACAO" onClose={onClose} />)
    expect(screen.getByText(/Este PDF fica aberto para qualquer pessoa baixar\. Confira se ele não tem CPF, RG/)).toBeInTheDocument()
    expect(screen.getByLabelText('Mostrar no site')).not.toBeChecked()
    expect(screen.getByText('Ligue depois de conferir o PDF.')).toBeInTheDocument()
    expect(screen.getByLabelText('Categoria')).toHaveValue('DEMARCACAO')
  })

  it('sem a permissão de editar, "Mostrar no site" fica desligada, com o motivo', () => {
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" canPublish={false} onClose={onClose} />)
    const caixa = screen.getByLabelText('Mostrar no site')
    expect(caixa).toBeDisabled()
    expect(caixa).not.toBeChecked()
    expect(caixa).toHaveAccessibleDescription(
      'O documento fica como rascunho: quem tem a permissão de editar banners confere o PDF e publica.')
  })

  it('as regras da API antes de enviar, com o texto dela', async () => {
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'CC' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    expect(await screen.findByText('Dê um título ao documento (de 3 a 150 letras).')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção 2026' } })
    fireEvent.click(screen.getByLabelText('Mostrar no site'))
    expect(screen.getByText('Envie o PDF antes de publicar o documento.')).toBeInTheDocument()
    expect(createDoc).not.toHaveBeenCalled()
  })

  it('arquivo que não é PDF, vazio ou acima de 10 MB é recusado antes de enviar', () => {
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    escolherArquivo(new File(['x'], 'foto.jpg', { type: 'image/jpeg' }))
    expect(screen.getByText('O arquivo não é um PDF. Envie o documento em PDF.')).toBeInTheDocument()
    escolherArquivo(new File([], 'vazio.pdf', { type: 'application/pdf' }))
    expect(screen.getByText('Arquivo vazio.')).toBeInTheDocument()
    const grande = new File(['x'], 'grande.pdf', { type: 'application/pdf' })
    Object.defineProperty(grande, 'size', { value: 10 * 1024 * 1024 + 1 })
    escolherArquivo(grande)
    expect(screen.getByText('O PDF pode ter até 10 MB. Reduza o arquivo e envie de novo.')).toBeInTheDocument()
    escolherArquivo(pdf())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/Arquivo escolhido: cct-2026\.pdf/)).toBeInTheDocument()
  })

  it('no celular, os botões e o "x" têm 44 px de toque; no computador, 36 px (SR-202)', () => {
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    for (const nome of ['Escolher o PDF', 'Cancelar', 'Criar documento']) {
      expect(screen.getByRole('button', { name: nome })).toHaveClass('h-11', 'md:h-9')
    }
    expect(screen.getByRole('dialog')).toHaveClass('max-md:[&>[data-slot=dialog-close]]:after:-inset-[7px]')
  })
})

describe('DocumentDialog: salvar', () => {
  it('novo com PDF e "Mostrar no site": cria, envia o PDF e só então publica', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockResolvedValue(doc({ status: 'DRAFT', file: COM_PDF }))
    updateDoc.mockResolvedValue(doc({ status: 'PUBLISHED', isPublished: true, file: COM_PDF }))
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '  Convenção   coletiva 2026/2027 ' } })
    fireEvent.change(screen.getByLabelText('Nº de registro'), { target: { value: 'MR000001/2026' } })
    const file = pdf()
    escolherArquivo(file)
    fireEvent.click(screen.getByLabelText('Mostrar no site'))
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(createDoc).toHaveBeenCalledWith({
      category: 'CONVENCOES', title: 'Convenção coletiva 2026/2027', registrationNumber: 'MR000001/2026',
    })
    expect(uploadDoc).toHaveBeenCalledWith({ id: 'd1', file })
    expect(updateDoc).toHaveBeenCalledWith({ id: 'd1', body: { isPublished: true } })
    const ordem = [createDoc, uploadDoc, updateDoc].map(fn => fn.mock.invocationCallOrder[0])
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
    expect(toast.success).toHaveBeenCalledWith('"Convenção coletiva 2026/2027" está no site.')
  })

  it('novo com PDF, desligado: cria como rascunho e não publica', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockResolvedValue(doc({ status: 'DRAFT', file: COM_PDF }))
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
    escolherArquivo(pdf())
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(updateDoc).not.toHaveBeenCalled()
    expect(toast.success).toHaveBeenCalledWith(
      'Documento "Convenção coletiva 2026/2027" criado como rascunho. Confira o PDF e publique no site.')
  })

  it('novo sem PDF: diz para enviar o PDF', async () => {
    createDoc.mockResolvedValue(doc())
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toast.success).toHaveBeenCalledWith(
      'Documento "Convenção coletiva 2026/2027" criado sem PDF. Envie o PDF para poder publicar.')
  })

  it('quem não publica (só CREATE_BANNER) lê quem confere e publica, com PDF e sem (SR-202)', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockResolvedValue(doc({ status: 'DRAFT', file: COM_PDF }))
    const criar = async (comPdf: boolean) => {
      const { unmount } = render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" canPublish={false} onClose={onClose} />)
      fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
      if (comPdf) escolherArquivo(pdf())
      fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(comPdf ? 1 : 2))
      unmount()
    }
    await criar(true)
    await criar(false)
    expect(toast.success.mock.calls.map(([texto]) => texto as string)).toEqual([
      'Documento "Convenção coletiva 2026/2027" criado como rascunho. Quem tem a permissão de editar banners confere o PDF e publica.',
      'Documento "Convenção coletiva 2026/2027" criado sem PDF. Depois de enviar o PDF, quem tem a permissão de editar banners confere e publica.',
    ])
    expect(updateDoc).not.toHaveBeenCalled()
  })

  it('o PDF falhou: diz que ficou "Sem PDF", não fecha, e salvar de novo manda só o PDF', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockRejectedValueOnce(new ApiError(400, 'O arquivo não é um PDF. Envie o documento em PDF.'))
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
    escolherArquivo(pdf())
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    expect(await screen.findByText(
      'O documento foi salvo, mas o PDF não foi enviado: O arquivo não é um PDF. Envie o documento em PDF. Ele fica como "Sem PDF" até o envio dar certo.',
    )).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    uploadDoc.mockResolvedValue(doc({ status: 'DRAFT', file: COM_PDF }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(createDoc).toHaveBeenCalledTimes(1)
    // Sem PATCH: quem só tem CREATE_BANNER não edita, mas envia o primeiro PDF.
    expect(updateDoc).not.toHaveBeenCalled()
    expect(uploadDoc).toHaveBeenCalledTimes(2)
  })

  it('o PDF falhou e os campos mudaram: salvar de novo edita o documento criado, sem criar outro', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockRejectedValueOnce(new ApiError(400, 'Arquivo vazio.'))
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção 2026' } })
    escolherArquivo(pdf())
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    expect(await screen.findByText(/o PDF não foi enviado: Arquivo vazio\./)).toBeInTheDocument()

    updateDoc.mockResolvedValue(doc())
    uploadDoc.mockResolvedValue(doc({ status: 'DRAFT', file: COM_PDF }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(createDoc).toHaveBeenCalledTimes(1)
    expect(updateDoc).toHaveBeenCalledWith({ id: 'd1', body: expect.objectContaining({ title: 'Convenção coletiva 2026/2027' }) })
    expect(uploadDoc).toHaveBeenCalledTimes(2)
  })

  it('o PDF falhou, os campos mudaram e falta a permissão de editar: mostra o erro da API e não fecha', async () => {
    createDoc.mockResolvedValue(doc())
    uploadDoc.mockRejectedValueOnce(new ApiError(400, 'Arquivo vazio.'))
    render(<DocumentDialog doc={null} defaultCategory="CONVENCOES" canPublish={false} onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção 2026' } })
    escolherArquivo(pdf())
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    expect(await screen.findByText(/o PDF não foi enviado: Arquivo vazio\./)).toBeInTheDocument()

    updateDoc.mockRejectedValue(new ApiError(403, 'Forbidden'))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Convenção coletiva 2026/2027' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Você não tem permissão para esta ação.')).toBeInTheDocument()
    expect(createDoc).toHaveBeenCalledTimes(1)
    expect(uploadDoc).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('o erro da API ao criar aparece como veio', async () => {
    createDoc.mockRejectedValue(new ApiError(400, 'O site aceita até 200 documentos.'))
    render(<DocumentDialog doc={null} defaultCategory="ESTATUTO" onClose={onClose} />)
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Estatuto social' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar documento' }))
    expect(await screen.findByText('O site aceita até 200 documentos.')).toBeInTheDocument()
    expect(uploadDoc).not.toHaveBeenCalled()
  })

  it('editar: PATCH com tudo; trocar de categoria limpa com null o que ela não mostra; publicar vai junto quando já tem PDF', async () => {
    updateDoc.mockResolvedValue(doc({ category: 'ESTATUTO', isPublished: true, status: 'PUBLISHED', file: COM_PDF }))
    render(<DocumentDialog doc={doc({ status: 'DRAFT', file: COM_PDF })} defaultCategory="CONVENCOES" onClose={onClose} />)
    expect(screen.getByText('Arquivo atual: cct.pdf · 1,2 MB')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'ESTATUTO' } })
    fireEvent.click(screen.getByLabelText('Mostrar no site'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(updateDoc).toHaveBeenCalledTimes(1)
    expect(updateDoc).toHaveBeenCalledWith({
      id: 'd1',
      body: {
        category: 'ESTATUTO', title: 'Convenção coletiva 2026/2027', description: null, validFrom: '2026-05-01',
        validUntil: null, registrationNumber: null, protocolDate: null, isPublished: true,
      },
    })
    expect(uploadDoc).not.toHaveBeenCalled()
  })

  it('editar um publicado e desligar: vira rascunho no mesmo PATCH', async () => {
    updateDoc.mockResolvedValue(doc({ isPublished: false, status: 'DRAFT', file: COM_PDF }))
    render(<DocumentDialog doc={doc({ isPublished: true, status: 'PUBLISHED', file: COM_PDF })} defaultCategory="CONVENCOES" onClose={onClose} />)
    expect(screen.getByText('Desligada, o documento vira rascunho e sai do site.')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Mostrar no site'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(updateDoc).toHaveBeenCalledWith({ id: 'd1', body: expect.objectContaining({ isPublished: false }) })
    expect(toast.success).toHaveBeenCalledWith('"Convenção coletiva 2026/2027" virou rascunho e saiu do site.')
  })

  it('trocar o PDF de um publicado que falha: o PDF antigo continua', async () => {
    updateDoc.mockResolvedValue(doc({ isPublished: true, status: 'PUBLISHED', file: COM_PDF }))
    uploadDoc.mockRejectedValue(new ApiError(409, 'O espaço dos documentos do site acabou (200 MB). Exclua um documento antigo ou reduza o PDF.'))
    render(<DocumentDialog doc={doc({ isPublished: true, status: 'PUBLISHED', file: COM_PDF })} defaultCategory="CONVENCOES" onClose={onClose} />)
    escolherArquivo(pdf())
    expect(screen.getByText(/Novo arquivo: cct-2026\.pdf/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText(
      'O PDF não foi trocado: O espaço dos documentos do site acabou (200 MB). Exclua um documento antigo ou reduza o PDF.',
    )).toBeInTheDocument()
    // O PATCH não leva isPublished: o documento já está publicado e continua.
    expect(updateDoc.mock.calls[0][0].body).not.toHaveProperty('isPublished')
  })
})
