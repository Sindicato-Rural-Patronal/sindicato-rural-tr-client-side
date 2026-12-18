import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router'
import '@/i18n'

// O "?" de Configurações acompanha a aba: na Diretoria abre o artigo dela; nas outras, o
// artigo geral (SR-202). A tela de verdade num roteador pequeno, com os painéis vazios.

vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: () => true, isLoading: false, isError: false }),
}))
vi.mock('@/components/site-config/OrgInfoPanel', () => ({ OrgInfoPanel: () => null }))
vi.mock('@/components/site-config/SocialLinksPanel', () => ({ SocialLinksPanel: () => null }))
vi.mock('@/components/site-config/GalleriesPanel', () => ({ GalleriesPanel: () => null }))
vi.mock('@/components/site-config/PartnersPanel', () => ({ PartnersPanel: () => null }))
vi.mock('@/components/site-config/PublicContactsPanel', () => ({ PublicContactsPanel: () => null }))
vi.mock('@/components/site-config/BoardPanel', () => ({ BoardPanel: () => null }))
vi.mock('@/components/site-config/RoomsPanel', () => ({ RoomsPanel: () => null }))

// O roteador volta a página ao topo a cada troca de aba; o jsdom não tem scrollTo.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo

const { Route } = await import('@/routes/_admin/admin/configuracoes')

const GERAL = { nome: 'Ajuda sobre Configurações do site', href: '/admin/ajuda?topico=configuracoes' }
const DIRETORIA = { nome: 'Ajuda sobre Diretoria', href: '/admin/ajuda?topico=diretoria' }

async function abrir(url: string) {
  const root = createRootRoute({ component: () => <Outlet /> })
  // O mesmo que o routeTree.gen.ts faz, sem o layout do painel (que pede login).
  const tela = Route.update({ path: '/admin/configuracoes', getParentRoute: () => root } as unknown as Parameters<typeof Route.update>[0])
  const router = createRouter({
    routeTree: root.addChildren([tela as never]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  // Espera o componente da rota, que o autoCodeSplitting carrega à parte.
  await router.load()
  render(<RouterProvider router={router as never} />)
}

describe('Configurações: o "?" da aba', () => {
  it('na Diretoria, abre o artigo "Diretoria"', async () => {
    await abrir('/admin/configuracoes?tab=diretoria')
    const link = await screen.findByRole('link', { name: DIRETORIA.nome })
    expect(link).toHaveAttribute('href', DIRETORIA.href)
    expect(screen.queryByRole('link', { name: GERAL.nome })).not.toBeInTheDocument()
  })

  it('nas outras abas, o artigo geral; trocar de aba troca o "?"', { timeout: 15_000 }, async () => {
    await abrir('/admin/configuracoes')
    for (const aba of ['Redes sociais', 'Galerias', 'Parceiros', 'Contatos públicos', 'Salas', 'Dados do sindicato']) {
      await userEvent.click(await screen.findByRole('tab', { name: aba }))
      expect(await screen.findByRole('link', { name: GERAL.nome })).toHaveAttribute('href', GERAL.href)
    }
    await userEvent.click(screen.getByRole('tab', { name: 'Diretoria' }))
    expect(await screen.findByRole('link', { name: DIRETORIA.nome })).toHaveAttribute('href', DIRETORIA.href)
    expect(screen.queryByRole('link', { name: GERAL.nome })).not.toBeInTheDocument()
  })
})
