import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Download, ExternalLink, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/EmptyState'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { ContextFigure, PublicPageHeader } from '@/components/PublicPageHeader'
import { usePublicDocumentsList } from '@/hooks/usePublicDocuments'
import { useSeo } from '@/hooks/useSeo'
import { CONVENCOES, documentCategory, documentCategoryRank } from '@/lib/document-categories'
import {
  conventionHighlight, fileSizeLabel, periodLabel, publicFileHref, sortDocuments,
  type PublicDocumentGroup, type PublicDocumentItem,
} from '@/lib/public-documents'
import { cn } from '@/lib/utils'
import { formatDateFromString } from '@/utils/format-data-from-string'

// Página /documentos (decisão 012, A5): os PDFs publicados pelo painel, por
// categoria. Nas convenções, a vigente em destaque (sem vigente, a mais recente)
// e as outras embaixo; nas outras categorias, uma lista simples. Cada documento
// tem "Baixar PDF" (`download`, o link é da mesma origem) e "Abrir" (o leitor de
// PDF do aparelho, em nova aba). Categoria sem documento publicado não aparece.

const WIDTH = 'max-w-4xl'

const fmt = (ymd: string | null) => (ymd ? formatDateFromString(ymd) : null)

/** "Vigência de 01/05/2026 a 30/04/2027" (ou encerrada, só o início, só o fim); sem data, `null`. */
function validityText(t: TFunction, doc: PublicDocumentItem, ended: boolean): string | null {
  const from = fmt(doc.validFrom)
  const until = fmt(doc.validUntil)
  if (ended && until) return t('documentsPage.validityEnded', { until })
  if (from && until) return t('documentsPage.validity', { from, until })
  if (from) return t('documentsPage.validityFrom', { from })
  if (until) return t('documentsPage.validityUntil', { until })
  return null
}

/** "Registro MR002811/2025 · protocolo 10/06/2025"; sem nenhum dos dois, `null`. */
function registrationText(t: TFunction, doc: PublicDocumentItem): string | null {
  const reg = doc.registrationNumber
  const prot = fmt(doc.protocolDate)
  if (reg && prot) return `${t('documentsPage.registration', { number: reg })} · ${t('documentsPage.protocol', { date: prot })}`
  if (reg) return t('documentsPage.registration', { number: reg })
  if (prot) return t('documentsPage.protocolOnly', { date: prot })
  return null
}

/**
 * "Baixar PDF · 1,2 MB" e "Abrir". O título entra só para o leitor de tela, DEPOIS
 * do texto visível (o nome acessível começa pelo que se vê, WCAG 2.5.3).
 */
function DocumentLinks({ doc, featured = false }: { doc: PublicDocumentItem; featured?: boolean }) {
  const { t } = useTranslation()
  const href = publicFileHref(doc.file)
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant={featured ? 'default' : 'outline'} className="h-11 md:h-9">
        <a href={href} download={doc.file.name}>
          <Download className="size-4" aria-hidden />
          {t('documentsPage.download', { size: fileSizeLabel(doc.file.size) })}
          <span className="sr-only">, {doc.title}</span>
        </a>
      </Button>
      <Button asChild variant={featured ? 'outline' : 'ghost'} className="h-11 md:h-9">
        <a href={href} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="size-4" aria-hidden />
          {t('documentsPage.open')}
          <span className="sr-only">, {doc.title} {t('documentsPage.newTab')}</span>
        </a>
      </Button>
    </div>
  )
}

