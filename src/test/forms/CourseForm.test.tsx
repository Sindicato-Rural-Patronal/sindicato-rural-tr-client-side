import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'admin.courses.form.title': 'Título',
        'admin.courses.form.startDate': 'Data início *',
        'admin.courses.form.endDate': 'Data término *',
        'admin.courses.form.status': 'Status',
        'admin.courses.form.statusDraft': 'Rascunho',
        'admin.courses.form.statusPrivate': 'Privado',
        'admin.courses.form.statusPublic': 'Público',
        'admin.courses.form.room': 'Sala',
        'admin.courses.form.selectRoom': 'Selecionar sala',
        'admin.courses.form.eventNumber': 'Nº Evento',
        'admin.courses.form.price': 'Preço',
        'admin.courses.form.workload': 'Carga horária',
        'admin.courses.form.minStudents': 'Mín. alunos',
        'admin.courses.form.observations': 'Observações',
        'admin.courses.form.regDeadlineDate': 'Prazo inscrições',
        'admin.courses.form.fullDescription': 'Descrição completa',
        'admin.courses.form.create': 'Criar',
        'admin.courses.form.save': 'Salvar',
        'admin.courses.form.creating': 'Criando...',
        'admin.courses.form.saving': 'Salvando...',
        'admin.courses.newCourse': 'Novo Curso',
        'admin.courses.editCourse': 'Editar Curso',
        'admin.courses.tabs.info': 'Informações',
        'admin.courses.tabs.description': 'Descrição',
        'admin.courses.tabs.images': 'Imagens',
        'admin.courses.bannerUpload': 'Upload Banner',
        'admin.courses.galleryUpload': 'Adicionar foto',
        'admin.courses.galleryEmpty': 'Sem fotos',
        'common.cancel': 'Cancelar',
        'common.loading': 'Carregando...',
        'validation.roomRequired': 'Sala obrigatória',
      }
      return map[key] ?? key
    },
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}))

vi.mock('@/hooks/useRooms', () => ({
  useRooms: () => ({ data: [{ id: 'room-1', name: 'Sala A', maxCapacity: 30 }], isLoading: false }),
  useCreateRoom: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

const createMutate = vi.hoisted(() => vi.fn())
const updateMutate = vi.hoisted(() => vi.fn())

vi.mock('@/hooks/useCourse', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCourse')>()
  return {
    ...actual,
    useAdminCourses: () => ({ data: [], isLoading: false, isError: false }),
    useAdminCourse: () => ({ data: null, isLoading: false }),
    useCreateCourse: () => ({ mutateAsync: createMutate, isPending: false }),
    useUpdateCourse: () => ({ mutateAsync: updateMutate, isPending: false }),
    useDeleteCourse: () => ({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false }),
    useUploadBanner: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useUploadGalleryPhoto: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useDeleteGalleryPhoto: () => ({ mutate: vi.fn(), isPending: false }),
  }
})

vi.mock('@/hooks/useAdmin', () => ({
  useCourseRegistrations: () => ({ data: [], isLoading: false }),
  useCancelRegistration: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: () => true, cannot: () => false, isLoading: false, perms: [] }),
}))

vi.mock('@uiw/react-md-editor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea data-testid="md-editor" value={value} onChange={e => onChange(e.target.value)} />
  ),
}))

vi.mock('@uiw/react-md-editor/markdown-editor.css', () => ({}))

// DatePicker real = Radix Popover + react-day-picker (portais/pointer capture, frágil
// no jsdom). O teste só precisa do valor "YYYY-MM-DD" chegando no form.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input type="date" data-testid="date-picker" value={value} onChange={e => onChange(e.target.value)} />
  ),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    createFileRoute: () => () => ({ component: () => null }),
    Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  }
})

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

async function renderCourseFormDialog(editing: null | object = null) {
  const { CourseFormDialog } = await import('@/components/courses/CourseFormDialog')
  render(
    <CourseFormDialog open editing={editing as never} onClose={vi.fn()} />,
    { wrapper }
  )
}

