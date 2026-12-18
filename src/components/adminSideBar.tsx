import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import * as React from 'react'
import { BookOpen, FileText, HeartHandshake, HeartPulse, HelpCircle, Images, LayoutDashboard, Mail, Newspaper, ScrollText, Search, Settings, TrendingUp, Users, Wallet } from 'lucide-react'
import { Link, useRouterState } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { NavUser } from '@/components/nav-user'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { useMe, useContactMessages } from '@/hooks/useAdmin'
import { openCommandPalette } from '@/lib/command-palette'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup,
  SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuBadge,
  useSidebar,
} from '@/components/ui/sidebar'

type NavItem = { title: string; url: string; icon: LucideIcon; perm: string | string[] | null }
type NavSection = { label: string; pinned?: boolean; items: NavItem[] }

export function AdminSideBar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { location } = useRouterState()
  const { t } = useTranslation()
  const { isMobile, setOpenMobile } = useSidebar()
  const { data: me, isLoading: loadingMe } = useMe()
  const perms = me?.permissions ?? null

  function can(perm: string) {
    if (loadingMe || !perms) return true // ainda carregando → mostra tudo
    return perms.includes(perm)
  }

  // Contagem global de mensagens de contato não lidas (badge na sidebar). Só
  // pergunta com a permissão confirmada: sem READ_CONTACT a API responde 403.
  const { data: unreadData } = useContactMessages(
    { page: 1, limit: 1, read: false },
    { refetchInterval: 60_000, enabled: !loadingMe && !!perms && perms.includes('READ_CONTACT') },
  )
  const unread = unreadData?.total ?? 0

  function openSearch() {
    // No celular a barra lateral cobre a tela: fecha antes de abrir a busca.
    if (isMobile) setOpenMobile(false)
    openCommandPalette()
  }

  const user = {
    name: me?.name ?? me?.username ?? 'Administrador',
    email: '',
    avatar: me?.avatar ?? '',
  }

  const navSections: NavSection[] = [
    {
      label: t('admin.sidebar.main'),
      items: [
        { title: t('admin.sidebar.dashboard'), url: '/admin/dashboard', icon: LayoutDashboard, perm: null },
      ],
    },
    {
      label: t('admin.sidebar.management'),
      items: [
        { title: t('admin.sidebar.courses'), url: '/admin/cursos', icon: BookOpen, perm: 'READ_COURSE' },
        { title: t('admin.sidebar.news'), url: '/admin/noticias', icon: Newspaper, perm: 'READ_NEWS' },
        { title: t('admin.sidebar.users'), url: '/admin/usuarios', icon: Users, perm: 'READ_USER' },
        { title: t('admin.sidebar.unimed'), url: '/admin/unimed', icon: HeartPulse, perm: 'READ_USER' },
        { title: t('admin.sidebar.banners'), url: '/admin/banners', icon: Images, perm: 'READ_BANNER' },
        { title: t('admin.sidebar.quotes'), url: '/admin/cotacoes', icon: TrendingUp, perm: 'READ_MARKET_QUOTE' },
        { title: t('admin.sidebar.convenios'), url: '/admin/convenios', icon: HeartHandshake, perm: 'READ_CONVENIO' },
        // Os PDFs da página /documentos (decisão 012): as permissões de banner.
        { title: t('admin.sidebar.documents'), url: '/admin/documentos', icon: FileText, perm: 'READ_BANNER' },
        { title: t('admin.sidebar.messages'), url: '/admin/mensagens', icon: Mail, perm: 'READ_CONTACT' },
        { title: t('admin.sidebar.audit'), url: '/admin/auditoria', icon: ScrollText, perm: 'READ_AUDIT' },
      ],
    },
    {
      label: t('admin.sidebar.finance'),
      items: [
        { title: t('admin.sidebar.finance'), url: '/admin/financeiro', icon: Wallet, perm: 'READ_FINANCE' },
      ],
    },
    {
      label: t('admin.sidebar.settings'),
      pinned: true,
      items: [
        { title: t('admin.sidebar.settings'), url: '/admin/configuracoes', icon: Settings, perm: ['READ_BANNER', 'READ_USER'] },
      ],
    },
    {
      // Documentação interna do painel: aberta a qualquer administrador.
      label: t('admin.sidebar.support'),
      pinned: true,
      items: [
        { title: t('admin.sidebar.help'), url: '/admin/ajuda', icon: HelpCircle, perm: null },
      ],
    },
  ]

  const allowed = (item: NavItem) =>
    !item.perm || (Array.isArray(item.perm) ? item.perm.some(can) : can(item.perm))

  function renderItem(item: NavItem) {
    const active = location.pathname.startsWith(item.url)
    return (
      <SidebarMenuItem key={item.title}>
        {/* 36 px; o ativo tem o fundo um tom acima, a linha fina e o ícone verde (ui/sidebar). */}
        <SidebarMenuButton
          isActive={active}
          tooltip={item.title}
          asChild
        >
          {/* Na gaveta (abaixo de lg) escolher uma tela fecha o menu. */}
          <Link to={item.url as never} onClick={() => { if (isMobile) setOpenMobile(false) }}>
            <item.icon className="size-4" />
            <span>{item.title}</span>
          </Link>
        </SidebarMenuButton>
        {item.url === '/admin/mensagens' && unread > 0 && (
          <SidebarMenuBadge className="bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground">
            {unread > 99 ? '99+' : unread}
          </SidebarMenuBadge>
        )}
      </SidebarMenuItem>
    )
  }

  // Na gaveta (celular/tablet) a lista é longa e rola; Configurações e Ajuda saem dela e
  // ficam fixas no rodapé, sempre à vista (também em 360x640). No menu fixo (lg em diante)
  // continuam na lista, como sempre.
  const pinnedSections = isMobile ? navSections.filter(sec => sec.pinned) : []
  // Seção sem nenhum item permitido não mostra nem o título (enquanto as permissões
  // carregam ou falham, `can` libera tudo e o menu aparece completo).
  const listSections = navSections
    .filter(sec => !pinnedSections.includes(sec))
    .filter(sec => sec.items.some(allowed))
  const pinnedItems = pinnedSections.flatMap(sec => sec.items).filter(allowed)

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="border-b border-sidebar-border">
        <SidebarMenu>
          {/* Sino ao lado do logo; com a barra recolhida (só ícones) fica embaixo dele. */}
          <SidebarMenuItem className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
            <SidebarMenuButton size="lg" asChild className="min-w-0 flex-1">
              <Link to="/admin/dashboard" onClick={() => { if (isMobile) setOpenMobile(false) }}>
                <img
                  src="/favicon.ico"
                  alt="Sindicato Rural"
                  className="size-8 rounded object-contain shrink-0"
                />
                <div className="grid flex-1 gap-0.5 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Sindicato Rural</span>
                  <span className="truncate text-xs text-muted-foreground">Terra Roxa – PR</span>
                </div>
              </Link>
            </SidebarMenuButton>
            {/* No celular o sino fica no topo da tela (_admin.tsx), não dentro da barra. */}
            {!isMobile && (
              <NotificationBell side="right" align="start" className="group-data-[collapsible=icon]:size-8" />
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* Itens de 36 px com 2 px entre eles e as seções separadas só pelo espaço (12 px) e pelo
          rótulo: no celular (390x844) a gaveta mostra até o Financeiro inteiro, sem rolar. */}
      <SidebarContent className="p-2">
        {/* Busca de telas (mesma paleta do Ctrl+K). */}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={openSearch}
              tooltip={`${t('admin.sidebar.search')} (Ctrl+K)`}
              className="border border-sidebar-border bg-card text-muted-foreground hover:bg-card hover:text-foreground dark:bg-sidebar-accent/60"
            >
              <Search className="size-4" />
              <span>{t('admin.sidebar.search')}</span>
              <kbd className="ml-auto hidden rounded-sm border border-sidebar-border px-1.5 text-xs text-faint-foreground md:inline group-data-[collapsible=icon]:hidden">
                Ctrl K
              </kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {listSections.map(section => (
          <SidebarGroup key={section.label} className="p-0 pt-3">
            <SidebarGroupLabel className="mb-0.5">{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.filter(allowed).map(renderItem)}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      {/* Na gaveta (celular/tablet) a lista rola por baixo do rodapé: a borda com sombra avisa que há mais itens. */}
      <SidebarFooter className={cn('gap-2', isMobile && 'border-t border-sidebar-border shadow-[0_-8px_8px_-8px_rgba(0,0,0,0.2)]')}>
        {pinnedItems.length > 0 && (
          <SidebarMenu>{pinnedItems.map(renderItem)}</SidebarMenu>
        )}
        {/* O tema fica em Minha conta → Preferências. */}
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}
