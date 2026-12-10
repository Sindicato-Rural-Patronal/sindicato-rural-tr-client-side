import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import type { CourseSession } from '@/@types/course'
import { linkParts, sessionDayLabel, sessionTimeLabel, sessionsByDay } from '@/lib/course-schedule'
import { cn } from '@/lib/utils'

// Programação do curso (decisão 008, 8.3): um bloco por dia ("seg, 05/10") e uma
// linha por horário ("08:00–12:00 · Auditório"). O local externo traz a
// descrição em "Como chegar", que abre e fecha (<details>, sem JavaScript). Só
// para o curso BY_DAY: DAILY e CONTINUOUS continuam com "Horário" e "Local".

/** Descrição do local: links http(s) clicáveis, o resto texto puro do React. */
function PlaceDescription({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-line wrap-break-word text-muted-foreground">
      {linkParts(text).map((part, i) => part.href ? (
        <a
          key={i}
          href={part.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium break-all text-primary underline underline-offset-4"
        >
          {part.text}
        </a>
      ) : (
        <span key={i}>{part.text}</span>
      ))}
    </p>
  )
}

export function CourseSchedule({ sessions, className }: { sessions: CourseSession[]; className?: string }) {
  const { t } = useTranslation()
  return (
    <ol className={cn('flex flex-col gap-3', className)} aria-label={t('courseDetail.program')}>
      {sessionsByDay(sessions).map(day => (
        <li key={day.date} className="flex flex-col gap-1">
          <p className="num text-sm font-medium text-foreground">{sessionDayLabel(day.date)}</p>
          <ul className="flex flex-col gap-1.5">
            {day.sessions.map(session => (
              <li key={session.id} className="flex flex-col gap-0.5 text-sm">
                <p className="text-muted-foreground">
                  <span className="num">{sessionTimeLabel(session)}</span>
                  <span aria-hidden> · </span>
                  <span className="wrap-break-word">{session.place.name}</span>
                </p>
                {session.place.kind === 'EXTERNAL' && session.place.description && (
                  <details className="group">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-primary sm:min-h-8 [&::-webkit-details-marker]:hidden">
                      <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
                      {t('courseDetail.howToGetThere')}
                    </summary>
                    <div className="mt-1 border-l-2 border-border pl-3">
                      <PlaceDescription text={session.place.description} />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}