describe('CourseFormDialog — criação', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('renderiza título "Novo Curso"', async () => {
    await renderCourseFormDialog(null)
    expect(screen.getByText('Novo Curso')).toBeInTheDocument()
    // Saíram a sala e as datas do curso: a programação tem o lugar de cada horário.
    expect(screen.queryByText('Sala')).not.toBeInTheDocument()
    expect(screen.getByText('Programação')).toBeInTheDocument()
    expect(screen.getByText('1 dia · 0 h')).toBeInTheDocument()
  }, 15000)

  it('salvar sem a programação mostra o que falta e não chama a API', async () => {
    await renderCourseFormDialog(null)
    const criar = screen.getByRole('button', { name: 'Criar' })
    await waitFor(() => expect(criar).not.toBeDisabled())
    fireEvent.click(criar)
    expect(await screen.findAllByText('Escolha a data do primeiro dia.')).not.toHaveLength(0)
    expect(screen.getByText('No dia 1, preencha o início e o término do horário.')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  }, 15000)

  it('cria com a programação, a sala principal derivada e a carga horária da soma', async () => {
    createMutate.mockResolvedValue({ json: () => Promise.resolve({ id: 'novo' }) })
    const user = userEvent.setup()
    await renderCourseFormDialog(null)

    await user.type(screen.getByPlaceholderText(/Manejo/i), 'Curso de Soja')
    const [comecaEm] = screen.getAllByTestId('date-picker')
    fireEvent.change(comecaEm, { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '12:00' } })
    await user.selectOptions(screen.getByLabelText('Local'), 'room-1')

    // Vagas: vazio = capacidade da sala principal.
    expect(screen.getByLabelText('Vagas')).toHaveAttribute('placeholder', 'Vazio = capacidade da sala Sala A (30)')
    // Carga horária acompanha a soma.
    expect(screen.getByLabelText('Carga horária')).toHaveValue(4)

    await user.click(screen.getByRole('button', { name: /Copiar o último dia/ }))
    expect(screen.getByText('2 dias · 8 h')).toBeInTheDocument()
    expect(screen.getByLabelText('Carga horária')).toHaveValue(8)

    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(createMutate).toHaveBeenCalled())
    const body = createMutate.mock.calls[0][0]
    expect(body).toMatchObject({
      name: 'Curso de Soja',
      roomId: 'room-1',
      startTime: '2026-10-01T08:00:00.000Z',
      endTime: '2026-10-02T12:00:00.000Z',
      workloadHours: 8,
      schedule: [
        { startTime: '2026-10-01T08:00:00.000Z', endTime: '2026-10-01T12:00:00.000Z', roomId: 'room-1' },
        { startTime: '2026-10-02T08:00:00.000Z', endTime: '2026-10-02T12:00:00.000Z', roomId: 'room-1' },
      ],
    })
    expect(body).not.toHaveProperty('seats')
  }, 20000)

  it('curso todo em local externo: as vagas ficam obrigatórias', async () => {
    const user = userEvent.setup()
    await renderCourseFormDialog(null)
    const [comecaEm] = screen.getAllByTestId('date-picker')
    fireEvent.change(comecaEm, { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '12:00' } })
    await user.selectOptions(screen.getByLabelText('Local'), '__externo__')
    await user.type(screen.getByLabelText('Nome do local'), 'Sítio São João')
    expect(screen.getByText('Aparece no site do curso para quem vai se inscrever.')).toBeInTheDocument()
    expect(screen.getByLabelText('Vagas *')).toHaveAttribute('placeholder', 'Obrigatório: o curso não usa sala do Sindicato')

    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    expect(await screen.findAllByText('Informe o número de vagas: o curso não usa sala do Sindicato.')).not.toHaveLength(0)
    expect(createMutate).not.toHaveBeenCalled()
  }, 20000)

  it('conflito de sala: marca a linha e põe a frase da API numa caixa só, sem aviso flutuante', async () => {
    const { ApiError } = await import('@/lib/api')
    const fraseDaApi = 'No dia 01/10, das 08:00 às 12:00, a sala Sala A está ocupada: Reunião "Diretoria" (01/10, 10:00–11:00).'
    const marcaDaLinha = 'Sala Sala A ocupada: Reunião "Diretoria" (01/10, 10:00–11:00).'
    createMutate.mockRejectedValue(new ApiError(400, fraseDaApi, {
      conflicts: [{
        index: 0, startTime: '2026-10-01T08:00:00.000Z', endTime: '2026-10-01T12:00:00.000Z', roomId: 'room-1', roomName: 'Sala A',
        occupant: { kind: 'MEETING', id: 'b1', title: 'Diretoria', startTime: '2026-10-01T10:00:00.000Z', endTime: '2026-10-01T11:00:00.000Z' },
      }],
    }))
    const user = userEvent.setup()
    await renderCourseFormDialog(null)
    const [comecaEm] = screen.getAllByTestId('date-picker')
    fireEvent.change(comecaEm, { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '12:00' } })
    await user.selectOptions(screen.getByLabelText('Local'), 'room-1')
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))

    // Na linha, o que ocupa a sala; na caixa do formulário, a frase da API como veio.
    const linha = (await screen.findByText(marcaDaLinha)).closest('li')!
    expect(screen.getAllByText(fraseDaApi)).toHaveLength(1)
    expect(screen.getByText(fraseDaApi)).toHaveAttribute('role', 'alert')
    expect(toast.error).not.toHaveBeenCalled()

    // "Ver o horário" rola só a aba, até a linha ficar no meio, e põe o foco nela.
    // Aba de 400 px a partir do y 100, rolada 1200; a linha, de 100 px, está em y -500.
    const aba = screen.getByRole('tabpanel')
    let rolagem = 1200
    Object.defineProperty(aba, 'scrollTop', { configurable: true, get: () => rolagem, set: (v: number) => { rolagem = v } })
    vi.spyOn(aba, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 400 } as DOMRect)
    vi.spyOn(linha, 'getBoundingClientRect').mockReturnValue({ top: -500, height: 100 } as DOMRect)
    await user.click(screen.getByRole('button', { name: 'Ver o horário' }))
    expect(rolagem).toBe(1200 - 600 - 150)
    expect(linha).toHaveFocus()

    // Mexer na linha tira a marca e o "Ver o horário"; a caixa fica até salvar de novo.
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '10:00' } })
    expect(screen.queryByText(marcaDaLinha)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver o horário' })).not.toBeInTheDocument()
    expect(screen.getByText(fraseDaApi)).toBeInTheDocument()
  }, 20000)

  it('erro da API sem conflito de sala continua com o aviso flutuante', async () => {
    const { ApiError } = await import('@/lib/api')
    createMutate.mockRejectedValue(new ApiError(400, 'O prazo de inscrição precisa ser antes do início do curso.', {}))
    const user = userEvent.setup()
    await renderCourseFormDialog(null)
    const [comecaEm] = screen.getAllByTestId('date-picker')
    fireEvent.change(comecaEm, { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('Início'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('Término'), { target: { value: '12:00' } })
    await user.selectOptions(screen.getByLabelText('Local'), 'room-1')
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))

    expect(await screen.findByText('O prazo de inscrição precisa ser antes do início do curso.')).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalledWith('O prazo de inscrição precisa ser antes do início do curso.')
    expect(screen.queryByRole('button', { name: 'Ver o horário' })).not.toBeInTheDocument()
  }, 20000)
})

