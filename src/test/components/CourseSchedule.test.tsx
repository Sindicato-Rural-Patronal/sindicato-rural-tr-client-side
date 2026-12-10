import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@/i18n'
import { CourseSchedule } from '@/components/courses/CourseSchedule'
import { linkParts, placeCount, scheduleText } from '@/lib/course-schedule'
import type { CourseSession } from '@/@types/course'

// Programação do curso no site (decisão 008, 8.3).

const sessions: CourseSession[] = [
  { id: 's1', startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-05T12:00:00.000Z', place: { kind: 'ROOM', id: 'r1', name: 'Auditório', description: null } },
  { id: 's2', startTime: '2026-10-05T13:30:00.000Z', endTime: '2026-10-05T17:00:00.000Z', place: {
    kind: 'EXTERNAL', id: 'p1', name: 'Sítio São João',
    description: 'Estrada da Lagoa, km 4. Mapa: https://maps.example/sitio). <b>porteira</b> javascript:alert(1)',
  } },
  { id: 's3', startTime: '2026-10-06T19:00:00.000Z', endTime: '2026-10-07T00:00:00.000Z', place: { kind: 'ROOM', id: 'r1', name: 'Auditório', description: null } },
]

describe('linkParts', () => {
  it('só http(s) vira link; a pontuação do fim fica de fora; o resto é texto', () => {
    expect(linkParts('Mapa: https://maps.example/sitio). Fim')).toEqual([
      { text: 'Mapa: ' }, { text: 'https://maps.example/sitio', href: 'https://maps.example/sitio' }, { text: '). Fim' },
    ])
    expect(linkParts('javascript:alert(1) www.site.com')).toEqual([{ text: 'javascript:alert(1) www.site.com' }])
    expect(linkParts('')).toEqual([])
  })
})

describe('programação em texto', () => {
  it('scheduleText e placeCount', () => {
    expect(scheduleText(sessions)).toBe(
      'seg, 05/10: 08:00–12:00 · Auditório; 13:30–17:00 · Sítio São João\nter, 06/10: 19:00–24:00 · Auditório',
    )
    expect(placeCount(sessions)).toBe(2)
    expect(placeCount([sessions[0], sessions[2]])).toBe(1)
  })
})

describe('CourseSchedule', () => {
  it('um bloco por dia, uma linha por horário; "Como chegar" abre a descrição com o link seguro', async () => {
    const user = userEvent.setup()
    render(<CourseSchedule sessions={sessions} />)
    const dias = screen.getByRole('list', { name: 'Programação' })
    expect(within(dias).getByText('seg, 05/10')).toBeInTheDocument()
    expect(within(dias).getByText('ter, 06/10')).toBeInTheDocument()
    expect(screen.getByText('19:00–24:00')).toBeInTheDocument()
    expect(screen.getAllByText('Auditório')).toHaveLength(2)

    // Só o local externo com descrição tem "Como chegar".
    const comoChegar = screen.getByText('Como chegar')
    await user.click(comoChegar)
    const link = screen.getByRole('link', { name: 'https://maps.example/sitio' })
    expect(link).toHaveAttribute('href', 'https://maps.example/sitio')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // HTML da descrição fica como texto; nada além do http(s) vira link.
    expect(screen.getByText(/<b>porteira<\/b> javascript:alert\(1\)/)).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })
})
