import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Course } from '@/@types/course'

// O botão "Cartaz" da janela do curso (SR-196). A biblioteca de PDF só carrega no clique;
// aqui ela é trocada para não gerar PDF de verdade.
const downloadCartazPdf = vi.fn()
vi.mock('@/lib/cartaz-pdf', () => ({ downloadCartazPdf: (...args: unknown[]) => downloadCartazPdf(...args) }))
const toastError = vi.fn()
const toastWarning = vi.fn()
vi.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
  },
}))
const apiFetch = vi.fn()
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}))
// O endereço e o telefone do Sindicato (Configurações) que vão no rodapé do cartaz.
const ORG = { street: 'Rua das Flores, 80', district: 'Centro', city: 'Terra Roxa', state: 'PR', zip: '85990-000', phone: '(44) 3645-2199' }
vi.mock('@/hooks/useSiteSettings', async importOriginal => ({
  ...(await importOriginal<typeof import('@/hooks/useSiteSettings')>()),
  useOrgInfo: () => ORG,
}))

const { CartazButton } = await import('@/components/courses/CartazButton')

const curso = { id: 'c1', title: 'Liderança Rural', coverImage: 'https://exemplo.test/capa.jpg' } as Course

beforeEach(() => {
  downloadCartazPdf.mockReset()
  toastError.mockReset()
  toastWarning.mockReset()
  apiFetch.mockReset()
})

describe('CartazButton', () => {
  it('gera o cartaz com o curso, os dados do Sindicato e o endereço do site, sem passar pela auditoria', async () => {
    downloadCartazPdf.mockResolvedValue({ faltouCapa: false })
    render(<CartazButton course={curso} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cartaz' }))
    await waitFor(() => expect(downloadCartazPdf).toHaveBeenCalledTimes(1))
    expect(downloadCartazPdf).toHaveBeenCalledWith(curso, expect.objectContaining(ORG), `${window.location.host}/cursos`)
    // Sem dado de inscrito: nenhuma linha na auditoria.
    expect(apiFetch).not.toHaveBeenCalled()
    expect(toastWarning).not.toHaveBeenCalled()
  })

  it('se a capa não carregar, o cartaz sai e a pessoa é avisada (SR-202)', async () => {
    downloadCartazPdf.mockResolvedValue({ faltouCapa: true })
    render(<CartazButton course={curso} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cartaz' }))
    await waitFor(() => expect(toastWarning).toHaveBeenCalledWith(
      'O cartaz saiu sem a capa: a imagem não carregou.', { duration: 12000 }))
    expect(toastError).not.toHaveBeenCalled()
  })

  it('enquanto o curso não carregou, o botão fica desligado', () => {
    render(<CartazButton course={null} />)
    expect(screen.getByRole('button', { name: 'Cartaz' })).toBeDisabled()
  })

  it('no celular, 44 px de toque pelo ::after, sem mudar a altura do botão (SR-202)', () => {
    render(<CartazButton course={curso} />)
    expect(screen.getByRole('button', { name: 'Cartaz' })).toHaveClass('relative', 'h-9', 'max-md:after:absolute', 'max-md:after:-inset-y-[5px]')
  })

  it('se o PDF falhar, a mensagem aparece', async () => {
    downloadCartazPdf.mockRejectedValue(new Error('falhou'))
    render(<CartazButton course={curso} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cartaz' }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Erro ao gerar o cartaz.'))
  })
})