describe('CourseFormDialog — duplicar curso', () => {
  beforeEach(() => { vi.clearAllMocks() })

  const original = {
    id: 'course-1',
    status: 'PUBLIC',
    title: 'MANEJO DE PASTAGEM',
    description: 'Conteúdo',
    maxStudents: 30,
    minStudents: 5,
    enrolled: 10,
    preEnrolled: 0,
    waitlist: 0,
    coverImage: 'https://storage.example.com/banner.jpg',
    price: 0,
    startDate: '2026-08-10',
    endDate: '2026-08-12',
    startTime: '08:00',
    endTime: '17:00',
    workloadHours: 16,
    location: 'Sala A',
    instructorName: 'Fulano',
    registrationDeadline: '2026-08-05',
    observations: '',
    eventNumber: '261676',
    photoGallery: [],
    instructors: [
      { id: 'a1', userDataId: 'u1', title: 'AGRONOMO', category: null, name: 'Fulano', bio: null, avatar: null, linkedin: null, instagram: null, facebook: null },
      { id: 'a2', userDataId: 'u2', title: null, category: null, name: 'Beltrano', bio: null, avatar: null, linkedin: null, instagram: null, facebook: null },
    ],
  }

  it('abre preenchido, sem datas nem nº do evento, e pede a cópia da capa e dos instrutores marcados', async () => {
    createMutate.mockResolvedValue({ json: () => Promise.resolve({ id: 'new', coverCopied: true, instructorsCopied: 1 }) })
    const { CourseFormDialog } = await import('@/components/courses/CourseFormDialog')
    render(
      <CourseFormDialog open editing={null} duplicateOf={original as never} onClose={vi.fn()} />,
      { wrapper },
    )

    expect(screen.getByText('Duplicar curso')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Manejo/i)).toHaveValue('MANEJO DE PASTAGEM')
    expect(screen.getByPlaceholderText('Ex: 261676')).toHaveValue('')
    expect(screen.getByText(/Não aparece no site/)).toBeInTheDocument() // dica do status Rascunho

    // tira o Beltrano da cópia
    fireEvent.click(screen.getByRole('checkbox', { name: /Beltrano/ }))

    // Sem o "Começa em", salvar pede a data do primeiro dia.
    const btn = screen.getByRole('button', { name: 'Criar' })
    await waitFor(() => expect(btn).not.toBeDisabled())
    fireEvent.click(btn)
    expect(await screen.findAllByText('Escolha a data do primeiro dia.')).not.toHaveLength(0)
    expect(createMutate).not.toHaveBeenCalled()

    const [comecaEm] = screen.getAllByTestId('date-picker')
    fireEvent.change(comecaEm, { target: { value: '2026-10-01' } })
    fireEvent.click(btn)

    await waitFor(() => expect(createMutate).toHaveBeenCalled())
    const body = createMutate.mock.calls[0][0]
    expect(body).toMatchObject({
      name: 'MANEJO DE PASTAGEM',
      status: 'UNPUBLISHED',
      roomId: 'room-1',
      startTime: '2026-10-01T08:00:00.000Z',
      endTime: '2026-10-03T17:00:00.000Z',
      // a carga digitada (16) não bate com a soma (27): fica a corrigida à mão
      workloadHours: 16,
      minStudents: 5,
      copyCoverFromCourseId: 'course-1',
      copyInstructorsFromCourseId: 'course-1',
      instructorAssignmentIds: ['a1'],
    })
    expect(body.eventNumber).toBeUndefined()
    expect(body.registrationDeadline).toBeUndefined()
    // A API antiga não manda a programação: ela sai do bloco (3 dias, 08:00–17:00), sem ids.
    expect(body.schedule).toHaveLength(3)
    expect(body.schedule.every((s: { id?: string; roomId?: string }) => !s.id && s.roomId === 'room-1')).toBe(true)
  }, 15000)
})