/** As convenções: a vigente (ou a mais recente) em destaque e as outras embaixo. */
function Conventions({ documents }: { documents: PublicDocumentItem[] }) {
  const { t } = useTranslation()
  const h = conventionHighlight(documents)
  if (!h) return null
  const { featured, featuredEnded, others } = h
  const validity = validityText(t, featured, featuredEnded)
  const registration = registrationText(t, featured)

  return (
    <div className="flex flex-col gap-8">
      <article aria-labelledby={`doc-${featured.id}`} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 md:p-6">
        {featured.isCurrent && <Badge variant="success">{t('documentsPage.current')}</Badge>}
        <h3 id={`doc-${featured.id}`} className="text-lg font-semibold wrap-break-word text-foreground md:text-xl">{featured.title}</h3>
        {(validity || registration) && (
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            {validity && <p className={cn(featuredEnded && 'text-warning')}>{validity}</p>}
            {registration && <p>{registration}</p>}
          </div>
        )}
        {featured.description && <p className="text-sm text-foreground wrap-break-word">{featured.description}</p>}
        <div className="pt-1"><DocumentLinks doc={featured} featured /></div>
      </article>

      {others.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-foreground">
            {h.othersIncludeNewer ? t('documentsPage.otherConventions') : t('documentsPage.previous')}
          </h3>
          <ul className="overflow-hidden rounded-xl border border-border bg-card">
            {others.map(d => {
              const period = periodLabel(d)
              const reg = registrationText(t, d)
              return (
                <li key={d.id} className="flex flex-col gap-3 border-b border-border p-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 gap-3">
                    {period && <span className="num w-20 shrink-0 pt-px text-sm font-medium text-foreground">{period}</span>}
                    <div className="min-w-0">
                      <p className="font-medium wrap-break-word text-foreground">{d.title}</p>
                      {reg && <p className="text-xs text-muted-foreground">{reg}</p>}
                      {d.description && <p className="mt-1 text-xs text-muted-foreground wrap-break-word">{d.description}</p>}
                    </div>
                  </div>
                  <div className="shrink-0"><DocumentLinks doc={d} /></div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

/** As outras categorias: título, a data (se houver) e a descrição. */
function SimpleList({ documents }: { documents: PublicDocumentItem[] }) {
  return (
    <ul className="overflow-hidden rounded-xl border border-border bg-card">
      {sortDocuments(documents).map(d => (
        <li key={d.id} className="flex flex-col gap-3 border-b border-border p-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="font-medium wrap-break-word text-foreground">{d.title}</h3>
            {d.validFrom && <p className="num text-xs text-muted-foreground">{fmt(d.validFrom)}</p>}
            {d.description && <p className="mt-1 text-sm text-muted-foreground wrap-break-word">{d.description}</p>}
          </div>
          <div className="shrink-0"><DocumentLinks doc={d} /></div>
        </li>
      ))}
    </ul>
  )
}

/** A linha de contexto do topo: "12 convenções · a vigente vai até 30/04/2027". */
function HeaderContext({ groups }: { groups: PublicDocumentGroup[] }) {
  const { t } = useTranslation()
  const total = groups.reduce((n, g) => n + g.documents.length, 0)
  const conventions = groups.find(g => g.category === CONVENCOES)?.documents ?? []
  if (total === 0) return null
  const current = conventions.find(d => d.isCurrent)
  const others = total - conventions.length
  return (
    <>
      {conventions.length > 0 ? (
        <>
          <ContextFigure>{conventions.length}</ContextFigure> {t('documentsPage.conventionsWord', { count: conventions.length })}
          {others > 0 && <> {t('documentsPage.and')} <ContextFigure>{others}</ContextFigure> {t('documentsPage.otherDocumentsWord', { count: others })}</>}
        </>
      ) : (
        <><ContextFigure>{total}</ContextFigure> {t('documentsPage.documentsWord', { count: total })}</>
      )}
      {current?.validUntil && <> · {t('documentsPage.currentUntil', { date: fmt(current.validUntil) })}</>}
    </>
  )
}

export function PublicDocumentsPage() {
  const { t } = useTranslation()
  useSeo({ title: t('documentsPage.title'), description: t('documentsPage.seo') })
  const { data, isLoading, isError, isFetching, refetch } = usePublicDocumentsList()

  // Grupos na ordem da lista fixa (a API já manda assim); grupo vazio não aparece.
  const groups = [...(data?.groups ?? [])]
    .filter(g => (g.documents ?? []).length > 0)
    .sort((a, b) => documentCategoryRank(a.category) - documentCategoryRank(b.category))

  // Os documentos chegam depois da navegação: com /documentos#convencoes, rola até a seção quando ela existir.
  useEffect(() => {
    const hash = window.location.hash.slice(1)
    if (isLoading || !hash) return
    document.getElementById(hash)?.scrollIntoView({ block: 'start' })
  }, [isLoading])

  return (
    <div>
      <PublicPageHeader
        width={WIDTH}
        title={t('documentsPage.title')}
        description={t('documentsPage.subtitle')}
        context={isLoading || isError ? null : <HeaderContext groups={groups} />}
      />

      <section className="py-10 md:py-12">
        <div className={cn('container mx-auto flex flex-col gap-12 px-4', WIDTH)}>
          {isLoading && (
            <div className="flex flex-col gap-4" aria-hidden>
              <Skeleton className="h-6 w-56" />
              <Skeleton className="h-44 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
          )}

          {isError && !data && (
            <LoadErrorRetry
              message={t('documentsPage.loadError')}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          )}

          {!isLoading && !isError && groups.length === 0 && (
            <EmptyState framed icon={FileText} title={t('documentsPage.empty')} />
          )}

          {groups.length > 1 && (
            <nav aria-label={t('documentsPage.jumpTo')} className="-mb-4 flex flex-wrap gap-2">
              {groups.map(g => (
                <a key={g.category} href={`#${documentCategory(g.category).anchor}`}
                  className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent md:min-h-9">
                  {g.label}
                </a>
              ))}
            </nav>
          )}

          {groups.map(g => {
            const anchor = documentCategory(g.category).anchor
            return (
              <section key={g.category} id={anchor} aria-labelledby={`${anchor}-titulo`} className="flex scroll-mt-20 flex-col gap-4">
                <h2 id={`${anchor}-titulo`} className="text-2xl font-semibold tracking-tight text-foreground">{g.label}</h2>
                {g.category === CONVENCOES
                  ? <Conventions documents={g.documents} />
                  : <SimpleList documents={g.documents} />}
              </section>
            )
          })}
        </div>
      </section>
    </div>
  )
}
