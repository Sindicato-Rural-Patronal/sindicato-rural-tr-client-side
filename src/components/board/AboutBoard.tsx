import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/components/InitialsAvatar'
import { LoadErrorRetry } from '@/components/LoadErrorRetry'
import { Skeleton } from '@/components/ui/skeleton'
import { usePublicBoard } from '@/hooks/useBoard'
import { publicBoardHasMembers, splitPublicGroup, type PublicBoardMember } from '@/lib/board'
import { formatDateFromString } from '@/utils/format-data-from-string'
import { cn } from '@/lib/utils'

// Seção "Diretoria" da página Sobre (decisão 009, 5.2): a gestão atual, um bloco
// por grupo, titulares em cartões (o desenho de "Nossa equipe" da página Contato,
// sem e-mail nem telefone) e suplentes em linhas compactas. A foto só vem da API
// quando a equipe ligou "Mostrar a foto no site" (com a autorização de uso de
// imagem); sem ela, as iniciais. Sem gestão atual, ou sem membros, a seção não
// existe (como a galeria vazia).

/** Foto com `loading="lazy"` (o avatar é gravado como veio e pode ser grande), ou as iniciais. */
function MemberPhoto({ member, size }: { member: PublicBoardMember; size: 'sm' | 'lg' }) {
  if (member.photo) {
    return (
      <img
        src={member.photo}
        alt={member.name}
        loading="lazy"
        className={cn('shrink-0 rounded-full border border-border object-cover', size === 'lg' ? 'size-16' : 'size-10')}
      />
    )
  }
  return <InitialsAvatar name={member.name} size={size === 'lg' ? 'lg' : 'md'} className="border border-border font-semibold" />
}

export function AboutBoard() {
  const { t } = useTranslation()
  const { data, isLoading, isError, isFetching, refetch } = usePublicBoard()

  // A diretoria chega depois da navegação: com /sobre#diretoria, rola até ela quando existir.
  useEffect(() => {
    if (isLoading || window.location.hash !== '#diretoria') return
    document.getElementById('diretoria')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [isLoading])

  const hasMembers = publicBoardHasMembers(data)
  // Sem gestão atual ou sem ninguém nela, a seção não existe (o visitante não sente falta).
  if (!isLoading && !(isError && !data) && !hasMembers) return null

  const term = data?.term ?? null

  return (
    <section id="diretoria" aria-labelledby="diretoria-titulo" className="scroll-mt-20 border-t border-border py-12 md:py-16">
      <div className="container mx-auto flex max-w-5xl flex-col gap-10 px-4">
        <div>
          <h2 id="diretoria-titulo" className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            {t('aboutPage.board.title')}
          </h2>
          {term && (
            <p className="mt-1 text-sm text-muted-foreground">
              {t('aboutPage.board.term', {
                name: term.name,
                start: formatDateFromString(term.startDate),
                end: formatDateFromString(term.endDate),
              })}
            </p>
          )}
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4">
                <Skeleton className="size-16 shrink-0 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        )}

        {isError && !data && (
          <LoadErrorRetry variant="inline" onRetry={() => void refetch()} retrying={isFetching} />
        )}

        {hasMembers && (data?.groups ?? []).filter(g => (g.members ?? []).length > 0).map(group => {
          const { holders, substitutes } = splitPublicGroup(group)
          return (
            <div key={group.section} className="flex flex-col gap-4">
              <h3 className="text-xl font-semibold text-foreground">{group.label}</h3>
              {holders.length > 0 && (
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {holders.map((m, i) => (
                    <li key={`${m.name}-${i}`} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4">
                      <MemberPhoto member={m} size="lg" />
                      <div className="flex min-w-0 flex-col gap-1">
                        {/* Nome inteiro em até duas linhas, como em "Nossa equipe". */}
                        <p className="line-clamp-2 font-semibold leading-snug wrap-break-word text-foreground" title={m.name}>{m.name}</p>
                        {m.position && <p className="text-sm text-muted-foreground">{m.position}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {substitutes.length > 0 && (
                <div className="flex flex-col gap-3">
                  <h4 className="text-base font-semibold text-foreground">{t('aboutPage.board.substitutes')}</h4>
                  <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                    {substitutes.map((m, i) => (
                      <li key={`${m.name}-${i}`} className="flex items-center gap-3">
                        <MemberPhoto member={m} size="sm" />
                        <div className="flex min-w-0 flex-col">
                          <p className="line-clamp-2 text-sm font-medium leading-snug wrap-break-word text-foreground" title={m.name}>{m.name}</p>
                          {m.position && <p className="text-xs text-muted-foreground">{m.position}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
