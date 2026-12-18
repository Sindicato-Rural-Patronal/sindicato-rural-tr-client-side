import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { usePermissions } from '@/hooks/usePermissions'
import { apiErrorMessage, loadErrorMessage } from '@/lib/api-error-message'
import {
  useFinanceSummary, useFinanceCategories, useFinanceTransactions,
  useCreateFinanceTransaction, useUpdateFinanceTransaction, useDeleteFinanceTransaction,
  useCreateFinanceCategory, useUpdateFinanceCategory, useDeleteFinanceCategory,
  useFinanceAccounts, useCreateFinanceAccount, useUpdateFinanceAccount, useDeleteFinanceAccount,
  useCreateFinanceTransfer, fetchFinanceTransactionsForRange, useGenerateFinanceRecurrences,
  useUploadFinanceAttachment, useDeleteFinanceAttachment, openFinanceAttachment, financeExportFilters, lerSemTransferencias,
  useFinanceClosings, useFinanceNextNumber,
  type FinanceType, type FinanceCategory, type FinanceAccount, type FinanceTransaction, type TransactionFilters, type Empenho,
  type FinanceAttachment,
} from '@/hooks/useFinance'
import { centsToBRL, maskCNPJ, maskCPF, maskMoney, moneyToCents } from '@/utils/masks'
import { upperNoAccents } from '@/utils/text-format'
import { formatDateFromString } from '@/utils/format-data-from-string'
import { todayYmd, toYmd } from '@/utils/dates'
import {
  Wallet, Plus, Pencil, Trash2, Search,
  Tag, ArrowUpCircle, ArrowDownCircle, Paperclip, FileText, X,
  Landmark, ArrowLeftRight, FileDown, Receipt, ChevronDown, User, Repeat,
  Building2, HandCoins, Check,
} from 'lucide-react'
import { apiFetch, ApiError } from '@/lib/api'
import { useAdminUsers, type UserDataDetail } from '@/hooks/useAdmin'
import { useAdminCompanies, companyDisplayName, type CompanyDetail } from '@/hooks/useCompanies'
import { useOrgInfo } from '@/hooks/useSiteSettings'
import { ORG_CONTACT } from '@/lib/org-contact'
import { cn } from '@/lib/utils'
import { despesasDoRelatorio, fornecedorDoLancamento } from '@/lib/relatorio-empenho'
import { gerarRelatorioReceitas } from '@/lib/gerar-relatorio-receitas'
import { alvoDoLancamento } from '@/lib/recibo'
import { erroDoDocumento, periodoDoDocumento, registrarDocumento } from '@/lib/registrar-documento'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent, tabsWrapClass } from '@/components/ui/tabs'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { ConfirmCloseDialog } from '@/components/confirm-close-dialog'
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { NoPermission } from '@/components/NoPermission'
import { NativeSelect } from '@/components/ui/native-select'
import { Pagination } from '@/components/ui/pagination'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useCrudDialog } from '@/hooks/useCrudDialog'
import { RecurringTab } from '@/components/financeiro/RecurringTab'
import { ClosingTab } from '@/components/financeiro/ClosingTab'
import { PaymentMethodSelect } from '@/components/financeiro/PaymentMethodSelect'
import { PaymentMethodsTab } from '@/components/financeiro/PaymentMethodsTab'
import { useGerarRecibo } from '@/components/financeiro/use-gerar-recibo'
import { NumeroField } from '@/components/financeiro/NumeroField'
import { NumeroSaltoDialog } from '@/components/financeiro/NumeroSaltoDialog'
import { ClosedMonthBadge, ClosedMonthNotice } from '@/components/financeiro/ClosedMonth'
import { MonthlyChart } from '@/components/financeiro/MonthlyChart'
import { filtrosEmPalavras, type FiltrosDaVisao } from '@/components/export/report-builder'
import { textosDoFinanceiro } from '@/components/export/filter-texts'
import { useIsMobile } from '@/hooks/use-mobile'
import { useReportTemplates } from '@/hooks/useReportTemplates'
// Visões da lista (decisão 007, SR-150): a barra, o painel Colunas, a tabela com as colunas da visão e o Exportar da tela.
import { BarraDaVisao } from '@/components/visoes/BarraDaVisao'
import { PainelColunas } from '@/components/visoes/PainelColunas'
import { ExportarATela } from '@/components/visoes/ExportarATela'
import { CartoesDeLancamentos, TabelaDeLancamentos, type ColunaDaTela } from '@/components/visoes/TabelaDeLancamentos'
import { useVisaoDaLista, type MudancaDaLista } from '@/components/visoes/use-visao-da-lista'
import { filtrosDaVisaoEmPalavras, type FiltrosDaLista } from '@/components/visoes/visoes'
import { textoDosTotaisDosLancamentos } from '@/components/visoes/lancamentos'
import { MemberBadge } from '@/components/MemberBadge'
import { AjudaLink } from '@/components/ajuda/AjudaLink'
import { PageContainer, PageHeader } from '@/components/PageHeader'
import { FilterBar, FilterField } from '@/components/FilterBar'
import { RowActions, type RowAction } from '@/components/RowActions'
import { EmptyState } from '@/components/EmptyState'
import { SegmentedControl } from '@/components/SegmentedControl'
import { DatePicker } from '@/components/ui/date-picker'
import { RECIBO_TEXTOS, podeGerarRecibo } from '@/lib/recibo'
import {
  closedMonthForRow, closedMonthForTransaction, closedMonthForTransfer, closedMonthMessage,
  type ClosedMonth, type LockTarget,
} from '@/lib/finance-closed-month'
import {
  ehNumeroEmUso, escolherNumero, lerNumeroDigitado, numeroValido, prefixoDaExclusao, rotuloDoNumero, saltoDaSequencia,
  textoDaTransferencia, textoDoRegistro, type Salto,
} from '@/lib/finance-number'
import type { MemberFields } from '@/lib/membership'

type FinanceTab = 'dashboard' | 'lancamentos' | 'recorrentes' | 'categorias' | 'caixas' | 'formas' | 'fechamento'
type FinanceSearch = {
  tab: FinanceTab
  from?: string
  to?: string
  fType?: FinanceType
  cat?: string
  acc?: string
  /** Filtro por forma de pagamento (texto do lançamento). */
  pm?: string
  q?: string
  /** Ordem da lista: `number` = por Nº (o maior primeiro); sem ele, por data (o mais novo primeiro). */
  ord?: 'number'
  /** "Sem transferências entre caixas" (SR-136): na URL só existe quando marcado (`?semTransf=true`). */
  semTransf?: true
  page?: number
  /** A visão da lista de lançamentos (decisão 007): `padrao-tela`, `contabilidade`… ou `equipe:<id>`. */
  visao?: string
  /** As colunas, só quando diferem das da visão (chaves do catálogo, separadas por vírgula). */
  cols?: string
}
const TABS: FinanceTab[] = ['dashboard', 'lancamentos', 'recorrentes', 'categorias', 'caixas', 'formas', 'fechamento']
function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v : undefined
}
// Busca: um link escrito à mão com `?q=125` chega como número (o roteador lê JSON); a busca por Nº é só dígitos.
function searchText(v: unknown): string | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : str(v)
}

export const Route = createFileRoute('/_admin/admin/financeiro/')({
  // Estado da tela (aba + filtros dos lançamentos) vive na URL: sobrevive a
  // voltar/atualizar e pode ser compartilhado por link.
  validateSearch: (s: Record<string, unknown>): FinanceSearch => {
    const page = Number(s.page)
    return {
      tab: TABS.includes(s.tab as FinanceTab) ? (s.tab as FinanceTab) : 'dashboard',
      from: str(s.from),
      to: str(s.to),
      fType: s.fType === 'IN' || s.fType === 'OUT' ? s.fType : undefined,
      cat: str(s.cat),
      acc: str(s.acc),
      pm: str(s.pm),
      q: searchText(s.q),
      ord: s.ord === 'number' ? 'number' : undefined,
      semTransf: lerSemTransferencias(s.semTransf),
      page: Number.isFinite(page) && page > 1 ? page : undefined,
      visao: str(s.visao),
      cols: str(s.cols),
    }
  },
  component: RouteComponent,
})

function EmpInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input value={value} onChange={e => onChange(e.target.value)} />
    </div>
  )
}

// ── Helpers de data ──────────────────────────────────────────────────────────
type Preset = 'month' | 'year' | 'last12'
function presetRange(p: Preset): { from: string; to: string } {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const to = toYmd(now)
  if (p === 'month') return { from: toYmd(new Date(y, m, 1)), to }
  if (p === 'year') return { from: toYmd(new Date(y, 0, 1)), to }
  return { from: toYmd(new Date(y, m - 11, 1)), to }
}