describe('CourseFormDialog — edição: apagar campos', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateMutate.mockResolvedValue({})
  })

  const curso = {
    id: 'course-1',
    status: 'PUBLIC',
    title: 'MANEJO DE PASTAGEM',
    description: 'Conteúdo',
    maxStudents: 30,
    minStudents: 5,
    enrolled: 10,
    preEnrolled: 0,
    waitlist: 0,
    coverImage: null,
    price: 150,
    startDate: '2026-08-10',
    endDate: '2026-08-12',
    startTime: '08:00',
    endTime: '17:00',
    workloadHours: 16,
    location: 'Sala A',
    instructorName: null,
    registrationDeadline: '2026-08-05',
    registrationDeadlineTime: null,
    observations: 'Trazer bota',
    eventNumber: '261676',
    photoGallery: [],
    instructors: [],
  }

  async function abrirEdicao() {
    const { CourseFormDialog } = await import('@/components/courses/CourseFormDialog')
    render(<CourseFormDialog open editing={curso as never} onClose={vi.fn()} />, { wrapper })
  }

  // Backspace de verdade: o campo esvazia (value === '') e precisa continuar vazio.
  it('apagar Preço, Carga horária e Mín. alunos deixa o campo vazio e manda null no PATCH', async () => {
    const user = userEvent.setup()
    await abrirEdicao()

    const preco = screen.getByLabelText('Preço')
    const carga = screen.getByLabelText('Carga horária')
    const minimo = screen.getByLabelText('Mín. alunos')
    expect(preco).toHaveValue(150)
    expect(carga).toHaveValue(16)
    expect(minimo).toHaveValue(5)

    await user.clear(preco)
    await user.clear(carga)
    await user.clear(minimo)

    // o número anterior não volta
    expect(preco).toHaveValue(null)
    expect(carga).toHaveValue(null)
    expect(minimo).toHaveValue(null)

    const salvar = screen.getByRole('button', { name: 'Salvar' })
    await waitFor(() => expect(salvar).not.toBeDisabled())
    fireEvent.click(salvar)

    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    const body = updateMutate.mock.calls[0][0]
    expect(body.price).toBeNull()
    expect(body.workloadHours).toBeNull()
    expect(body.minStudents).toBeNull()
    expect(body.seats).toBeNull()
    expect(body.schedule).toHaveLength(3)
    // o que não foi apagado segue com o valor
    expect(body).toMatchObject({ eventNumber: '261676', observations: 'Trazer bota' })
  }, 20000)

  it('digitar 0 manda 0, não null', async () => {
    const user = userEvent.setup()
    await abrirEdicao()
    const preco = screen.getByLabelText('Preço')
    await user.clear(preco)
    await user.type(preco, '0')
    expect(preco).toHaveValue(0)

    const salvar = screen.getByRole('button', { name: 'Salvar' })
    await waitFor(() => expect(salvar).not.toBeDisabled())
    fireEvent.click(salvar)
    await waitFor(() => expect(updateMutate).toHaveBeenCalled())
    expect(updateMutate.mock.calls[0][0].price).toBe(0)
  }, 20000)
})
