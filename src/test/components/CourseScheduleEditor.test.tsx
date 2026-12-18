import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CourseScheduleEditor } from '@/components/courses/CourseScheduleEditor'
import { placeUsageNotice, validateSchedule, type ScheduleForm } from '@/lib/course-schedule'

// O editor da programação (decisão 008, 8.1). A lógica é testada em
// lib/course-schedule; aqui, os botões e os avisos da tela.

const places = vi.hoisted(() => ({
  data: [{ id: 'p1', name: 'Sítio São João', description: 'Estrada da Lagoa, km 4', courseCount: 3, lastUsedAt: '2026-10-01T08:00:00.000Z' }],
}))

vi.mock('@/hooks/useExternalPlaces', () => ({
  useExternalPlaces: () => ({ data: places.data, isError: false, isFetching: false, refetch: vi.fn() }),
}))

// DatePicker real = Radix Popover (frágil no jsdom); o editor só precisa do "AAAA-MM-DD".
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ value, onChange, id, disabled }: { value: string; onChange: (v: string) => void; id?: string; disabled?: boolean }) => (
    <input type="date" data-testid="date-picker" id={id} disabled={disabled} value={value} onChange={e => onChange(e.target.value)} />
  ),
}))

const ROOMS = [{ id: 'sala-aud', name: 'Auditório', maxCapacity: 30 }, { id: 'sala-1', name: 'Sala 1', maxCapacity: 12 }]

function Harness({ initial, conflicts = {}, showErrors = false }: {
  initial: ScheduleForm
  conflicts?: Record<string, string>
  showErrors?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <CourseScheduleEditor
        value={value}
        onChange={setValue}
        rooms={ROOMS}
        issues={validateSchedule(value)}
        showErrors={showErrors}
        conflicts={conflicts}
      />
      <output data-testid="estado">{JSON.stringify(value)}</output>
    </>
  )
}

const estado = () => JSON.parse(screen.getByTestId('estado').textContent ?? '{}') as ScheduleForm

function umDia(rows: ScheduleForm['days'][number]['rows']): ScheduleForm {
  return { start: '2026-10-05', days: [{ key: 'd0', offset: 0, rows }] }
}