function RouteComponent() {
  const { can, isLoading: permLoading } = usePermissions()
  const enabled = !permLoading && can('READ_FINANCE')
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  // Trocar filtro não é sair de tela: só virar de página leva de volta ao topo.
  const setSearch = (patch: Partial<FinanceSearch>) =>
    navigate({ search: prev => ({ ...prev, ...patch }), replace: true, resetScroll: 'page' in patch })

  // Lançamentos recorrentes: ao abrir a tela, o backend cria os que faltam até o
  // mês atual. É idempotente, então rodar de novo não duplica nada — mas basta
  // uma vez por visita, e só quem pode lançar dispara.
  const generateRecurrences = useGenerateFinanceRecurrences()
  const generated = useRef(false)
  const canCreateFinance = !permLoading && can('CREATE_FINANCE')
  const runGenerate = generateRecurrences.mutate
  useEffect(() => {
    if (!canCreateFinance || generated.current) return
    generated.current = true
    runGenerate(undefined, {
      onSuccess: r => {
        if (r.created > 0) {
          toast.success(
            r.created === 1
              ? '1 lançamento recorrente foi criado automaticamente.'
              : `${r.created} lançamentos recorrentes foram criados automaticamente.`,
          )
        }
      },
      // Falha silenciosa: a tela do Financeiro continua servindo normalmente.
      onError: () => {},
    })
  }, [canCreateFinance, runGenerate])

  if (!permLoading && !can('READ_FINANCE')) {
    return <NoPermission message="Você não tem permissão para ver o Financeiro." />
  }

  return (
    <PageContainer>
      <PageHeader
        title="Financeiro"
        description="Controle de entradas e saídas de caixa, com visão geral e categorização"
        help={<AjudaLink topico="financeiro" titulo="Financeiro" />}
      />

      {/* Entre a barra de abas e o conteúdo, só o gap do próprio Tabs (16 px). */}
      <Tabs value={search.tab} onValueChange={v => setSearch({ tab: v as FinanceTab })}>
        <TabsList className={tabsWrapClass}>
          <TabsTrigger value="dashboard">Visão geral</TabsTrigger>
          <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
          <TabsTrigger value="recorrentes">Recorrentes</TabsTrigger>
          <TabsTrigger value="categorias">Categorias</TabsTrigger>
          <TabsTrigger value="caixas">Caixas</TabsTrigger>
          <TabsTrigger value="formas">Formas de pagamento</TabsTrigger>
          <TabsTrigger value="fechamento">Fechamento</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <DashboardTab enabled={enabled} onDrill={patch => setSearch({ tab: 'lancamentos', page: undefined, cat: undefined, acc: undefined, pm: undefined, q: undefined, semTransf: undefined, ...patch })} />
        </TabsContent>
        <TabsContent value="lancamentos">
          <TransactionsTab enabled={enabled} search={search} setSearch={setSearch} canCreate={can('CREATE_FINANCE')} canUpdate={can('UPDATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
        <TabsContent value="recorrentes">
          <RecurringTab enabled={enabled} canCreate={can('CREATE_FINANCE')} canUpdate={can('UPDATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
        <TabsContent value="categorias">
          <CategoriesTab enabled={enabled} canCreate={can('CREATE_FINANCE')} canUpdate={can('UPDATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
        <TabsContent value="caixas">
          <AccountsTab enabled={enabled} canCreate={can('CREATE_FINANCE')} canUpdate={can('UPDATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
        <TabsContent value="formas">
          <PaymentMethodsTab enabled={enabled} canCreate={can('CREATE_FINANCE')} canUpdate={can('UPDATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
        <TabsContent value="fechamento">
          <ClosingTab enabled={enabled} canCreate={can('CREATE_FINANCE')} canDelete={can('DELETE_FINANCE')} />
        </TabsContent>
      </Tabs>
    </PageContainer>
  )
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
function DashboardTab({ enabled, onDrill }: {
  enabled: boolean
  onDrill: (patch: Partial<FinanceSearch>) => void
}) {
  const [preset, setPreset] = useState<Preset | 'custom'>('year')
  const [custom, setCustom] = useState({ from: presetRange('month').from, to: todayYmd() })
  const range = useMemo(
    () => (preset === 'custom' ? custom : presetRange(preset)),
    [preset, custom],
  )
  const { data, isLoading, isError, isFetching, refetch, error } = useFinanceSummary(range, { enabled })
  // Sem o resumo, os cartões mostravam R$ 0,00 — que parece resultado de verdade.
  const summaryFailed = isError && !data
  const [pdfBusy, setPdfBusy] = useState(false)
  const [empenhoBusy, setEmpenhoBusy] = useState(false)
  const [receitasBusy, setReceitasBusy] = useState(false)
  const org = useOrgInfo()

  const entidade = () => ({
    nome: 'SINDICATO RURAL DE TERRA ROXA / PR',
    cnpj: ORG_CONTACT.cnpj,
    endereco: org.street,
    cepCidade: `CEP: ${org.zip} / ${org.city.toUpperCase()} / ${org.state}`,
    telefone: org.phone,
    site: 'www.ruraltr.com.br',
  })

  /** "RECEITAS / RELATÓRIO": o espelho do de despesas, com as entradas por categoria (SR-140). */
  async function handleReceitasPdf() {
    setReceitasBusy(true)
    try {
      await gerarRelatorioReceitas(range, entidade())
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao gerar o relatório de receitas.'))
    } finally {
      setReceitasBusy(false)
    }
  }

  /** "DESPESAS / RELATÓRIO", no formato que o sindicato já usa em papel. */
  async function handleEmpenhoPdf() {
    setEmpenhoBusy(true)
    try {
      const [{ downloadRelatorioEmpenhoPdf }, txns] = await Promise.all([
        import('@/lib/relatorio-empenho-pdf'),
        fetchFinanceTransactionsForRange(range),
      ])
      // Na auditoria antes de gerar; se não registrar, o relatório não sai.
      await registrarDocumento('relatorio-despesas', {
        linhas: despesasDoRelatorio(txns).length,
        alvo: periodoDoDocumento(range.from, range.to),
        escopo: 'com filtros',
      })
      await downloadRelatorioEmpenhoPdf(txns, entidade(), range)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao gerar o relatório de despesas.'))
    } finally {
      setEmpenhoBusy(false)
    }
  }

  async function handlePdf() {
    if (!data) return
    setPdfBusy(true)
    try {
      // Carrega a lib de PDF (~1,4 MB) só no clique — fora do bundle da rota.
      const [{ downloadFinanceReportPdf }, txns] = await Promise.all([
        import('@/lib/finance-report-pdf'),
        fetchFinanceTransactionsForRange(range),
      ])
      // Os lançamentos que o relatório lista ("só nota" fica de fora, como no PDF).
      await registrarDocumento('financeiro', {
        linhas: txns.filter(t => t.type !== null).length,
        alvo: periodoDoDocumento(range.from, range.to),
        escopo: 'com filtros',
      })
      await downloadFinanceReportPdf(data, txns, range)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao gerar o PDF.'))
    } finally {
      setPdfBusy(false)
    }
  }

  const kpis = [
    { label: 'Saldo em caixa', value: data?.balanceAllTimeCents ?? 0, tone: 'neutral' as const, hint: 'Acumulado (todas as datas)', drill: undefined as Partial<FinanceSearch> | undefined },
    { label: 'Entradas', value: data?.periodInCents ?? 0, tone: 'in' as const, hint: 'No período', drill: { fType: 'IN' as FinanceType, from: range.from, to: range.to } },
    { label: 'Saídas', value: data?.periodOutCents ?? 0, tone: 'out' as const, hint: 'No período', drill: { fType: 'OUT' as FinanceType, from: range.from, to: range.to } },
    { label: 'Resultado', value: data?.periodResultCents ?? 0, tone: 'result' as const, hint: 'Entradas − saídas', drill: undefined as Partial<FinanceSearch> | undefined },
  ]

  // Data digitada fora de ordem: a outra ponta acompanha (o campo do sistema não tem min/max).
  function setCustomFrom(v: string) {
    if (!v) return
    setCustom(c => ({ from: v, to: v > c.to ? v : c.to }))
  }
  function setCustomTo(v: string) {
    if (!v) return
    setCustom(c => ({ from: v < c.from ? v : c.from, to: v }))
  }

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        actions={<>
          <Button variant="outline" disabled={empenhoBusy} onClick={() => void handleEmpenhoPdf()}>
            <Receipt className="size-4" /> {empenhoBusy ? 'Gerando...' : 'Relatório de despesas'}
          </Button>
          <Button variant="outline" disabled={receitasBusy} onClick={() => void handleReceitasPdf()}>
            <HandCoins className="size-4" /> {receitasBusy ? 'Gerando...' : 'Relatório de receitas'}
          </Button>
          <Button variant="outline" disabled={pdfBusy || isLoading || !data} onClick={handlePdf}>
            <FileDown className="size-4" /> {pdfBusy ? 'Gerando...' : 'Baixar PDF'}
          </Button>
        </>}
      >
        <FilterField label="Período">
          <SegmentedControl
            label="Período"
            value={preset}
            onChange={setPreset}
            options={[
              { value: 'month', label: 'Este mês' },
              { value: 'year', label: 'Este ano' },
              { value: 'last12', label: 'Últimos 12 meses' },
              { value: 'custom', label: 'Personalizado' },
            ]}
          />
        </FilterField>
        {preset === 'custom' && (
          <>
            <FilterField label="De" htmlFor="fin-periodo-de">
              <DatePicker id="fin-periodo-de" className="sm:w-40" value={custom.from} onChange={setCustomFrom} />
            </FilterField>
            <FilterField label="Até" htmlFor="fin-periodo-ate">
              <DatePicker id="fin-periodo-ate" className="sm:w-40" value={custom.to} onChange={setCustomTo} />
            </FilterField>
          </>
        )}
      </FilterBar>

      {summaryFailed ? (
        <LoadErrorRetry
          className="rounded-xl border border-border bg-card"
          message={loadErrorMessage(error, 'Não foi possível carregar o resumo financeiro.')}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : (<>
      {/* Cartões de número: rótulo, valor e o que ele significa. Sem ícone: o número é o dado. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(k => {
          const cls = cn(
            'flex flex-col gap-1 rounded-xl border border-border bg-card p-4 text-left',
            k.drill && 'transition-colors hover:bg-muted/50 focus-visible:bg-muted/50',
          )
          const inner = (
            <>
              <span className="text-sm text-muted-foreground">{k.label}</span>
              {isLoading ? (
                <Skeleton className="my-0.5 h-7 w-32" />
              ) : (
                // Quatro colunas só de xl em diante, com fonte menor até 2xl: valores de R$ 10 milhões não cabiam.
                <span className={cn(
                  'num text-2xl leading-8 font-semibold xl:text-xl 2xl:text-2xl',
                  k.tone === 'result' ? (k.value < 0 ? 'text-destructive' : 'text-success') : 'text-foreground',
                )}>
                  {centsToBRL(k.value)}
                </span>
              )}
              <span className="text-xs text-faint-foreground">{k.drill ? 'Ver lançamentos →' : k.hint}</span>
            </>
          )
          return k.drill ? (
            <button key={k.label} type="button" title="Ver lançamentos" onClick={() => onDrill(k.drill!)} className={cls}>{inner}</button>
          ) : (
            <div key={k.label} className={cls}>{inner}</div>
          )
        })}
      </div>

      {/* O gráfico é o bloco principal (2/3); ao lado, a lista das saídas, menor e de outro tipo. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section aria-labelledby="fin-grafico-titulo" className="rounded-xl border border-border bg-card p-4 sm:p-5 xl:col-span-2">
          {isLoading ? (
            <>
              <h3 id="fin-grafico-titulo" className="text-sm font-semibold text-foreground">Entradas × Saídas por mês</h3>
              <Skeleton className="mt-4 h-64 w-full" />
            </>
          ) : (
            <MonthlyChart titleId="fin-grafico-titulo" title="Entradas × Saídas por mês" data={data?.byMonth ?? []} />
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-foreground">Saídas por categoria</h3>
          {isLoading ? <Skeleton className="mt-4 h-56 w-full" /> : (
            <CategoryBreakdown items={(data?.byCategory ?? []).filter(c => c.type === 'OUT')} />
          )}
        </section>
      </div>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-foreground">Saldo por caixa</h3>
        {isLoading ? (
          <Skeleton className="mt-4 h-11 w-full" />
        ) : (data?.byAccount ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum caixa com movimento.</p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.byAccount ?? []).map(a => (
              <li key={a.accountId ?? 'none'} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <span className="inline-flex min-w-0 items-center gap-2 text-sm text-foreground">
                  <Landmark className="size-4 shrink-0" style={{ color: a.color }} aria-hidden />
                  <span className="truncate">{a.name}</span>
                </span>
                <span className={cn('num shrink-0 text-sm font-medium', a.balanceCents < 0 ? 'text-destructive' : 'text-foreground')}>
                  {centsToBRL(a.balanceCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </>)}
    </div>
  )
}

/**
 * Saídas por categoria: lista ordenada com barras finas de um tom só (o das saídas). A cor
 * de cada categoria, que vem do cadastro, fica só no ponto ao lado do nome.
 */
function CategoryBreakdown({ items }: { items: { categoryId: string | null; name: string; color: string; totalCents: number }[] }) {
  if (items.length === 0) {
    return <p className="py-16 text-center text-sm text-muted-foreground">Sem saídas no período.</p>
  }
  const total = items.reduce((s, c) => s + c.totalCents, 0)
  return (
    <ul className="mt-4 flex flex-col gap-3.5">
      {items.map(c => {
        const pct = total > 0 ? (c.totalCents / total) * 100 : 0
        return (
          <li key={c.categoryId ?? c.name} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2 text-foreground">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                <span className="truncate" title={c.name}>{c.name}</span>
              </span>
              <span className="num shrink-0 text-xs text-muted-foreground">
                {centsToBRL(c.totalCents)}<span className="text-faint-foreground"> · {pct.toFixed(0)}%</span>
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-chart-2" style={{ width: `${pct}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// ── Lançamentos ───────────────────────────────────────────────────────────────
// Campos da Nota de Empenho no formulário (tudo string; desconto é máscara R$).
type EmpForm = {
  numero: string; notaFiscal: string; nomeFantasia: string; razaoSocial: string
  cnpjCpf: string; inscricaoEstadual: string; endereco: string; bairro: string
  cep: string; cidade: string; uf: string; telefone: string; desconto: string
  banco: string; conta: string; agencia: string; cheque: string
  usuarioId?: string; usuarioNome?: string
  empresaId?: string; empresaNome?: string
}
const emptyEmp = (): EmpForm => ({
  numero: '', notaFiscal: '', nomeFantasia: '', razaoSocial: '', cnpjCpf: '', inscricaoEstadual: '',
  endereco: '', bairro: '', cep: '', cidade: '', uf: '', telefone: '', desconto: '',
  banco: '', conta: '', agencia: '', cheque: '',
})
function empFromData(e?: Empenho | null): EmpForm {
  return {
    ...emptyEmp(),
    numero: e?.numero ?? '', notaFiscal: e?.notaFiscal ?? '', nomeFantasia: e?.nomeFantasia ?? '',
    razaoSocial: e?.razaoSocial ?? '', cnpjCpf: e?.cnpjCpf ?? '', inscricaoEstadual: e?.inscricaoEstadual ?? '',
    endereco: e?.endereco ?? '', bairro: e?.bairro ?? '', cep: e?.cep ?? '', cidade: e?.cidade ?? '',
    uf: e?.uf ?? '', telefone: e?.telefone ?? '', desconto: e?.descontoCents ? maskMoney(String(e.descontoCents)) : '',
    banco: e?.banco ?? '', conta: e?.conta ?? '', agencia: e?.agencia ?? '', cheque: e?.cheque ?? '',
    usuarioId: e?.usuarioId,
    empresaId: e?.empresaId,
  }
}
function empToBody(f: EmpForm): Empenho | null {
  const descontoCents = moneyToCents(f.desconto)
  const b: Empenho = {}
  const s = (v: string) => (v.trim() ? v.trim() : undefined)
  b.numero = s(f.numero); b.notaFiscal = s(f.notaFiscal); b.nomeFantasia = s(f.nomeFantasia)
  b.razaoSocial = s(f.razaoSocial); b.cnpjCpf = s(f.cnpjCpf); b.inscricaoEstadual = s(f.inscricaoEstadual)
  b.endereco = s(f.endereco); b.bairro = s(f.bairro); b.cep = s(f.cep); b.cidade = s(f.cidade)
  b.uf = s(f.uf); b.telefone = s(f.telefone); b.banco = s(f.banco); b.conta = s(f.conta)
  b.agencia = s(f.agencia); b.cheque = s(f.cheque)
  if (descontoCents > 0) b.descontoCents = descontoCents
  if (f.usuarioId) b.usuarioId = f.usuarioId
  if (f.empresaId) b.empresaId = f.empresaId
  const hasAny = Object.values(b).some(v => v !== undefined)
  return hasAny ? b : null
}

// Mapeia um cadastro para os campos do fornecedor na nota. Só preenche o que o
// cadastro tem; banco/conta ficam manuais.
function empFromUser(u: UserDataDetail): Partial<EmpForm> {
  const addr = u.properties?.[0]?.address ?? u.address ?? null
  const endereco = [addr?.street, addr?.number].filter(Boolean).join(', ')
  return {
    usuarioId: u.id,
    usuarioNome: u.name,
    empresaId: undefined,
    empresaNome: undefined,
    razaoSocial: u.name ?? '',
    nomeFantasia: u.nickname ?? u.name ?? '',
    cnpjCpf: u.cpf ? maskCPF(u.cpf) : '',
    telefone: u.phone ?? '',
    endereco,
    bairro: addr?.neighborhood ?? '',
    cep: addr?.zipCode ?? '',
    cidade: addr?.city ?? '',
    uf: addr?.state ?? '',
  }
}

/**
 * O mesmo para uma EMPRESA. Antes da separação de pessoas e empresas a empresa
 * era um UserData com CNPJ e caía no `empFromUser`; desde então fornecedor
 * pessoa jurídica não tinha como ser vinculado à nota.
 */
function empFromCompany(c: CompanyDetail): Partial<EmpForm> {
  const addr = c.address ?? null
  const endereco = [addr?.street, addr?.number].filter(Boolean).join(', ')
  return {
    empresaId: c.id,
    empresaNome: companyDisplayName(c),
    usuarioId: undefined,
    usuarioNome: undefined,
    razaoSocial: c.name ?? '',
    nomeFantasia: c.tradeName ?? c.name ?? '',
    cnpjCpf: c.cnpj ? maskCNPJ(c.cnpj) : '',
    inscricaoEstadual: c.stateRegistration ?? '',
    telefone: c.phone ?? '',
    endereco,
    bairro: addr?.neighborhood ?? '',
    cep: addr?.zipCode ?? '',
    cidade: addr?.city ?? '',
    uf: addr?.state ?? '',
  }
}

// Busca um Usuário cadastrado e preenche os dados do fornecedor na nota.
// Quando já vinculado, mostra o vínculo com opção de desvincular.
/**
 * Vincula a nota a um cadastro — pessoa OU empresa. Duas abas em vez de uma
 * busca só porque pessoa e empresa são tabelas separadas desde set/2026, e
 * misturar os dois numa lista deixaria dúvida sobre o que foi escolhido.
 */
function VincularCadastro({ current, onPickUser, onPickCompany, onClear }: {
  current?: { id?: string; nome?: string; tipo: 'pessoa' | 'empresa' }
  onPickUser: (u: UserDataDetail) => void
  onPickCompany: (c: CompanyDetail) => void
  onClear: () => void
}) {
  const [aba, setAba] = useState<'pessoa' | 'empresa'>('pessoa')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const dq = useDebouncedValue(q, 300).trim()
  const buscando = dq.length >= 2

  const pessoas = useAdminUsers({ search: dq, limit: 6 }, { enabled: buscando && aba === 'pessoa' })
  const empresas = useAdminCompanies({ search: dq, limit: 6 }, { enabled: buscando && aba === 'empresa' })

  const isFetching = aba === 'pessoa' ? pessoas.isFetching : empresas.isFetching
  const buscaFalhou = aba === 'pessoa' ? pessoas.isError : empresas.isError
  const buscarDeNovo = () => void (aba === 'pessoa' ? pessoas.refetch() : empresas.refetch())
  // `pessoa` só na aba Pessoa: é o que liga o selo "Associado" ao lado do nome.
  const results: { id: string; nome: string; doc: string; pessoa?: MemberFields }[] = !buscando
    ? []
    : aba === 'pessoa'
      ? (pessoas.data?.data ?? []).map(u => ({ id: u.id, nome: u.name, doc: u.cpf ? maskCPF(u.cpf) : '', pessoa: u }))
      : (empresas.data?.data ?? []).map(c => ({
        id: c.id,
        nome: companyDisplayName(c),
        doc: c.cnpj ? maskCNPJ(c.cnpj) : '',
      }))

  async function pick(id: string) {
    setLoadingId(id)
    try {
      if (aba === 'pessoa') {
        onPickUser(await apiFetch(`/admin/users/${id}`).then(r => r.json()))
      } else {
        onPickCompany(await apiFetch(`/admin/companies/${id}`).then(r => r.json()))
      }
      setQ(''); setOpen(false)
    } catch {
      toast.error(aba === 'pessoa' ? 'Não foi possível carregar a pessoa.' : 'Não foi possível carregar a empresa.')
    } finally {
      setLoadingId(null)
    }
  }

  if (current?.id) {
    const Icone = current.tipo === 'empresa' ? Building2 : User
    return (
      // No celular, o "Desvincular" desce quando o nome não deixa lugar para ele.
      <div className="flex items-center justify-between rounded-lg border border-border bg-muted px-3 py-2 text-sm max-sm:flex-wrap">
        <span className="inline-flex min-w-0 items-center gap-2 text-muted-foreground">
          <Icone className="size-4 shrink-0" /> Vinculado a{' '}
          <strong className="text-foreground">
            {current.nome ?? (current.tipo === 'empresa' ? 'empresa cadastrada' : 'pessoa cadastrada')}
          </strong>
        </span>
        <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={onClear}>
          <X className="size-3.5" /> Desvincular
        </Button>
      </div>
    )
  }

  return (
    <div className="relative">
      <SegmentedControl
        label="Vincular a"
        className="mb-2"
        value={aba}
        onChange={valor => { setAba(valor); setQ(''); setOpen(false) }}
        options={[
          { value: 'pessoa', label: 'Pessoa', icon: User },
          { value: 'empresa', label: 'Empresa', icon: Building2 },
        ]}
      />
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={e => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={aba === 'pessoa' ? 'Buscar pessoa (nome, CPF)…' : 'Buscar empresa (nome, CNPJ)…'}
          className="pl-10 text-sm"
        />
      </div>
      {open && buscando && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-float">
          {isFetching && <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>}
          {!isFetching && buscaFalhou && (
            // mousedown não tira o foco do campo: a lista não fecha antes do clique.
            <div onMouseDown={e => e.preventDefault()}>
              <LoadErrorRetry variant="inline" className="px-3 py-2" message="Não foi possível buscar." onRetry={buscarDeNovo} />
            </div>
          )}
          {!isFetching && !buscaFalhou && results.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              {aba === 'pessoa' ? 'Nenhuma pessoa encontrada.' : 'Nenhuma empresa encontrada.'}
            </div>
          )}
          {results.map(item => (
            <button
              key={item.id}
              type="button"
              disabled={loadingId !== null}
              onMouseDown={e => e.preventDefault()}
              onClick={() => pick(item.id)}
              className="@container flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-50"
            >
              {/* Como no PersonPicker: o selo fica ao lado do nome quando a lista é larga e
                  desce para baixo dele numa lista estreita (celular), sem espremer o nome. */}
              <span className="flex min-w-0 flex-col items-start @sm:flex-row @sm:items-center @sm:gap-1.5">
                <span className="max-w-full truncate">{item.nome}</span>
                {item.pessoa && <MemberBadge person={item.pessoa} />}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{item.doc}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Totais de todos os lançamentos que batem com os filtros (todas as páginas),
// somados no backend — mesma regra do dashboard.
function FilteredTotals({ totals, loading }: {
  totals?: { incomeCents: number; expenseCents: number }
  loading: boolean
}) {
  const income = totals?.incomeCents ?? 0
  const expense = totals?.expenseCents ?? 0
  const balance = income - expense
  const items = [
    { label: 'Entradas', value: income, cls: 'text-success' },
    { label: 'Saídas', value: expense, cls: 'text-destructive' },
    { label: 'Saldo', value: balance, cls: balance < 0 ? 'text-destructive' : 'text-foreground' },
  ]
  return (
    <div className="flex flex-col gap-1.5">
      {/* Uma faixa só, dividida em três. No celular as três linhas ficam uma embaixo da outra
          (rótulo à esquerda, valor inteiro à direita): em três colunas o valor era cortado com "…". */}
      <dl className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {items.map(i => (
          <div key={i.label} className="flex min-w-0 flex-row items-baseline justify-between gap-3 px-4 py-2.5 sm:flex-col sm:items-stretch sm:justify-start sm:gap-0.5 sm:py-3">
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="min-w-0">
              {loading ? (
                <Skeleton className="h-6 w-24 max-w-full" />
              ) : (
                <span className={cn('num block text-base font-semibold sm:truncate sm:text-lg', i.cls)}>{centsToBRL(i.value)}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-faint-foreground">
        Soma de todos os lançamentos com os filtros acima, em todas as páginas. Saldo = entradas − saídas. Transferências entre caixas e "Só nota" não entram.
      </p>
    </div>
  )
}

// Botões Entrada / Saída / Só nota do formulário: o escolhido no tom do tipo, os outros neutros.
const TIPO_BOTAO = 'flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-2 text-sm sm:gap-2 sm:px-3 font-medium transition-colors'
const TIPO_BOTAO_INATIVO = 'border-input text-muted-foreground hover:bg-accent hover:text-foreground'

type TxForm = {
  /** Nº digitado (só dígitos). Vazio = automático (o POST não manda `number`). */
  number: string
  type: FinanceType | null
  amount: string
  date: string
  description: string
  method: string
  categoryId: string
  accountId: string
  notes: string
  empenho: EmpForm
}
const emptyTxForm = (): TxForm => ({
  number: '', type: 'OUT', amount: '', date: todayYmd(), description: '', method: '', categoryId: '', accountId: '', notes: '',
  empenho: emptyEmp(),
})

// Colunas da lista de lançamentos (tabela fixa, sem rolagem lateral). Descrição e
// Nome / Razão social dividem o que sobra; as outras têm largura própria e,
// conforme a tela, entram como coluna ou viram uma linha miúda embaixo da descrição
// (SO_ABAIXO_*, o contrário do COL_* da mesma coluna).
const COL_NUMERO = 'w-[64px]'
const COL_DATA = 'hidden lg:table-cell lg:w-[92px]'
const COL_VALOR = 'w-[144px]'
// RowActions: Editar e Repetir à vista e o resto (Nota, Recibo, Excluir) no "Mais": 3 x 32 px + o respiro da célula.
const COL_ACOES = 'w-[120px]'
const COL_NOME = 'hidden xl:table-cell'
const COL_CATEGORIA = 'hidden xl:table-cell xl:w-[150px]'
const COL_CAIXA = 'hidden 2xl:table-cell 2xl:w-[130px]'
const COL_METODO = 'hidden 2xl:table-cell 2xl:w-[110px]'
// Abaixo de lg a data também sai da coluna e vai para o topo da célula da descrição.
const SO_ABAIXO_DE_NOME = 'xl:hidden'
const SO_ABAIXO_DE_CATEGORIA = 'xl:hidden'
const SO_ABAIXO_DE_CAIXA = '2xl:hidden'
const SO_ABAIXO_DE_METODO = '2xl:hidden'

/** Ícone do tipo (entrada, saída, transferência, só nota): neutro, quem tem a cor é o valor. */
function TipoIcone({ t }: { t: Pick<FinanceTransaction, 'type' | 'transferId'> }) {
  const Icone = t.transferId ? ArrowLeftRight : t.type === 'IN' ? ArrowUpCircle : t.type === 'OUT' ? ArrowDownCircle : Receipt
  const nome = t.transferId ? 'Transferência' : t.type === 'IN' ? 'Entrada' : t.type === 'OUT' ? 'Saída' : 'Só nota'
  return <Icone className="mt-0.5 size-4 shrink-0 text-faint-foreground" aria-label={nome} />
}
const valorClasse = (t: Pick<FinanceTransaction, 'type'>) =>
  t.type === 'IN' ? 'text-success' : t.type === 'OUT' ? 'text-destructive' : 'text-muted-foreground'
const sinal = (t: Pick<FinanceTransaction, 'type'>) => (t.type === 'IN' ? '+ ' : t.type === 'OUT' ? '− ' : '')

/** Os filtros que uma visão liga (chaves da API) → a URL desta tela. Só as chaves que vierem. */
function urlDosFiltros(f: FiltrosDaLista): Partial<FinanceSearch> {
  const texto = (v: string | boolean | undefined) => (typeof v === 'string' && v ? v : undefined)
  const u: Partial<FinanceSearch> = {}
  if ('from' in f) u.from = texto(f.from)
  if ('to' in f) u.to = texto(f.to)
  if ('type' in f) u.fType = f.type === 'IN' || f.type === 'OUT' ? f.type : undefined
  if ('categoryId' in f) u.cat = texto(f.categoryId)
  if ('accountId' in f) u.acc = texto(f.accountId)
  if ('method' in f) u.pm = texto(f.method)
  if ('orderBy' in f) u.ord = f.orderBy === 'number' ? 'number' : undefined
  if ('excludeTransfers' in f) u.semTransf = f.excludeTransfers === true ? true : undefined
  return u
}

function TransactionsTab({ enabled, search, setSearch, canCreate, canUpdate, canDelete }: {
  enabled: boolean
  search: FinanceSearch
  setSearch: (patch: Partial<FinanceSearch>) => void
  canCreate: boolean; canUpdate: boolean; canDelete: boolean
}) {
  const page = search.page ?? 1
  const filters: TransactionFilters = useMemo(() => ({
    page, limit: 20,
    from: search.from, to: search.to,
    type: search.fType ?? '',
    categoryId: search.cat, accountId: search.acc, method: search.pm, search: search.q,
    orderBy: search.ord,
    excludeTransfers: search.semTransf,
  }), [page, search.from, search.to, search.fType, search.cat, search.acc, search.pm, search.q, search.ord, search.semTransf])
  const catsQuery = useFinanceCategories({ enabled })
  const accsQuery = useFinanceAccounts({ enabled })

  // ── Visão da lista (decisão 007, SR-150) ──
  // Os filtros da tela com as chaves da API: os que uma visão pode ligar, mais as datas.
  const telaDaVisao: FiltrosDaLista = useMemo(() => ({
    from: search.from, to: search.to, type: search.fType, categoryId: search.cat, accountId: search.acc,
    method: search.pm, orderBy: search.ord, excludeTransfers: search.semTransf,
  }), [search.from, search.to, search.fType, search.cat, search.acc, search.pm, search.ord, search.semTransf])
  // Visão da equipe que filtra por categoria ou caixa: confere se ainda existem (com as inativas).
  const modelosDaEquipe = useReportTemplates('finance-transactions', { enabled: false }).data
  const filtraPorId = !!modelosDaEquipe?.some(m => m.filters && ('categoryId' in m.filters || 'accountId' in m.filters))
  const categoriasComInativas = useFinanceCategories({ includeInactive: true, enabled: enabled && filtraPorId })
  const caixasComInativos = useFinanceAccounts({ includeInactive: true, enabled: enabled && filtraPorId })
  const todasAsCategorias = categoriasComInativas.data
  const todosOsCaixas = caixasComInativos.data
  const categoriasFalharam = categoriasComInativas.isError
  const caixasFalharam = caixasComInativos.isError
  // `undefined` = a lista ainda não chegou (a última visão espera por ela); se a lista
  // não carregou, não dá para conferir e o filtro fica (como antes).
  const existeNaLista = useCallback((chave: string, valor: string | boolean) => {
    if (chave === 'categoryId') return todasAsCategorias ? todasAsCategorias.some(c => c.id === valor) : categoriasFalharam || undefined
    if (chave === 'accountId') return todosOsCaixas ? todosOsCaixas.some(a => a.id === valor) : caixasFalharam || undefined
    return true
  }, [todasAsCategorias, todosOsCaixas, categoriasFalharam, caixasFalharam])
  const visao = useVisaoDaLista({
    dataset: 'finance-transactions',
    enabled,
    tela: telaDaVisao,
    url: { visao: search.visao, cols: search.cols },
    mudar: (m: MudancaDaLista) => setSearch({
      // Volta à página 1 (só manda `page` quando não está nela: `page` na mudança leva a tela ao topo,
      // e mexer nas colunas não pode fazer a tela pular).
      visao: m.visao, cols: m.cols, ...(search.page ? { page: undefined } : {}), ...(m.filtros ? urlDosFiltros(m.filtros) : {}),
    }),
    existe: existeNaLista,
    avisoDoQueSumiu: chave => (chave === 'accountId'
      ? 'O caixa guardado na visão não existe mais e saiu da visão.'
      : 'A categoria guardada na visão não existe mais e saiu da visão.'),
  })
  // Na visão Padrão sem mudança, a lista de sempre (sem `fields`); nas outras, as colunas da visão.
  const { data, isLoading: carregandoAPagina, isError, isFetching, refetch, error: listError } = useFinanceTransactions(filters, {
    enabled: enabled && !visao.carregando,
    fields: visao.ehOPadraoSemMudanca ? null : visao.cols,
  })
  const isLoading = carregandoAPagina || visao.carregando
  const categories = catsQuery.data
  const accounts = accsQuery.data
  // Categorias e caixas alimentam os filtros e o formulário: sem eles os
  // selects ficam vazios sem explicação.
  const listasFalharam = (catsQuery.isError && !categories) || (accsQuery.isError && !accounts)
  // Meses fechados de todos os caixas (pares accountId + month): travam editar e
  // excluir na lista e avisam no formulário. Se não carregar, a tela não trava
  // nada e o 409 da API continua aparecendo com o texto dela.
  const { data: closings } = useFinanceClosings({}, { enabled })
  const createTx = useCreateFinanceTransaction()
  const updateTx = useUpdateFinanceTransaction()
  const deleteTx = useDeleteFinanceTransaction()
  const createTransfer = useCreateFinanceTransfer()
  const uploadAtt = useUploadFinanceAttachment()
  const deleteAtt = useDeleteFinanceAttachment()
  // Dados do sindicato no cabeçalho do recibo (SR-065).
  const org = useOrgInfo()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<TxForm>(emptyTxForm)
  const [formSnapshot, setFormSnapshot] = useState('')
  // Nº do lançamento em edição como estava: só vai no PATCH se mudou, e esvaziar o campo é recusado.
  const [editOriginalNumber, setEditOriginalNumber] = useState<number | null>(null)
  // Erro do campo "Nº" (número inválido ou 409 "já é de outro lançamento"), embaixo dele.
  const [numberError, setNumberError] = useState<string | null>(null)
  // Nº digitado que pula a sequência, esperando a confirmação (e se era "Registrar e novo").
  const [jump, setJump] = useState<{ salto: Salto; andNew: boolean } | null>(null)
  const numberInputRef = useRef<HTMLInputElement>(null)
  // Conferindo o próximo Nº na API: os botões de salvar ficam desligados (senão o clique duplo grava duas vezes).
  const [checkingNumber, setCheckingNumber] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<FinanceTransaction | null>(null)
  // Caixa e data do lançamento em edição como estavam: tirá-lo de um mês fechado também é recusado.
  const [editOriginal, setEditOriginal] = useState<LockTarget | null>(null)
  // Comprovante que o usuário pediu para remover, aguardando a confirmação.
  const [attachmentToDelete, setAttachmentToDelete] = useState<FinanceAttachment | null>(null)
  // Novo lançamento copiado de outro ("Repetir") — só muda o texto do diálogo.
  const [repeating, setRepeating] = useState(false)
  const amountInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingInputRef = useRef<HTMLInputElement>(null)
  // Comprovantes escolhidos antes do lançamento existir (fluxo "Novo") — sobem após o create.
  const [pendingFiles, setPendingFiles] = useState<File[]>([])

  // Transferência entre caixas.
  const [transferOpen, setTransferOpen] = useState(false)
  const [transfer, setTransfer] = useState({ fromAccountId: '', toAccountId: '', amount: '', date: todayYmd(), description: '' })
  const [transferError, setTransferError] = useState<string | null>(null)
  // O próximo Nº automático, para o campo "Nº" do formulário: só com o formulário aberto.
  const nextNumber = useFinanceNextNumber({ enabled: enabled && dialogOpen })

  const rows = data?.data ?? []
  // Lançamento em edição — reflete os comprovantes atualizados após cada upload.
  const editingTx = editId ? rows.find(r => r.id === editId) ?? null : null
  const totalPages = data?.totalPages ?? 1
  const cats = categories ?? []
  const accs = accounts ?? []
  const catsForType = form.type ? cats.filter(c => c.type === form.type) : []

  // ── Mês fechado ──
  // Nome do caixa para o motivo: da lista de caixas ou, se ele foi desativado, do próprio lançamento.
  function accountNameOf(id: string): string | null {
    return accs.find(a => a.id === id)?.name ?? rows.find(r => r.accountId === id)?.account?.name ?? null
  }
  const reasonOf = (c: ClosedMonth | null) => (c ? closedMonthMessage(c.month, accountNameOf(c.accountId)) : null)
  // "Repetir" não entra aqui: cria um lançamento com a data de hoje, e quem confere essa data nova é o formulário.
  const rowLockReason = (t: FinanceTransaction) => reasonOf(closedMonthForRow(t, rows, closings))
  const formLockReason = dialogOpen
    ? reasonOf(closedMonthForTransaction({ accountId: form.accountId || null, date: form.date }, closings, editId ? editOriginal : null))
    : null
  const transferLockReason = transferOpen ? reasonOf(closedMonthForTransfer(transfer, closings)) : null

  // Busca: campo local com debounce → grava em `q` na URL (evita 1 request/tecla).
  const [searchInput, setSearchInput] = useState(search.q ?? '')
  const debouncedSearch = useDebouncedValue(searchInput, 300)
  // `q` mudou por fora (voltar/avançar, limpar filtros) → o campo acompanha (ajuste no render, sem efeito).
  // Se veio da própria digitação, não mexe: não apaga o que ainda está sendo digitado.
  const [prevQ, setPrevQ] = useState(search.q)
  if (search.q !== prevQ) {
    setPrevQ(search.q)
    if (search.q !== (debouncedSearch.trim() || undefined)) setSearchInput(search.q ?? '')
  }
  // Só grava quando a digitação muda — reagir ao `q` com o valor antigo desfaria o voltar/limpar.
  const syncedSearch = useRef(debouncedSearch)
  useEffect(() => {
    if (debouncedSearch === syncedSearch.current) return
    syncedSearch.current = debouncedSearch
    const q = debouncedSearch.trim() || undefined
    if (q !== (search.q ?? undefined)) setSearch({ q, page: undefined })
  }, [debouncedSearch, search.q, setSearch])

  function setF<K extends keyof TxForm>(k: K, v: TxForm[K]) {
    setForm(prev => ({ ...prev, [k]: v }))
  }
  function setEmp<K extends keyof EmpForm>(k: K, v: string) {
    setForm(prev => ({ ...prev, empenho: { ...prev.empenho, [k]: v } }))
  }
  const [empenhoOpen, setEmpenhoOpen] = useState(false)
  const [notaBusy, setNotaBusy] = useState<string | null>(null)
  const { gerar: gerarRecibo, busyKey: reciboBusy } = useGerarRecibo(org)

  const acoesLabel = (t: FinanceTransaction) =>
    numeroValido(t.number) ? `Ações do lançamento Nº ${t.number}` : `Ações do lançamento ${t.description}`
  // Editar e Repetir à vista; Nota, Recibo e Excluir no "Mais". Mês fechado: editar e excluir
  // desligados, com o motivo na dica. "Repetir" continua: cria outro lançamento, e o
  // formulário confere a data nova. Recibo só em entrada e funciona com o mês fechado.
  function rowActions(t: FinanceTransaction): RowAction[] {
    const lock = rowLockReason(t) ?? undefined
    return [
      { label: 'Editar', icon: Pencil, onClick: () => abrirEditar(t), hidden: !canUpdate || !!t.transferId, disabled: !!lock, reason: lock },
      { label: 'Repetir', icon: Repeat, onClick: () => abrirRepetir(t), hidden: !canCreate || !!t.transferId },
      { label: 'Gerar Nota de Empenho', icon: Receipt, onClick: () => void gerarNota(t), hidden: !!t.transferId, busy: notaBusy === t.id },
      { label: RECIBO_TEXTOS.botao, icon: HandCoins, onClick: () => void gerarRecibo(t, t.id), hidden: !podeGerarRecibo(t), busy: reciboBusy === t.id },
      { label: 'Excluir', icon: Trash2, onClick: () => setDeleteTarget(t), destructive: true, hidden: !canDelete, disabled: !!lock, reason: lock },
    ]
  }
  async function gerarNota(t: { id?: string; number?: number | null; amountCents: number; date: string; description: string; empenho: Empenho | null }) {
    setNotaBusy(t.id ?? 'preview')
    try {
      const { downloadNotaEmpenho } = await import('@/lib/nota-empenho-pdf')
      // A prévia do formulário (sem id) também fica na auditoria.
      await registrarDocumento('nota-empenho', {
        linhas: 1,
        alvo: alvoDoLancamento(t),
        ids: [t.id],
        escopo: 'seleção',
      })
      await downloadNotaEmpenho(t)
    } catch (e) {
      toast.error(erroDoDocumento(e, 'Erro ao gerar a Nota de Empenho.'))
    } finally {
      setNotaBusy(null)
    }
  }

  function abrirNovo() {
    setEditId(null)
    setEditOriginal(null)
    setEditOriginalNumber(null)
    setRepeating(false)
    const f = emptyTxForm()
    setForm(f)
    setFormSnapshot(JSON.stringify(f))
    setPendingFiles([])
    setError(null)
    setNumberError(null)
    setDialogOpen(true)
  }

  // "Repetir": novo lançamento com os dados de um existente e a data de hoje.
  // Comprovantes não vão junto; da Nota de Empenho ficam os dados do fornecedor,
  // sem os números (Nº anterior, nota fiscal, cheque), que são de cada documento.
  // O Nº do lançamento abre vazio: o novo recebe o próximo automático.
  function abrirRepetir(t: FinanceTransaction) {
    setEditId(null)
    setEditOriginal(null)
    setEditOriginalNumber(null)
    setRepeating(true)
    // Categoria/caixa desativados depois não vão para o lançamento novo.
    const catOk = !!t.categoryId && (!categories || cats.some(c => c.id === t.categoryId))
    const accOk = !!t.accountId && (!accounts || accs.some(a => a.id === t.accountId))
    const f: TxForm = {
      number: '',
      type: t.type,
      amount: maskMoney(String(t.amountCents)),
      date: todayYmd(),
      description: t.description,
      method: t.method ?? '',
      categoryId: catOk ? t.categoryId! : '',
      accountId: accOk ? t.accountId! : '',
      notes: t.notes ?? '',
      empenho: { ...empFromData(t.empenho), numero: '', notaFiscal: '', cheque: '' },
    }
    setForm(f)
    setFormSnapshot(JSON.stringify(f))
    setPendingFiles([])
    setError(null)
    setNumberError(null)
    setDialogOpen(true)
  }

  function abrirEditar(t: FinanceTransaction) {
    setEditId(t.id)
    setEditOriginal({ accountId: t.accountId, date: t.date })
    setEditOriginalNumber(t.number)
    setRepeating(false)
    const f: TxForm = {
      number: numeroValido(t.number) ? String(t.number) : '',
      type: t.type,
      amount: maskMoney(String(t.amountCents)),
      date: t.date.slice(0, 10),
      description: t.description,
      method: t.method ?? '',
      categoryId: t.categoryId ?? '',
      accountId: t.accountId ?? '',
      notes: t.notes ?? '',
      empenho: empFromData(t.empenho),
    }
    setForm(f)
    setFormSnapshot(JSON.stringify(f))
    setPendingFiles([])
    setError(null)
    setNumberError(null)
    setDialogOpen(true)
  }

  const formDirty = JSON.stringify(form) !== formSnapshot || pendingFiles.length > 0
  function requestCloseDialog() {
    if (formDirty) setConfirmClose(true)
    else setDialogOpen(false)
  }

  // Um Nº digitado só pede confirmação se pula a sequência: maior que o próximo automático.
  // O próximo nunca diminui (conta os excluídos), então o valor já carregado serve para dizer
  // "não pula"; para dizer "pula" a conta usa o valor de agora, que outra pessoa pode ter mudado.
  // Se o próximo não carregar, não há como saber: segue sem perguntar e a API decide (409 se repetido).
  async function conferirSalto(digitado: number): Promise<Salto | null> {
    const conhecido = nextNumber.data?.next
    if (numeroValido(conhecido) && digitado <= conhecido) return null
    const atual = await nextNumber.refetch()
    return saltoDaSequencia(digitado, atual.data?.next)
  }

  // `andNew` ("Registrar e novo"): registra e deixa o diálogo aberto para o próximo.
  // `saltoConfirmado`: a pergunta de "pula a sequência" já foi respondida com "Usar o Nº …".
  async function handleSubmit(andNew = false, saltoConfirmado = false) {
    setError(null)
    setNumberError(null)
    const escolha = escolherNumero(form.number, { editando: !!editId, original: editOriginalNumber })
    if (!escolha.ok) { setNumberError(escolha.erro); numberInputRef.current?.focus(); return }
    const amountCents = moneyToCents(form.amount)
    if (amountCents <= 0) { setError('Informe um valor maior que zero.'); return }
    if (!form.description.trim()) { setError('Informe a descrição.'); return }
    // O aviso embaixo da data já diz por quê; os botões ficam desligados.
    if (formLockReason) return
    if (escolha.enviar !== undefined && !saltoConfirmado) {
      setCheckingNumber(true)
      const salto = await conferirSalto(escolha.enviar).finally(() => setCheckingNumber(false))
      if (salto) { setJump({ salto, andNew }); return }
    }
    const body = {
      // Vazio (ou sem mudança, na edição) = o corpo não leva `number`.
      ...(escolha.enviar !== undefined ? { number: escolha.enviar } : {}),
      type: form.type,
      amountCents,
      date: form.date,
      description: form.description.trim(),
      method: form.method.trim() || null,
      categoryId: form.categoryId || null,
      accountId: form.accountId || null,
      notes: form.notes.trim() || null,
      empenho: empToBody(form.empenho),
    }
    try {
      if (editId) {
        await updateTx.mutateAsync({ id: editId, body })
        toast.success('Lançamento atualizado.')
      } else {
        const created = await createTx.mutateAsync(body)
        // Sobe os comprovantes escolhidos no fluxo "Novo" para o lançamento recém-criado.
        if (created?.id && pendingFiles.length > 0) {
          for (const file of pendingFiles) {
            try { await uploadAtt.mutateAsync({ transactionId: created.id, file }) }
            catch (e) {
              toast.error(e instanceof ApiError
                ? `Falha ao anexar "${file.name}": ${apiErrorMessage(e, 'erro ao enviar o arquivo.')}`
                : `Falha ao anexar "${file.name}".`)
            }
          }
        }
        toast.success(textoDoRegistro(created?.number))
        if (andNew) {
          // Mantém data, tipo, categoria, caixa e método; limpa valor, descrição,
          // observações, comprovantes e Nota de Empenho.
          const next: TxForm = {
            ...emptyTxForm(),
            type: form.type,
            date: form.date,
            categoryId: form.categoryId,
            accountId: form.accountId,
            method: form.method,
          }
          setForm(next)
          setFormSnapshot(JSON.stringify(next))
          setPendingFiles([])
          setRepeating(false)
          setEditOriginalNumber(null)
          amountInputRef.current?.focus()
          return
        }
      }
      setDialogOpen(false)
    } catch (e) {
      const msg = apiErrorMessage(e, 'Erro ao salvar o lançamento.')
      // "O número 123 já é de outro lançamento.": embaixo do campo Nº, com o foco nele
      // (o campo fica no topo e o diálogo rola; o erro geral fica lá embaixo, junto dos botões).
      if (ehNumeroEmUso(e)) { setNumberError(msg); numberInputRef.current?.focus() }
      else setError(msg)
      toast.error(msg)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    try {
      await deleteTx.mutateAsync(deleteTarget.id)
      toast.success('Lançamento removido.')
      setDeleteTarget(null)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao remover o lançamento.'))
    }
  }

  async function handleUploadAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !editId) return
    try {
      await uploadAtt.mutateAsync({ transactionId: editId, file })
      toast.success('Comprovante anexado.')
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao anexar o comprovante.'))
    }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleDeleteAttachment() {
    if (!attachmentToDelete) return
    try {
      await deleteAtt.mutateAsync(attachmentToDelete.id)
      toast.success('Comprovante removido.')
      setAttachmentToDelete(null)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Erro ao remover o comprovante.'))
    }
  }

  async function handleOpenAttachment(id: string) {
    try { await openFinanceAttachment(id) }
    catch (e) { toast.error(e instanceof ApiError ? apiErrorMessage(e, 'Erro ao abrir o comprovante.') : 'Erro ao abrir o comprovante.') }
  }

  function handlePickPending(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) setPendingFiles(prev => [...prev, file])
    if (pendingInputRef.current) pendingInputRef.current.value = ''
  }

  // Exportar o que está na tela (decisão 007): as colunas da visão, com os filtros e a ordem da tela
  // (a lista não tem seleção). Os filtros em palavras dizem o tipo, a categoria e o caixa pelo nome,
  // como a API no PDF; o período, a forma e a busca saem dos nomes do catálogo.
  const nomeDaCategoria = (id: string) =>
    (todasAsCategorias ?? cats).find(c => c.id === id)?.name ?? rows.find(r => r.categoryId === id)?.category?.name
  const nomeDoCaixa = (id: string) => (todosOsCaixas ?? accs).find(a => a.id === id)?.name ?? accountNameOf(id)
  const textosDosFiltros = textosDoFinanceiro({
    type: search.fType,
    categoryId: search.cat,
    categoria: search.cat ? nomeDaCategoria(search.cat) : null,
    accountId: search.acc,
    caixa: search.acc ? nomeDoCaixa(search.acc) : null,
    orderBy: search.ord,
    excludeTransfers: search.semTransf,
  })
  const filtrosDaExportacao = financeExportFilters(filters)
  const filterLabels = visao.catalog?.filterLabels ?? {}
  const filtrosEmTexto = filtrosEmPalavras(filtrosDaExportacao, filterLabels, { textos: textosDosFiltros })
  // Os filtros de uma visão em palavras (o seletor e o "Salvar como…"): "Tipo: Entrada · Período: mês passado".
  const descreverFiltros = (f: FiltrosDaVisao | null) => filtrosDaVisaoEmPalavras(f, filterLabels, textosDoFinanceiro({
    type: typeof f?.type === 'string' ? f.type : null,
    categoryId: typeof f?.categoryId === 'string' ? f.categoryId : null,
    categoria: typeof f?.categoryId === 'string' ? nomeDaCategoria(f.categoryId) : null,
    accountId: typeof f?.accountId === 'string' ? f.accountId : null,
    caixa: typeof f?.accountId === 'string' ? nomeDoCaixa(f.accountId) : null,
    orderBy: typeof f?.orderBy === 'string' ? f.orderBy : null,
    excludeTransfers: f?.excludeTransfers === true,
  }))
  const celular = useIsMobile()
  // As colunas enquanto a resposta não chega (rótulo e tipo do catálogo).
  const colunasDeReserva: ColunaDaTela[] = useMemo(() => {
    const doCatalogo = new Map((visao.catalog?.groups ?? []).flatMap(g => g.fields.map(f => [f.key, f] as const)))
    return visao.cols.map(k => ({ key: k, label: doCatalogo.get(k)?.label ?? k, type: doCatalogo.get(k)?.type ?? 'text', weight: 2 }))
  }, [visao.catalog, visao.cols])
  // Nota, Recorrente, Mês fechado e comprovantes (os selos da descrição, como na lista de sempre).
  function selos(t: FinanceTransaction) {
    const lockReason = rowLockReason(t)
    if (!((!t.type && !t.transferId) || t.recurringId || lockReason || t.attachments.length > 0)) return null
    return (
      <>
        {!t.type && !t.transferId && <Badge variant="outline">Nota</Badge>}
        {t.recurringId && (
          <Badge variant="outline" title="Criado por uma recorrência">
            <Repeat aria-hidden /> Recorrente
          </Badge>
        )}
        {lockReason && <ClosedMonthBadge reason={lockReason} />}
        {t.attachments.length > 0 && (
          <button
            type="button"
            onClick={() => handleOpenAttachment(t.attachments[0].id)}
            title={`${t.attachments.length} comprovante(s) — abrir`}
            aria-label={`${t.attachments.length} comprovante(s) — abrir`}
            className="inline-flex h-5 items-center gap-0.5 rounded-sm bg-muted px-1.5 text-xs font-normal text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Paperclip className="size-3" aria-hidden />{t.attachments.length}
          </button>
        )}
      </>
    )
  }
  const acoesDaLinha = (t: FinanceTransaction) => (t.transferId && !canDelete
    ? <span className="text-xs text-faint-foreground">—</span>
    : <RowActions label={acoesLabel(t)} actions={rowActions(t)} />)
  const vazioDaLista = {
    titulo: 'Nenhum lançamento',
    descricao: canCreate
      ? (celular ? 'Toque em "Novo lançamento".' : 'Clique em "Novo lançamento" para registrar.')
      : 'Nada encontrado com esses filtros.',
  }

  function abrirTransferencia() {
    setTransfer({ fromAccountId: '', toAccountId: '', amount: '', date: todayYmd(), description: '' })
    setTransferError(null)
    setTransferOpen(true)
  }

  async function handleTransfer() {
    setTransferError(null)
    const amountCents = moneyToCents(transfer.amount)
    if (!transfer.fromAccountId || !transfer.toAccountId) { setTransferError('Escolha os caixas de origem e destino.'); return }
    if (transfer.fromAccountId === transfer.toAccountId) { setTransferError('Origem e destino devem ser diferentes.'); return }
    if (amountCents <= 0) { setTransferError('Informe um valor maior que zero.'); return }
    if (transferLockReason) return
    try {
      const result = await createTransfer.mutateAsync({
        fromAccountId: transfer.fromAccountId,
        toAccountId: transfer.toAccountId,
        amountCents,
        date: transfer.date,
        description: transfer.description.trim() || undefined,
      })
      // Sempre automática: a API devolve os dois lançamentos (saída e entrada) com os Nº seguidos.
      toast.success(textoDaTransferencia(result?.transactions))
      setTransferOpen(false)
    } catch (e) {
      const msg = apiErrorMessage(e, 'Erro ao transferir.')
      setTransferError(msg)
      toast.error(msg)
    }
  }

  // Inclui o upload dos comprovantes: o diálogo só fecha depois que todos sobem
  // (fluxo "Novo"), então o botão deve continuar travado até lá — senão o usuário
  // clica de novo e cria um lançamento duplicado.
  // Nº da prévia da Nota de Empenho aberta de dentro do formulário: o digitado, ou o atual na edição; sem nenhum, a nota sai sem Nº.
  const numeroLido = lerNumeroDigitado(form.number)
  const numeroDaPrevia = numeroLido.tipo === 'numero' ? numeroLido.valor : editId ? editOriginalNumber : null
  const saving = createTx.isPending || updateTx.isPending || uploadAtt.isPending || checkingNumber

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        actions={<>
          {/* O Exportar foi para o fim da barra da visão (decisão 007): exporta o que a barra descreve. */}
          {canCreate && accs.length >= 2 && (
            <Button variant="outline" onClick={abrirTransferencia}>
              <ArrowLeftRight className="size-4" /> Transferir
            </Button>
          )}
          {canCreate && (
            <Button onClick={abrirNovo}>
              <Plus className="size-4" /> Novo lançamento
            </Button>
          )}
        </>}
      >
        {/* A API acha pelo Nº (e pelo "Nº anterior"), pela descrição, pelo nome / razão social e pelo CNPJ/CPF da Nota de Empenho (com ou sem pontuação).
            Sem "Buscar na" no começo: com ele o texto não cabia no celular (360 px) e o "CPF" sumia. A lupa já diz que é busca. */}
        <FilterField label="Buscar" htmlFor="lanc-busca" className="sm:w-80">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="lanc-busca"
              placeholder="Nº, descrição, nome ou CNPJ/CPF..."
              aria-label="Buscar lançamentos no Nº, na descrição, no nome ou no CNPJ/CPF"
              title="Acha pelo Nº, pelo Nº anterior, pela descrição, pelo nome / razão social ou pelo CNPJ/CPF"
              className="pl-9"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
            />
          </div>
        </FilterField>
      </FilterBar>

      {/* Os filtros da lista: numa linha só no computador (a busca e as ações ficam na de cima)
          e dois por linha no celular, para a lista não começar lá embaixo. */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end [&>*]:min-w-0">
        <FilterField label="De" htmlFor="lanc-de">
          <DatePicker id="lanc-de" className="sm:w-40" value={search.from ?? ''} onChange={v => setSearch({ from: v || undefined, page: undefined })} />
        </FilterField>
        <FilterField label="Até" htmlFor="lanc-ate">
          <DatePicker id="lanc-ate" className="sm:w-40" value={search.to ?? ''} onChange={v => setSearch({ to: v || undefined, page: undefined })} />
        </FilterField>
        <FilterField label="Tipo" htmlFor="lanc-tipo">
          <NativeSelect id="lanc-tipo" value={search.fType ?? ''} onChange={e => setSearch({ fType: (e.target.value || undefined) as FinanceType | undefined, page: undefined })}>
            <option value="">Todos</option>
            <option value="IN">Entradas</option>
            <option value="OUT">Saídas</option>
          </NativeSelect>
        </FilterField>
        <FilterField label="Categoria" htmlFor="lanc-categoria">
          <NativeSelect id="lanc-categoria" value={search.cat ?? ''} onChange={e => setSearch({ cat: e.target.value || undefined, page: undefined })}>
            <option value="">Todas</option>
            {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
        </FilterField>
        <FilterField label="Caixa" htmlFor="lanc-caixa">
          <NativeSelect id="lanc-caixa" value={search.acc ?? ''} onChange={e => setSearch({ acc: e.target.value || undefined, page: undefined })}>
            <option value="">Todos</option>
            {accs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </NativeSelect>
        </FilterField>
        <FilterField label="Forma de pagamento">
          <PaymentMethodSelect
            value={search.pm ?? ''}
            onChange={v => setSearch({ pm: v || undefined, page: undefined })}
            enabled={enabled}
            emptyLabel="Todas"
          />
        </FilterField>
        <FilterField label="Ordenar por" htmlFor="lanc-ordem">
          {/* Os dois vão do maior para o menor: a data mais nova e o maior Nº primeiro. */}
          <NativeSelect
            id="lanc-ordem"
            title="Data: da mais nova para a mais antiga. Nº: do maior para o menor."
            value={search.ord ?? ''}
            onChange={e => setSearch({ ord: e.target.value === 'number' ? 'number' : undefined, page: undefined })}
          >
            <option value="">Data</option>
            <option value="number">Nº</option>
          </NativeSelect>
        </FilterField>
        {/* Tira as duas pernas das transferências entre caixas (a API também as tira dos totais): é o que o
            relatório para a contabilidade precisa para a conta fechar. Caixa de marcar na altura dos campos (36 px);
            no celular ocupa a linha toda, porque o texto não cabe em meia largura. */}
        <label
          htmlFor="lanc-sem-transf"
          className="col-span-2 flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm sm:col-span-1"
          title="Esconde as transferências entre caixas (as duas pernas) e tira os valores delas dos totais e da exportação."
        >
          <input
            id="lanc-sem-transf"
            type="checkbox"
            className="size-4 shrink-0 cursor-pointer accent-primary"
            checked={!!search.semTransf}
            onChange={e => setSearch({ semTransf: e.target.checked ? true : undefined, page: undefined })}
          />
          <span className="min-w-0">Sem transferências entre caixas</span>
        </label>
      </div>

      {/* A barra da visão (decisão 007), entre os filtros e os totais. */}
      <BarraDaVisao
        v={visao}
        tela={telaDaVisao}
        descrever={descreverFiltros}
        celular={celular}
        colunas={(
          <PainelColunas
            catalog={visao.catalog}
            cols={visao.cols}
            onChange={visao.mudarColunas}
            alterada={visao.alterada}
            onVoltar={visao.voltarAoPadrao}
            celular={celular}
          />
        )}
        exportar={(
          <ExportarATela
            dataset="finance-transactions"
            catalog={visao.catalog}
            cols={visao.cols}
            filtros={filtrosDaExportacao}
            filtrosTexto={filtrosEmTexto}
            total={data?.total}
            visaoRotulo={visao.rotulo}
            visao={visao.nomeApi}
            nomes={{ um: 'lançamento', varios: 'lançamentos' }}
            textoDosTotais={textoDosTotaisDosLancamentos(visao.cols, search.fType)}
            celular={celular}
            disabled={!visao.catalog || visao.cols.length === 0}
          />
        )}
      />

      {listasFalharam && (
        <LoadErrorRetry
          variant="inline"
          message="Não foi possível carregar as categorias e os caixas; os campos de escolha podem aparecer vazios."
          onRetry={() => { void catsQuery.refetch(); void accsQuery.refetch() }}
          retrying={catsQuery.isFetching || accsQuery.isFetching}
        />
      )}

      {/* Filtro de data com ano fora de 1900–2999: a API diz o motivo (400), e ele aparece aqui. */}
      {isError && !data && (
        <LoadErrorRetry
          className="rounded-lg border border-border bg-card"
          message={loadErrorMessage(listError, 'Não foi possível carregar os lançamentos.')}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}

      {(isLoading || data?.totals) && <FilteredTotals totals={data?.totals} loading={isLoading} />}

      {/* Outra visão (ou o Padrão com colunas mudadas): a lista montada com as colunas da visão. */}
      {!visao.ehOPadraoSemMudanca && (
        <>
          <CartoesDeLancamentos
            rows={rows} colunas={data?.columns ?? null} reserva={colunasDeReserva}
            isLoading={isLoading} vazio={vazioDaLista} selos={selos} acoes={acoesDaLinha}
          />
          <TabelaDeLancamentos
            rows={rows} colunas={data?.columns ?? null} reserva={colunasDeReserva}
            isLoading={isLoading} vazio={vazioDaLista} selos={selos} acoes={acoesDaLinha}
          />
        </>
      )}

      {/* Visão Padrão sem mudança: a lista de sempre, igual. */}
      {visao.ehOPadraoSemMudanca && <>
      {/* Mobile: cada lançamento como cartão (tabela só rola de lado, ruim no celular). */}
      <div className="flex flex-col gap-2 md:hidden">
        {isLoading && Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card p-3"><Skeleton className="mb-2 h-4 w-40" /><Skeleton className="h-4 w-24" /></div>
        ))}
        {!isLoading && !isError && rows.length === 0 && (
          <EmptyState
            framed
            icon={Wallet}
            title="Nenhum lançamento"
            description={canCreate ? 'Toque em "Novo lançamento".' : 'Nada com esses filtros.'}
          />
        )}
        {rows.map(t => {
          const lockReason = rowLockReason(t)
          return (
          <div key={t.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex min-w-0 items-start gap-2 font-medium text-foreground">
                <TipoIcone t={t} />
                <span className="min-w-0 break-words">{t.description}</span>
              </span>
              <span className={cn('num whitespace-nowrap font-semibold', valorClasse(t))}>
                {sinal(t)}{centsToBRL(t.amountCents)}
              </span>
            </div>
            {fornecedorDoLancamento(t) && (
              <p className="break-words text-xs text-muted-foreground">{fornecedorDoLancamento(t)}</p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {!t.type && !t.transferId && <Badge variant="outline">Nota</Badge>}
              {t.recurringId && (
                <Badge variant="outline" title="Criado por uma recorrência">
                  <Repeat aria-hidden /> Recorrente
                </Badge>
              )}
              {lockReason && <ClosedMonthBadge reason={lockReason} />}
              {numeroValido(t.number) && <span className="num font-medium text-foreground">{rotuloDoNumero(t.number)}</span>}
              <span className="num">{formatDateFromString(t.date.slice(0, 10))}</span>
              {t.category && <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full" style={{ backgroundColor: t.category.color }} aria-hidden />{t.category.name}</span>}
              {t.account && <span className="inline-flex items-center gap-1"><Landmark className="size-3" style={{ color: t.account.color }} aria-hidden />{t.account.name}</span>}
              {t.attachments.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOpenAttachment(t.attachments[0].id)}
                  className="inline-flex min-h-11 items-center gap-0.5 text-foreground"
                  aria-label={`${t.attachments.length} comprovante(s) — abrir`}
                >
                  <Paperclip className="size-3" aria-hidden />{t.attachments.length}
                </button>
              )}
              <RowActions className="ml-auto -mr-2" label={acoesLabel(t)} actions={rowActions(t)} />
            </div>
          </div>
          )
        })}
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
        {/* Sem rolagem lateral: a tabela é fixa e as células de texto quebram linha
            (o TableCell do shadcn é nowrap, por isso o whitespace-normal). Data, Valor
            e Ações têm largura própria e nunca quebram; o que não cabe vira linha
            miúda embaixo da descrição (ver COL_* e SO_ABAIXO_*). */}
        <div>
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className={COL_NUMERO}>Nº</TableHead>
                <TableHead className={COL_DATA}>Data</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className={COL_NOME}>Nome / Razão social</TableHead>
                <TableHead className={COL_CATEGORIA}>Categoria</TableHead>
                <TableHead className={COL_CAIXA}>Caixa</TableHead>
                <TableHead className={COL_METODO}>Método</TableHead>
                <TableHead className={cn('text-right', COL_VALOR)}>Valor</TableHead>
                <TableHead className={cn('text-right', COL_ACOES)}>Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell className={COL_NUMERO}><Skeleton className="h-4 w-8" /></TableCell>
                  <TableCell className={COL_DATA}><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-4/5" /></TableCell>
                  <TableCell className={COL_NOME}><Skeleton className="h-4 w-3/4" /></TableCell>
                  <TableCell className={COL_CATEGORIA}><Skeleton className="h-4 w-20" /></TableCell>
                  <TableCell className={COL_CAIXA}><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell className={COL_METODO}><Skeleton className="h-4 w-14" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20 ml-auto" /></TableCell>
                  <TableCell><Skeleton className="h-7 w-16 ml-auto" /></TableCell>
                </TableRow>
              ))}
              {!isLoading && !isError && rows.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="p-0 whitespace-normal">
                    <EmptyState
                      icon={Wallet}
                      title="Nenhum lançamento"
                      description={canCreate ? 'Clique em "Novo lançamento" para registrar.' : 'Nada encontrado com esses filtros.'}
                    />
                  </TableCell>
                </TableRow>
              )}
              {rows.map(t => {
                const fornecedor = fornecedorDoLancamento(t)
                const lockReason = rowLockReason(t)
                return (
                <TableRow key={t.id}>
                  {/* Número comprido quebra em duas linhas em vez de passar por cima da data. */}
                  <TableCell className={cn('num break-all whitespace-normal font-medium text-xs text-foreground align-top pt-3', COL_NUMERO)}>
                    {numeroValido(t.number) ? t.number : <span className="font-normal text-faint-foreground">—</span>}
                  </TableCell>
                  <TableCell className={cn('num whitespace-nowrap text-muted-foreground text-xs align-top pt-3', COL_DATA)}>
                    {formatDateFromString(t.date.slice(0, 10))}
                  </TableCell>
                  <TableCell className="font-medium text-foreground whitespace-normal align-top pt-3">
                    <div className="flex items-start gap-2 min-w-0">
                      <TipoIcone t={t} />
                      <div className="min-w-0 flex-1">
                        <p className="num whitespace-nowrap text-xs font-normal text-muted-foreground lg:hidden">{formatDateFromString(t.date.slice(0, 10))}</p>
                        <p className="line-clamp-2 break-words" title={t.description}>{t.description}</p>
                        {/* Abaixo da largura de cada coluna, o dado vira linha miúda aqui. */}
                        {fornecedor && (
                          <p className={cn('line-clamp-2 break-words text-xs font-normal text-muted-foreground', SO_ABAIXO_DE_NOME)} title={fornecedor}>{fornecedor}</p>
                        )}
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-normal text-muted-foreground empty:hidden">
                          {t.category && (
                            <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1', SO_ABAIXO_DE_CATEGORIA)} title={t.category.name}>
                              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: t.category.color }} aria-hidden />
                              <span className="truncate">{t.category.name}</span>
                            </span>
                          )}
                          {t.account && (
                            <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1', SO_ABAIXO_DE_CAIXA)} title={t.account.name}>
                              <Landmark className="size-3 shrink-0" style={{ color: t.account.color }} />
                              <span className="truncate">{t.account.name}</span>
                            </span>
                          )}
                          {t.method && <span className={cn('max-w-full truncate', SO_ABAIXO_DE_METODO)} title={t.method}>{t.method}</span>}
                        </div>
                        {((!t.type && !t.transferId) || t.recurringId || lockReason || t.attachments.length > 0) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {!t.type && !t.transferId && <Badge variant="outline">Nota</Badge>}
                            {t.recurringId && (
                              <Badge variant="outline" title="Criado por uma recorrência">
                                <Repeat aria-hidden /> Recorrente
                              </Badge>
                            )}
                            {lockReason && <ClosedMonthBadge reason={lockReason} />}
                            {t.attachments.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenAttachment(t.attachments[0].id)}
                                title={`${t.attachments.length} comprovante(s) — abrir`}
                                className="inline-flex h-5 items-center gap-0.5 rounded-sm bg-muted px-1.5 text-xs font-normal text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              >
                                <Paperclip className="size-3" aria-hidden />{t.attachments.length}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={cn('text-sm text-foreground whitespace-normal align-top pt-3', COL_NOME)}>
                    {fornecedor
                      ? <p className="line-clamp-2 break-words" title={fornecedor}>{fornecedor}</p>
                      : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className={cn('whitespace-normal align-top pt-3', COL_CATEGORIA)}>
                    {t.category ? (
                      <span className="inline-flex items-start gap-2 text-sm text-foreground" title={t.category.name}>
                        <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: t.category.color }} aria-hidden />
                        <span className="line-clamp-2 break-words">{t.category.name}</span>
                      </span>
                    ) : <span className="text-faint-foreground text-sm">—</span>}
                  </TableCell>
                  <TableCell className={cn('text-muted-foreground text-sm whitespace-normal align-top pt-3', COL_CAIXA)}>
                    {t.account ? (
                      <span className="inline-flex items-start gap-1.5 text-foreground" title={t.account.name}>
                        <Landmark className="mt-0.5 size-3.5 shrink-0" style={{ color: t.account.color }} />
                        <span className="line-clamp-2 break-words">{t.account.name}</span>
                      </span>
                    ) : '—'}
                  </TableCell>
                  <TableCell className={cn('text-muted-foreground text-sm whitespace-normal align-top pt-3', COL_METODO)}>
                    <span className="line-clamp-2 break-words" title={t.method || undefined}>{t.method || '—'}</span>
                  </TableCell>
                  <TableCell className={cn('num text-right font-medium whitespace-nowrap align-top pt-3', COL_VALOR, valorClasse(t))}>
                    {sinal(t)}{centsToBRL(t.amountCents)}
                  </TableCell>
                  <TableCell className={cn('text-right align-top pt-1.5', COL_ACOES)}>
                    {/* Fora de transferência sempre há a nota; o traço é só para transferência sem ação. */}
                    {t.transferId && !canDelete
                      ? <span className="text-xs text-faint-foreground">—</span>
                      : <RowActions label={acoesLabel(t)} actions={rowActions(t)} />}
                  </TableCell>
                </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </div>
      </>}

      {(data?.total ?? 0) > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          total={data?.total ?? 0}
          limit={20}
          onPageChange={p => setSearch({ page: p <= 1 ? undefined : p })}
          showLimitSelector={false}
        />
      )}

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transferir entre caixas</DialogTitle>
            <DialogDescription>Move dinheiro de um caixa para outro. Não conta como entrada nem saída.</DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>De *</Label>
                <NativeSelect value={transfer.fromAccountId} onChange={e => setTransfer(p => ({ ...p, fromAccountId: e.target.value }))}>
                  <option value="">Origem</option>
                  {accs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Para *</Label>
                <NativeSelect value={transfer.toAccountId} onChange={e => setTransfer(p => ({ ...p, toAccountId: e.target.value }))}>
                  <option value="">Destino</option>
                  {accs.filter(a => a.id !== transfer.fromAccountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Valor *</Label>
                <Input inputMode="numeric" placeholder="R$ 0,00" value={transfer.amount} onChange={e => setTransfer(p => ({ ...p, amount: maskMoney(e.target.value) }))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="transf-data">Data *</Label>
                <Input
                  id="transf-data"
                  type="date"
                  value={transfer.date}
                  onChange={e => setTransfer(p => ({ ...p, date: e.target.value }))}
                  aria-describedby={transferLockReason ? 'transf-mes-fechado' : undefined}
                />
              </div>
            </div>
            {/* Embaixo da data, na largura toda (meia coluna no celular deixaria o texto em 7 linhas). */}
            {transferLockReason && <ClosedMonthNotice id="transf-mes-fechado" reason={transferLockReason} />}
            <div className="flex flex-col gap-1.5">
              <Label>Descrição</Label>
              <Input value={transfer.description} onChange={e => setTransfer(p => ({ ...p, description: e.target.value }))} placeholder="Opcional (ex: reforço de caixa)" />
            </div>
            {transferError && <p className="text-sm text-destructive">{transferError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancelar</Button>
            <Button onClick={handleTransfer} disabled={createTransfer.isPending || !!transferLockReason}>
              {createTransfer.isPending ? 'Transferindo...' : 'Transferir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={o => { if (o) setDialogOpen(true); else requestCloseDialog() }}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Editar lançamento' : 'Novo lançamento'}</DialogTitle>
            <DialogDescription>
              {repeating
                ? 'Cópia de um lançamento, com a data de hoje e sem os comprovantes. Confira antes de registrar.'
                : 'Entrada ou saída de caixa. Valor em reais.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-col gap-4">
            {/* Vazio = automático ("Automático (próximo: 128)"). Digitado à frente do próximo, pede confirmação ao salvar. */}
            <NumeroField
              value={form.number}
              onChange={v => { setF('number', v); setNumberError(null) }}
              proximo={nextNumber.data?.next}
              editando={!!editId}
              erro={numberError}
              inputRef={numberInputRef}
            />
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, type: 'IN', categoryId: '' }))}
                className={cn(TIPO_BOTAO, form.type === 'IN' ? 'border-success/40 bg-success-soft text-success' : TIPO_BOTAO_INATIVO)}
              >
                <ArrowUpCircle className="size-4" /> Entrada
              </button>
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, type: 'OUT', categoryId: '' }))}
                className={cn(TIPO_BOTAO, form.type === 'OUT' ? 'border-destructive/40 bg-destructive-soft text-destructive' : TIPO_BOTAO_INATIVO)}
              >
                <ArrowDownCircle className="size-4" /> Saída
              </button>
              <button
                type="button"
                onClick={() => setForm(p => ({ ...p, type: null, categoryId: '' }))}
                title="Não lança no caixa — só gera a Nota de Empenho"
                className={cn(TIPO_BOTAO, form.type === null ? 'border-foreground/25 bg-muted text-foreground' : TIPO_BOTAO_INATIVO)}
              >
                <Receipt className="size-4" /> Só nota
              </button>
            </div>
            {form.type === null && (
              <p className="-mt-2 text-xs text-muted-foreground">
                Sem lançamento no caixa: não entra em saldo nem nos totais. Você pode editar depois para Entrada/Saída.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Valor *</Label>
                <Input ref={amountInputRef} inputMode="numeric" placeholder="R$ 0,00" value={form.amount} onChange={e => setF('amount', maskMoney(e.target.value))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lanc-data">Data *</Label>
                <Input
                  id="lanc-data"
                  type="date"
                  value={form.date}
                  onChange={e => setF('date', e.target.value)}
                  aria-describedby={formLockReason ? 'lanc-mes-fechado' : undefined}
                />
              </div>
            </div>
            {/* Caixa + data num mês fechado: aviso embaixo da data, na largura toda, e salvar desligado. */}
            {formLockReason && <ClosedMonthNotice id="lanc-mes-fechado" reason={formLockReason} />}
            <div className="flex flex-col gap-1.5">
              <Label>Descrição *</Label>
              <Input value={form.description} onChange={e => setF('description', upperNoAccents(e.target.value))} placeholder="Ex: Compra de material de escritório" />
            </div>
            {/* Mesmo campo da Nota de Empenho (empenho.razaoSocial): aparece aqui para quem não abre a nota.
                Mostra o nome na lista e entra na busca e no relatório. */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lanc-razao-social">Nome / Razão social</Label>
              <Input
                id="lanc-razao-social"
                value={form.empenho.razaoSocial}
                onChange={e => setEmp('razaoSocial', upperNoAccents(e.target.value))}
                placeholder="Quem recebeu ou pagou (fornecedor, empresa ou pessoa)"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label>Categoria</Label>
                <NativeSelect
                  value={form.categoryId}
                  disabled={form.type === null}
                  title={form.type === null ? 'Categoria só para Entrada/Saída' : undefined}
                  onChange={e => setF('categoryId', e.target.value)}
                >
                  <option value="">{form.type === null ? '—' : 'Sem categoria'}</option>
                  {catsForType.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  {/* Categoria do lançamento em edição que foi desativada depois: não
                      vem na lista de ativas, então garantimos a opção pra não zerar. */}
                  {form.categoryId && !catsForType.some(c => c.id === form.categoryId) && (
                    <option value={form.categoryId}>
                      {editingTx?.category?.name ?? 'Categoria atual'}
                      {editingTx?.category && !editingTx.category.active ? ' (inativa)' : ''}
                    </option>
                  )}
                </NativeSelect>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label>Caixa</Label>
                <NativeSelect value={form.accountId} onChange={e => setF('accountId', e.target.value)}>
                  <option value="">Sem caixa</option>
                  {accs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </NativeSelect>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label>Forma de pagamento</Label>
              <PaymentMethodSelect
                value={form.method}
                onChange={v => setF('method', v)}
                canCreate={canCreate}
                enabled={enabled}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Observações</Label>
              <Input value={form.notes} onChange={e => setF('notes', upperNoAccents(e.target.value))} placeholder="Opcional" />
            </div>

            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
              <Label className="text-xs">Comprovantes</Label>
              {editId ? (
                <>
                  {(editingTx?.attachments ?? []).length === 0 && (
                    <p className="text-xs text-muted-foreground">Nenhum comprovante anexado.</p>
                  )}
                  {(editingTx?.attachments ?? []).map(a => (
                    <div key={a.id} className="flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5">
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <button type="button" onClick={() => handleOpenAttachment(a.id)} className="flex-1 truncate text-left text-xs text-foreground hover:underline" title={a.filename}>
                        {a.filename}
                      </button>
                      <button type="button" onClick={() => setAttachmentToDelete(a)} disabled={deleteAtt.isPending} className="text-muted-foreground hover:text-destructive" aria-label="Remover comprovante" title="Remover">
                        <X className="size-4" />
                      </button>
                    </div>
                  ))}
                  <input ref={fileInputRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={handleUploadAttachment} />
                  <Button type="button" variant="outline" size="sm" className="w-fit" disabled={uploadAtt.isPending} onClick={() => fileInputRef.current?.click()}>
                    <Paperclip className="size-4" /> {uploadAtt.isPending ? 'Enviando...' : 'Anexar comprovante'}
                  </Button>
                  <span className="text-xs text-faint-foreground">PDF, JPG, PNG ou WEBP — até 15MB.</span>
                </>
              ) : (
                <>
                  {pendingFiles.length === 0 && (
                    <p className="text-xs text-muted-foreground">Anexe agora — sobem automaticamente ao registrar.</p>
                  )}
                  {pendingFiles.map((f, i) => (
                    <div key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5">
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <span className="flex-1 truncate text-xs text-foreground" title={f.name}>{f.name}</span>
                      <button type="button" onClick={() => setPendingFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-muted-foreground hover:text-destructive" aria-label="Remover" title="Remover">
                        <X className="size-4" />
                      </button>
                    </div>
                  ))}
                  <input ref={pendingInputRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={handlePickPending} />
                  <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => pendingInputRef.current?.click()}>
                    <Paperclip className="size-4" /> Anexar comprovante
                  </Button>
                  <span className="text-xs text-faint-foreground">PDF, JPG, PNG ou WEBP — até 15MB.</span>
                </>
              )}
            </div>

            {/* Nota de Empenho (fornecedor / NF / banco) — colapsável */}
            <div className="rounded-lg border border-border bg-muted/40">
              <button type="button" onClick={() => setEmpenhoOpen(o => !o)} className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium text-foreground">
                <span className="inline-flex items-center gap-2"><Receipt className="size-4" /> Nota de Empenho</span>
                <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', empenhoOpen && 'rotate-180')} aria-hidden />
              </button>
              {empenhoOpen && (
                <div className="flex flex-col gap-3 border-t border-border p-3">
                  <VincularCadastro
                    current={
                      form.empenho.empresaId
                        ? { id: form.empenho.empresaId, nome: form.empenho.empresaNome, tipo: 'empresa' }
                        : form.empenho.usuarioId
                          ? { id: form.empenho.usuarioId, nome: form.empenho.usuarioNome, tipo: 'pessoa' }
                          : undefined
                    }
                    onPickUser={u => setForm(prev => ({ ...prev, empenho: { ...prev.empenho, ...empFromUser(u) } }))}
                    onPickCompany={c => setForm(prev => ({ ...prev, empenho: { ...prev.empenho, ...empFromCompany(c) } }))}
                    onClear={() => setForm(prev => ({
                      ...prev,
                      empenho: {
                        ...prev.empenho,
                        usuarioId: undefined, usuarioNome: undefined,
                        empresaId: undefined, empresaNome: undefined,
                      },
                    }))}
                  />
                  {/* "Nº anterior": o número que o lançamento tinha no sistema antigo ou na nota em papel (empenho.numero).
                      O Nº do lançamento é o campo do topo do formulário. Linha inteira: o rótulo é longo. */}
                  <EmpInput label="Nº anterior (sistema antigo ou nota em papel)" value={form.empenho.numero} onChange={v => setEmp('numero', v)} />
                  <EmpInput label="Nota fiscal Nº" value={form.empenho.notaFiscal} onChange={v => setEmp('notaFiscal', v)} />
                  <EmpInput label="Nome fantasia" value={form.empenho.nomeFantasia} onChange={v => setEmp('nomeFantasia', upperNoAccents(v))} />
                  <div className="grid grid-cols-2 gap-2">
                    <EmpInput label="CNPJ / CPF" value={form.empenho.cnpjCpf} onChange={v => setEmp('cnpjCpf', v)} />
                    <EmpInput label="Inscrição estadual" value={form.empenho.inscricaoEstadual} onChange={v => setEmp('inscricaoEstadual', v)} />
                  </div>
                  <EmpInput label="Endereço" value={form.empenho.endereco} onChange={v => setEmp('endereco', upperNoAccents(v))} />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <EmpInput label="Bairro" value={form.empenho.bairro} onChange={v => setEmp('bairro', upperNoAccents(v))} />
                    <EmpInput label="CEP" value={form.empenho.cep} onChange={v => setEmp('cep', v)} />
                    <EmpInput label="Cidade" value={form.empenho.cidade} onChange={v => setEmp('cidade', upperNoAccents(v))} />
                    <EmpInput label="UF" value={form.empenho.uf} onChange={v => setEmp('uf', upperNoAccents(v))} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <EmpInput label="Telefone" value={form.empenho.telefone} onChange={v => setEmp('telefone', v)} />
                    <EmpInput label="Desconto (R$)" value={form.empenho.desconto} onChange={v => setEmp('desconto', maskMoney(v))} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <EmpInput label="Banco" value={form.empenho.banco} onChange={v => setEmp('banco', upperNoAccents(v))} />
                    <EmpInput label="Agência" value={form.empenho.agencia} onChange={v => setEmp('agencia', v)} />
                    <EmpInput label="Conta" value={form.empenho.conta} onChange={v => setEmp('conta', v)} />
                    <EmpInput label="Cheque Nº" value={form.empenho.cheque} onChange={v => setEmp('cheque', v)} />
                  </div>
                  <Button
                    type="button" variant="outline" size="sm" className="w-fit"
                    disabled={notaBusy === 'preview'}
                    onClick={() => gerarNota({ number: numeroDaPrevia, amountCents: moneyToCents(form.amount), date: form.date, description: form.description, empenho: empToBody(form.empenho) })}
                  >
                    <Receipt className="size-4" /> Gerar Nota de Empenho
                  </Button>
                </div>
              )}
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={requestCloseDialog}>Cancelar</Button>
            {!editId && (
              <Button variant="outline" onClick={() => handleSubmit(true)} disabled={saving || !!formLockReason} title="Registra este e deixa o formulário aberto para o próximo">
                Registrar e novo
              </Button>
            )}
            <Button onClick={() => handleSubmit()} disabled={saving || !!formLockReason}>
              {saving ? 'Salvando...' : editId ? 'Salvar' : 'Registrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Nº digitado à frente do próximo: "Esse número pula do 128 para o 5000. Os próximos automáticos continuam do 5001." */}
      <NumeroSaltoDialog
        salto={jump?.salto ?? null}
        pending={saving}
        onCancel={() => { setJump(null); numberInputRef.current?.focus() }}
        onConfirm={() => {
          const andNew = jump?.andNew ?? false
          setJump(null)
          void handleSubmit(andNew, true)
        }}
      />

      <ConfirmCloseDialog
        open={confirmClose}
        onConfirm={() => { setConfirmClose(false); setDialogOpen(false) }}
        onCancel={() => setConfirmClose(false)}
      />

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={open => { if (!open) setDeleteTarget(null) }}
        title="Excluir lançamento"
        description={
          <>
            {prefixoDaExclusao(deleteTarget?.number)}<strong>{deleteTarget?.description}</strong> ({deleteTarget ? centsToBRL(deleteTarget.amountCents) : ''})? Esta ação não pode ser desfeita.
            {deleteTarget?.transferId && ' Os dois lados da transferência (saída e entrada) serão removidos.'}
          </>
        }
        onConfirm={handleDelete}
        pending={deleteTx.isPending}
      />

      <DeleteConfirmDialog
        open={!!attachmentToDelete}
        onOpenChange={open => { if (!open) setAttachmentToDelete(null) }}
        title="Remover comprovante"
        description={
          <>
            Remover o comprovante <strong className="break-all">{attachmentToDelete?.filename}</strong> deste lançamento? O arquivo será apagado e não pode ser recuperado.
          </>
        }
        onConfirm={handleDeleteAttachment}
        pending={deleteAtt.isPending}
        confirmLabel="Remover"
        pendingLabel="Removendo..."
      />
    </div>
  )
}

// ── Categorias ────────────────────────────────────────────────────────────────
type CatForm = { name: string; type: FinanceType; color: string; active: boolean }
const emptyCatForm = (): CatForm => ({ name: '', type: 'OUT', color: '#64748b', active: true })
const COLOR_CHOICES = ['#16a34a', '#0891b2', '#7c3aed', '#dc2626', '#ea580c', '#d97706', '#b91c1c', '#64748b', '#2563eb', '#db2777']

function CategoriesTab({ enabled, canCreate, canUpdate, canDelete }: {
  enabled: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean
}) {
  const { data: categories, isLoading, isError, isFetching, refetch } = useFinanceCategories({ includeInactive: true, enabled })
  const createCat = useCreateFinanceCategory()
  const updateCat = useUpdateFinanceCategory()
  const deleteCat = useDeleteFinanceCategory()

  const crud = useCrudDialog<CatForm, FinanceCategory>({
    empty: emptyCatForm,
    toForm: c => ({ name: c.name, type: c.type, color: c.color, active: c.active }),
  })

  const cats = categories ?? []

  async function handleSubmit() {
    crud.setError(null)
    if (!crud.form.name.trim()) { crud.setError('Informe o nome.'); return }
    const body = { name: crud.form.name.trim(), type: crud.form.type, color: crud.form.color, active: crud.form.active }
    try {
      if (crud.editing) {
        await updateCat.mutateAsync({ id: crud.editing.id, body })
        toast.success('Categoria atualizada.')
      } else {
        await createCat.mutateAsync(body)
        toast.success('Categoria criada.')
      }
      crud.forceClose()
    } catch (e) {
      const msg = apiErrorMessage(e, 'Erro ao salvar a categoria.')
      crud.setError(msg)
      toast.error(msg)
    }
  }

  async function handleDelete() {
    if (!crud.deleteTarget) return
    try {
      await deleteCat.mutateAsync(crud.deleteTarget.id)
      toast.success('Categoria removida.')
      crud.setDeleteTarget(null)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao remover a categoria.'))
    }
  }

  const saving = createCat.isPending || updateCat.isPending

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Categorias usadas para classificar os lançamentos.</p>
        {canCreate && (
          <Button onClick={crud.openCreate} className="w-fit shrink-0">
            <Plus className="size-4" /> Nova categoria
          </Button>
        )}
      </div>

      {isError && !categories && (
        <LoadErrorRetry
          className="rounded-lg border border-border bg-card"
          message="Não foi possível carregar as categorias."
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {/* Sem rolagem lateral: tabela fixa; o nome quebra linha (TableCell do shadcn é nowrap). */}
        <div>
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>Categoria</TableHead>
                <TableHead className="hidden sm:table-cell sm:w-[96px]">Tipo</TableHead>
                <TableHead className="hidden sm:table-cell sm:w-[96px]">Status</TableHead>
                <TableHead className="w-[104px] text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                  <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                  <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                  <TableCell><Skeleton className="h-7 w-16 ml-auto" /></TableCell>
                </TableRow>
              ))}
              {!isLoading && !isError && cats.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={4} className="p-0 whitespace-normal">
                    <EmptyState icon={Tag} title="Nenhuma categoria" />
                  </TableCell>
                </TableRow>
              )}
              {cats.map(c => (
                <TableRow key={c.id} className={c.active ? '' : 'opacity-60'}>
                  <TableCell className="font-medium text-foreground whitespace-normal">
                    <span className="flex items-start gap-2">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
                      <span className="min-w-0 break-words" title={c.name}>{c.name}</span>
                    </span>
                    {/* No celular Tipo e Status saem das colunas (o nome ficava com uma letra por linha) e viram selos aqui. */}
                    <div className="mt-1 flex flex-wrap items-center gap-2 pl-4 text-xs font-normal text-muted-foreground sm:hidden">
                      {c.type === 'IN' ? 'Entrada' : 'Saída'}
                      <Badge variant={c.active ? 'success' : 'neutral'}>{c.active ? 'Ativa' : 'Inativa'}</Badge>
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">
                    {c.type === 'IN' ? 'Entrada' : 'Saída'}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant={c.active ? 'success' : 'neutral'}>{c.active ? 'Ativa' : 'Inativa'}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {!canUpdate && !canDelete ? <span className="text-xs text-faint-foreground">—</span> : (
                      <RowActions label={`Ações da categoria ${c.name}`} actions={[
                        { label: 'Editar', icon: Pencil, onClick: () => crud.openEdit(c), hidden: !canUpdate },
                        { label: 'Excluir', icon: Trash2, onClick: () => crud.setDeleteTarget(c), destructive: true, hidden: !canDelete },
                      ]} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={crud.open} onOpenChange={o => { if (!o) crud.requestClose() }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{crud.editing ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Nome *</Label>
              <Input value={crud.form.name} onChange={e => crud.setForm(p => ({ ...p, name: upperNoAccents(e.target.value) }))} placeholder="Ex: Aluguel" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Tipo *</Label>
              <NativeSelect value={crud.form.type} onChange={e => crud.setForm(p => ({ ...p, type: e.target.value as FinanceType }))}>
                <option value="IN">Entrada</option>
                <option value="OUT">Saída</option>
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Cor</Label>
              <div className="flex flex-wrap gap-2">
                {COLOR_CHOICES.map(color => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => crud.setForm(p => ({ ...p, color }))}
                    className={cn('size-7 rounded-md ring-offset-2 ring-offset-background transition-shadow', crud.form.color === color && 'ring-2 ring-foreground')}
                    style={{ backgroundColor: color }}
                    aria-label={color}
                  />
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => crud.setForm(p => ({ ...p, active: !p.active }))}
              className="flex items-center gap-2 text-sm text-foreground w-fit"
            >
              <span className={cn('inline-flex size-4 items-center justify-center rounded-sm border', crud.form.active ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card')} aria-hidden>
                {crud.form.active && <Check className="size-3" />}
              </span>
              {crud.form.active ? 'Ativa (aparece nos lançamentos)' : 'Inativa'}
            </button>
            {crud.error && <p className="text-sm text-destructive">{crud.error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={crud.requestClose}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={!crud.form.name || saving}>
              {saving ? 'Salvando...' : crud.editing ? 'Salvar' : 'Cadastrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmCloseDialog
        open={crud.confirmCloseOpen}
        onConfirm={crud.forceClose}
        onCancel={() => crud.setConfirmCloseOpen(false)}
      />

      <DeleteConfirmDialog
        open={!!crud.deleteTarget}
        onOpenChange={open => { if (!open) crud.setDeleteTarget(null) }}
        title="Excluir categoria"
        description={<>Excluir <strong>{crud.deleteTarget?.name}</strong>? Lançamentos já feitos com ela são mantidos.</>}
        onConfirm={handleDelete}
        pending={deleteCat.isPending}
      />
    </div>
  )
}

// ── Caixas ──────────────────────────────────────────────────────────────────
type AccForm = { name: string; color: string; active: boolean }
const emptyAccForm = (): AccForm => ({ name: '', color: '#2563eb', active: true })

function AccountsTab({ enabled, canCreate, canUpdate, canDelete }: {
  enabled: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean
}) {
  const { data: accounts, isLoading, isError, isFetching, refetch } = useFinanceAccounts({ includeInactive: true, enabled })
  const createAcc = useCreateFinanceAccount()
  const updateAcc = useUpdateFinanceAccount()
  const deleteAcc = useDeleteFinanceAccount()

  const crud = useCrudDialog<AccForm, FinanceAccount>({
    empty: emptyAccForm,
    toForm: a => ({ name: a.name, color: a.color, active: a.active }),
  })

  const accs = accounts ?? []

  async function handleSubmit() {
    crud.setError(null)
    if (!crud.form.name.trim()) { crud.setError('Informe o nome.'); return }
    const body = { name: crud.form.name.trim(), color: crud.form.color, active: crud.form.active }
    try {
      if (crud.editing) {
        await updateAcc.mutateAsync({ id: crud.editing.id, body })
        toast.success('Caixa atualizado.')
      } else {
        await createAcc.mutateAsync(body)
        toast.success('Caixa criado.')
      }
      crud.forceClose()
    } catch (e) {
      const msg = apiErrorMessage(e, 'Erro ao salvar o caixa.')
      crud.setError(msg)
      toast.error(msg)
    }
  }

  async function handleDelete() {
    if (!crud.deleteTarget) return
    try {
      await deleteAcc.mutateAsync(crud.deleteTarget.id)
      toast.success('Caixa removido.')
      crud.setDeleteTarget(null)
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Erro ao remover o caixa.'))
    }
  }

  const saving = createAcc.isPending || updateAcc.isPending

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Contas/caixas onde o dinheiro fica (Caixa geral, Banco, Poupança…).</p>
        {canCreate && (
          <Button onClick={crud.openCreate} className="w-fit shrink-0">
            <Plus className="size-4" /> Novo caixa
          </Button>
        )}
      </div>

      {isError && !accounts && (
        <LoadErrorRetry
          className="rounded-lg border border-border bg-card"
          message="Não foi possível carregar os caixas."
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {/* Sem rolagem lateral: tabela fixa; o nome quebra linha (TableCell do shadcn é nowrap). */}
        <div>
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>Caixa</TableHead>
                <TableHead className="hidden sm:table-cell sm:w-[96px]">Status</TableHead>
                <TableHead className="w-[104px] text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                  <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                  <TableCell><Skeleton className="h-7 w-16 ml-auto" /></TableCell>
                </TableRow>
              ))}
              {!isLoading && !isError && accs.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={3} className="p-0 whitespace-normal">
                    <EmptyState icon={Landmark} title="Nenhum caixa" />
                  </TableCell>
                </TableRow>
              )}
              {accs.map(a => (
                <TableRow key={a.id} className={a.active ? '' : 'opacity-60'}>
                  <TableCell className="font-medium text-foreground whitespace-normal">
                    <span className="flex items-start gap-2">
                      <Landmark className="mt-0.5 size-4 shrink-0" style={{ color: a.color }} aria-hidden />
                      <span className="min-w-0 break-words" title={a.name}>{a.name}</span>
                    </span>
                    <div className="mt-1 pl-6 sm:hidden">
                      <Badge variant={a.active ? 'success' : 'neutral'}>{a.active ? 'Ativo' : 'Inativo'}</Badge>
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant={a.active ? 'success' : 'neutral'}>{a.active ? 'Ativo' : 'Inativo'}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {!canUpdate && !canDelete ? <span className="text-xs text-faint-foreground">—</span> : (
                      <RowActions label={`Ações do caixa ${a.name}`} actions={[
                        { label: 'Editar', icon: Pencil, onClick: () => crud.openEdit(a), hidden: !canUpdate },
                        { label: 'Excluir', icon: Trash2, onClick: () => crud.setDeleteTarget(a), destructive: true, hidden: !canDelete },
                      ]} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={crud.open} onOpenChange={o => { if (!o) crud.requestClose() }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{crud.editing ? 'Editar caixa' : 'Novo caixa'}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Nome *</Label>
              <Input value={crud.form.name} onChange={e => crud.setForm(p => ({ ...p, name: upperNoAccents(e.target.value) }))} placeholder="Ex: Banco" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Cor</Label>
              <div className="flex flex-wrap gap-2">
                {COLOR_CHOICES.map(color => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => crud.setForm(p => ({ ...p, color }))}
                    className={cn('size-7 rounded-md ring-offset-2 ring-offset-background transition-shadow', crud.form.color === color && 'ring-2 ring-foreground')}
                    style={{ backgroundColor: color }}
                    aria-label={color}
                  />
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => crud.setForm(p => ({ ...p, active: !p.active }))}
              className="flex items-center gap-2 text-sm text-foreground w-fit"
            >
              <span className={cn('inline-flex size-4 items-center justify-center rounded-sm border', crud.form.active ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card')} aria-hidden>
                {crud.form.active && <Check className="size-3" />}
              </span>
              {crud.form.active ? 'Ativo (aparece nos lançamentos)' : 'Inativo'}
            </button>
            {crud.error && <p className="text-sm text-destructive">{crud.error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={crud.requestClose}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={!crud.form.name || saving}>
              {saving ? 'Salvando...' : crud.editing ? 'Salvar' : 'Cadastrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmCloseDialog
        open={crud.confirmCloseOpen}
        onConfirm={crud.forceClose}
        onCancel={() => crud.setConfirmCloseOpen(false)}
      />

      <DeleteConfirmDialog
        open={!!crud.deleteTarget}
        onOpenChange={open => { if (!open) crud.setDeleteTarget(null) }}
        title="Excluir caixa"
        description={<>Excluir <strong>{crud.deleteTarget?.name}</strong>? Lançamentos já feitos nele são mantidos.</>}
        onConfirm={handleDelete}
        pending={deleteAcc.isPending}
      />
    </div>
  )
}
