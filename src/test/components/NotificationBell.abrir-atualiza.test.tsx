import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { NotificationsResponse } from '@/hooks/useNotifications'

// SR-209/SR-211: quem resolve em outra aba, em outro computador ou por outra pessoa abria o
// sino e via a pendência que já tinha sido resolvida, porque abrir o sino não perguntava de
// novo à API (só o ciclo de 60 s perguntava). Abrir o sino agora busca a lista de novo.

const refetch = vi.fn()
let mobile = false
let isFetching = false

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => mobile }))

const data: NotificationsResponse = {
  unreadCount: 0,
  pendingCount: 1,
  events: [],
  pending: [{ type: 'MEMBERSHIP_EXPIRING', title: 'Associações vencendo em 30 dias', body: 'JOAO', count: 1, link: '/admin/usuarios', severity: 'warning' }],
}

vi.mock('@/hooks/useNotifications', async importOriginal => ({
  ...(await importOriginal<typeof import('@/hooks/useNotifications')>()),
  // Como o React Query faz numa busca de novo: `isLoading` só na primeira carga.
  useNotifications: () => ({ data, isLoading: false, isError: false, isFetching, refetch }),
  useMarkNotificationsRead: () => ({ mutate: vi.fn() }),
}))

const { NotificationBell } = await import('@/components/notifications/NotificationBell')

beforeEach(() => {
  refetch.mockReset()
  isFetching = false
})

describe('abrir o sino busca a lista de novo', () => {
  it.each([
    ['no computador (popover)', false],
    ['no celular (painel lateral)', true],
  ])('%s', (_nome, celular) => {
    mobile = celular
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notificações/ }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('fechar não busca', () => {
    mobile = true
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notificações/ }))
    refetch.mockReset()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(refetch).not.toHaveBeenCalled()
  })

  it('enquanto busca, mostra o que já tem (sem voltar para o esqueleto)', () => {
    mobile = true
    isFetching = true
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notificações/ }))
    const panel = screen.getByRole('dialog')
    expect(within(panel).queryByLabelText('Carregando notificações')).not.toBeInTheDocument()
    expect(within(panel).getByText('Associações vencendo em 30 dias')).toBeInTheDocument()
  })
})