describe('CourseScheduleEditor', () => {
  it('mostra o dia, o total e as linhas; "Adicionar horário" começa no término da anterior', async () => {
    const user = userEvent.setup()
    render(<Harness initial={umDia([{ key: 'a', start: '08:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-aud' } }])} />)
    expect(screen.getByText('seg, 05/10')).toBeInTheDocument()
    expect(screen.getByText('1 dia · 4 h')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Adicionar horário/ }))
    const rows = estado().days[0].rows
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ start: '12:00', end: '', place: { kind: 'ROOM', roomId: 'sala-aud' } })
  })

  it('"Copiar o último dia" e "Adicionar dia" criam o dia seguinte', async () => {
    const user = userEvent.setup()
    render(<Harness initial={umDia([{ key: 'a', start: '08:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-1' } }])} />)
    await user.click(screen.getByRole('button', { name: /Copiar o último dia/ }))
    expect(screen.getByText('ter, 06/10')).toBeInTheDocument()
    expect(screen.getByText('2 dias · 8 h')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Adicionar dia/ }))
    expect(screen.getByText('qua, 07/10')).toBeInTheDocument()
    expect(estado().days[2].rows[0]).toMatchObject({ start: '', end: '', place: { kind: 'ROOM', roomId: 'sala-1' } })
  })

  it('"Copiar o dia anterior" pede confirmação quando o dia já tem horários', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{
      start: '2026-10-05',
      days: [
        { key: 'd0', offset: 0, rows: [{ key: 'a', start: '08:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-aud' } }] },
        { key: 'd1', offset: 1, rows: [{ key: 'b', start: '14:00', end: '15:00', place: { kind: 'ROOM', roomId: 'sala-1' } }] },
      ],
    }} />)
    await user.click(screen.getByRole('button', { name: /Copiar o dia anterior/ }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Os horários deste dia vão ser trocados pelos do dia anterior.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Copiar' }))
    await waitFor(() => expect(estado().days[1].rows).toMatchObject([{ start: '08:00', end: '12:00', place: { roomId: 'sala-aud' } }]))
  })

  it('o "24:00" dos cursos convertidos fica como está, com "Alterar"', async () => {
    const user = userEvent.setup()
    render(<Harness initial={umDia([{ key: 'a', id: 's1', start: '19:00', end: '24:00', place: { kind: 'ROOM', roomId: 'sala-aud' } }])} />)
    expect(screen.getByText('24:00')).toBeInTheDocument()
    expect(screen.getByText('1 dia · 5 h')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Alterar' }))
    expect(estado().days[0].rows[0].end).toBe('')
  })

  it('avisos: o da linha com início e término já aparece; o resto só depois de tentar salvar', () => {
    const initial = umDia([
      { key: 'a', start: '14:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-aud' } },
      { key: 'b', start: '', end: '', place: { kind: 'ROOM', roomId: '' } },
    ])
    const { unmount } = render(<Harness initial={initial} />)
    expect(screen.getByText('No dia 05/10, o horário que começa às 14:00 precisa terminar depois do início.')).toBeInTheDocument()
    expect(screen.queryByText('No dia 05/10, preencha o início e o término do horário.')).not.toBeInTheDocument()
    unmount()
    render(<Harness initial={initial} showErrors />)
    expect(screen.getByText('No dia 05/10, preencha o início e o término do horário.')).toBeInTheDocument()
  })

  it('o conflito de sala aparece na linha, que fica marcada para o "Ver o horário" do formulário', () => {
    render(<Harness
      initial={umDia([
        { key: 'a', start: '08:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-aud' } },
        { key: 'b', start: '14:00', end: '12:00', place: { kind: 'ROOM', roomId: 'sala-1' } },
      ])}
      conflicts={{ a: 'Sala Auditório ocupada: Reunião "Diretoria" (05/10, 10:00–11:00).' }}
    />)
    const conflito = screen.getByText('Sala Auditório ocupada: Reunião "Diretoria" (05/10, 10:00–11:00).')
    expect(conflito).toHaveAttribute('role', 'alert')
    const linha = conflito.closest('li')!
    expect(linha).toHaveAttribute('data-conflito')
    expect(linha).toHaveAttribute('tabindex', '-1')
    // Aviso da validação também marca a linha, mas não é conflito: o "Ver o horário" não vai até ela.
    const outra = screen.getByText('No dia 05/10, o horário que começa às 14:00 precisa terminar depois do início.').closest('li')!
    expect(outra).not.toHaveAttribute('data-conflito')
    expect(outra).not.toHaveAttribute('tabindex')
  })

  it('local externo: sugestão preenche nome e descrição, com os avisos embaixo da descrição', async () => {
    const user = userEvent.setup()
    render(<Harness initial={umDia([{ key: 'a', start: '08:00', end: '12:00', place: { kind: 'ROOM', roomId: '' } }])} />)
    await user.selectOptions(screen.getByLabelText('Local'), '__externo__')
    const nome = screen.getByLabelText('Nome do local')
    await user.click(nome)
    await user.click(await screen.findByRole('button', { name: /Sítio São João/ }))
    expect(estado().days[0].rows[0].place).toEqual({ kind: 'EXTERNAL', name: 'Sítio São João', description: 'Estrada da Lagoa, km 4' })
    expect(screen.getByLabelText('Descrição')).toHaveAttribute('placeholder', 'Endereço, ponto de referência, contato, link do mapa')
    expect(screen.getByText('Aparece no site do curso para quem vai se inscrever.')).toBeInTheDocument()
    expect(screen.getByText('Usado em 3 cursos: mudar a descrição muda em todos.')).toBeInTheDocument()
  })

  it('nome digitado igual a uma sugestão (sem acento nem maiúscula) usa o lugar que já existe', async () => {
    const user = userEvent.setup()
    render(<Harness initial={umDia([{ key: 'a', start: '08:00', end: '12:00', place: { kind: 'EXTERNAL', name: '', description: '' } }])} />)
    await user.type(screen.getByLabelText('Nome do local'), 'sitio sao joao')
    fireEvent.blur(screen.getByLabelText('Nome do local'))
    await waitFor(() => expect(estado().days[0].rows[0].place).toEqual({
      kind: 'EXTERNAL', name: 'Sítio São João', description: 'Estrada da Lagoa, km 4',
    }))
  })

  it('placeUsageNotice não conta o próprio curso', () => {
    expect(placeUsageNotice(1, true)).toBeNull()
    expect(placeUsageNotice(1, false)).toBe('Usado em 1 curso: mudar a descrição muda em todos.')
    expect(placeUsageNotice(3, true)).toBe('Usado em 3 cursos: mudar a descrição muda em todos.')
  })
})
