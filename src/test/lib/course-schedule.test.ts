import { describe, it, expect } from 'vitest'
import type { Course, CourseSession } from '@/@types/course'
import {
  addDay, addRow, conflictMessage, conflictsOf, copyDay, copyLastDay, dayHasContent, dayHeading, dayPlacesLabel,
  dayTimesLabel, emptySchedule, entriesFromBlock, isByDay, mainRoom, normalizePlaceName, removeDay, rowSignature,
  scheduleForDuplicate, scheduleFromCourse, scheduleFromSessions, scheduleSummary, scheduleToBody, seatsHint,
  sessionsByDay, setDayDate, setPlaceDescription, shiftSchedule, sumHours, updateRow, validateSchedule,
  validateSeats, type ScheduleForm, type ScheduleRowForm,
} from '@/lib/course-schedule'

// Decisão 008: o editor da programação, o corpo da API e a leitura do site.

const ROOMS = [
  { id: 'sala-aud', name: 'Auditório', maxCapacity: 30 },
  { id: 'sala-1', name: 'Sala 1', maxCapacity: 12 },
]

function row(start: string, end: string, place: ScheduleRowForm['place'] = { kind: 'ROOM', roomId: 'sala-aud' }, id?: string): ScheduleRowForm {
  return { key: `r-${Math.random().toString(36).slice(2)}`, ...(id ? { id } : {}), start, end, place }
}

function form(start: string, days: { offset: number; rows: ScheduleRowForm[] }[]): ScheduleForm {
  return { start, days: days.map((d, i) => ({ key: `d${i}`, ...d })) }
}

const sitio = (description = 'Estrada da Lagoa, km 4') =>
  ({ kind: 'EXTERNAL' as const, name: 'Sítio São João', description })

function session(id: string, start: string, end: string, place: CourseSession['place'] = { kind: 'ROOM', id: 'sala-aud', name: 'Auditório', description: null }): CourseSession {
  return { id, startTime: start, endTime: end, place }
}

describe('entriesFromBlock — a regra da conversão (mesmos casos do ensaio)', () => {
  it('1 dia vira um horário idêntico', () => {
    expect(entriesFromBlock('2026-10-05T08:00:00.000Z', '2026-10-05T17:00:00.000Z')).toEqual([
      { startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-05T17:00:00.000Z' },
    ])
  })

  it('3 dias com o mesmo horário viram um horário por dia', () => {
    expect(entriesFromBlock('2026-10-05T08:00:00.000Z', '2026-10-07T17:00:00.000Z')).toEqual([
      { startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-05T17:00:00.000Z' },
      { startTime: '2026-10-06T08:00:00.000Z', endTime: '2026-10-06T17:00:00.000Z' },
      { startTime: '2026-10-07T08:00:00.000Z', endTime: '2026-10-07T17:00:00.000Z' },
    ])
  })

  it('horário que vira a meia-noite é o bloco contínuo cortado na meia-noite', () => {
    expect(entriesFromBlock('2026-10-05T19:00:00.000Z', '2026-10-07T17:00:00.000Z')).toEqual([
      { startTime: '2026-10-05T19:00:00.000Z', endTime: '2026-10-06T00:00:00.000Z' },
      { startTime: '2026-10-06T00:00:00.000Z', endTime: '2026-10-07T00:00:00.000Z' },
      { startTime: '2026-10-07T00:00:00.000Z', endTime: '2026-10-07T17:00:00.000Z' },
    ])
  })

  it('vários dias terminando às 00:00: pedaço de duração zero não entra', () => {
    expect(entriesFromBlock('2026-10-05T08:00:00.000Z', '2026-10-07T00:00:00.000Z')).toEqual([
      { startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-06T00:00:00.000Z' },
      { startTime: '2026-10-06T00:00:00.000Z', endTime: '2026-10-07T00:00:00.000Z' },
    ])
  })

  it('término antes ou igual ao início não gera horário', () => {
    expect(entriesFromBlock('2026-10-05T17:00:00.000Z', '2026-10-05T08:00:00.000Z')).toEqual([])
    expect(entriesFromBlock('2026-10-05T08:00:00.000Z', '2026-10-05T08:00:00.000Z')).toEqual([])
  })

  it('curso de 60 dias gera 60 horários', () => {
    expect(entriesFromBlock('2026-10-01T08:00:00.000Z', '2026-11-29T12:00:00.000Z')).toHaveLength(60)
  })
})

describe('montar o editor', () => {
  it('agrupa os horários da API por dia, com o "24:00" da meia-noite e o id só na edição', () => {
    const f = scheduleFromSessions([
      session('s2', '2026-10-05T13:30:00.000Z', '2026-10-05T17:00:00.000Z'),
      session('s1', '2026-10-05T08:00:00.000Z', '2026-10-05T12:00:00.000Z'),
      session('s3', '2026-10-07T19:00:00.000Z', '2026-10-08T00:00:00.000Z', { kind: 'EXTERNAL', id: 'p1', name: 'Sítio São João', description: null }),
    ], true)
    expect(f.start).toBe('2026-10-05')
    expect(f.days.map(d => d.offset)).toEqual([0, 2])
    expect(f.days[0].rows.map(r => [r.id, r.start, r.end])).toEqual([['s1', '08:00', '12:00'], ['s2', '13:30', '17:00']])
    expect(f.days[1].rows[0]).toMatchObject({ id: 's3', start: '19:00', end: '24:00', place: { kind: 'EXTERNAL', name: 'Sítio São João', description: '' } })
    expect(dayHeading(f, f.days[0])).toBe('seg, 05/10')
  })

  it('scheduleFromCourse: sem `schedule` (API antiga) monta pelo bloco, com a sala pelo nome', () => {
    const course = {
      startDate: '2026-08-10', endDate: '2026-08-12', startTime: '08:00', endTime: '17:00', location: 'Auditório',
    } as Course
    const f = scheduleFromCourse(course, ROOMS)
    expect(f.start).toBe('2026-08-10')
    expect(f.days).toHaveLength(3)
    expect(f.days.every(d => d.rows[0].place.kind === 'ROOM' && d.rows[0].place.roomId === 'sala-aud' && !d.rows[0].id)).toBe(true)
    expect(sumHours(f)).toBe(27)
  })

  it('duplicar copia horários e lugares, sem ids e sem a data do primeiro dia', () => {
    const course = {
      startDate: '2026-10-05', endDate: '2026-10-06', startTime: '08:00', endTime: '12:00', location: 'Vários locais',
      schedule: [
        session('s1', '2026-10-05T08:00:00.000Z', '2026-10-05T12:00:00.000Z'),
        session('s2', '2026-10-06T08:00:00.000Z', '2026-10-06T12:00:00.000Z', { kind: 'EXTERNAL', id: 'p1', name: 'Sítio', description: 'Porteira azul' }),
      ],
    } as Course
    const f = scheduleForDuplicate(course, ROOMS)
    expect(f.start).toBe('')
    expect(f.days.map(d => d.offset)).toEqual([0, 1])
    expect(f.days.flatMap(d => d.rows).every(r => !r.id)).toBe(true)
    expect(dayHeading(f, f.days[1])).toBe('Dia 2')
    expect(validateSchedule(f)[0].message).toBe('Escolha a data do primeiro dia.')
  })
})

describe('mudanças do editor', () => {
  it('shiftSchedule ("Começa em") muda todas as datas mantendo a distância', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00')] }, { offset: 2, rows: [row('08:00', '12:00')] }])
    const g = shiftSchedule(f, '2026-11-02')
    expect(scheduleToBody(g, false).schedule.map(s => s.startTime)).toEqual(['2026-11-02T08:00:00.000Z', '2026-11-04T08:00:00.000Z'])
  })

  it('copyDay troca as linhas do dia pelas do dia anterior, sem os ids', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('08:00', '12:00', undefined, 's1'), row('13:30', '17:00', sitio(), 's2')] },
      { offset: 1, rows: [row('09:00', '10:00', undefined, 's3')] },
    ])
    const g = copyDay(f, 'd1')
    expect(g.days[1].rows.map(r => [r.start, r.end, r.place.kind, r.id])).toEqual([
      ['08:00', '12:00', 'ROOM', undefined], ['13:30', '17:00', 'EXTERNAL', undefined],
    ])
    expect(g.days[0]).toBe(f.days[0])
    expect(copyDay(f, 'd0')).toBe(f) // o primeiro dia não tem anterior
    expect(dayHasContent(f.days[1])).toBe(true)
    expect(dayHasContent({ key: 'x', offset: 0, rows: [row('', '', { kind: 'ROOM', roomId: '' })] })).toBe(false)
  })

  it('addDay e copyLastDay criam o dia seguinte ao último', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00', sitio())] }])
    const g = addDay(f)
    expect(g.days[1]).toMatchObject({ offset: 1, rows: [{ start: '', end: '', place: { kind: 'EXTERNAL', name: 'Sítio São João' } }] })
    const h = copyLastDay(f)
    expect(h.days[1]).toMatchObject({ offset: 1, rows: [{ start: '08:00', end: '12:00' }] })
    expect(scheduleSummary(h)).toBe('2 dias · 8 h')
  })

  it('addRow começa no término da linha anterior, no mesmo local, com o término vazio', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00', sitio())] }])
    const g = addRow(f, 'd0')
    expect(g.days[0].rows[1]).toMatchObject({ start: '12:00', end: '', place: { kind: 'EXTERNAL', name: 'Sítio São João' } })
  })

  it('setDayDate junta com o dia que já existe e o "Começa em" acompanha o primeiro dia', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('08:00', '12:00')] },
      { offset: 1, rows: [row('08:00', '12:00')] },
      { offset: 2, rows: [row('13:00', '17:00')] },
    ])
    const merged = setDayDate(f, 'd2', '2026-10-06')
    expect(merged.days.map(d => [d.offset, d.rows.length])).toEqual([[0, 1], [1, 2]])
    const moved = setDayDate(f, 'd0', '2026-10-10')
    expect(moved.start).toBe('2026-10-06')
    expect(moved.days.map(d => d.offset)).toEqual([0, 1, 4])
    const removed = removeDay(f, 'd0')
    expect(removed.start).toBe('2026-10-06')
    expect(removed.days.map(d => d.offset)).toEqual([0, 1])
  })

  it('a descrição muda em todas as linhas do mesmo local externo', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('08:00', '12:00', sitio(''))] },
      { offset: 1, rows: [row('08:00', '12:00', { kind: 'EXTERNAL', name: 'sitio sao  joao ', description: '' })] },
    ])
    const g = setPlaceDescription(f, f.days[0].rows[0].key, 'Porteira azul')
    expect(g.days.flatMap(d => d.rows).map(r => r.place.kind === 'EXTERNAL' && r.place.description)).toEqual(['Porteira azul', 'Porteira azul'])
    expect(normalizePlaceName('  Sítio   São João ')).toBe('sitio sao joao')
  })
})

describe('sumHours', () => {
  it('soma só os horários completos, com fração', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('08:00', '12:00'), row('13:30', '17:00'), row('18:00', '')] },
      { offset: 1, rows: [row('19:00', '24:00')] },
    ])
    expect(sumHours(f)).toBe(12.5)
    expect(scheduleSummary(f)).toBe('2 dias · 12,5 h')
  })
})

describe('validateSchedule — as mensagens da API', () => {
  const msgs = (f: ScheduleForm) => validateSchedule(f).map(i => i.message)

  it('programação vazia', () => {
    expect(msgs({ start: '2026-10-05', days: [] })).toEqual(['Adicione pelo menos um horário na programação.'])
  })

  it('término, lugar, nome e descrição do local externo', () => {
    const f = form('2026-10-05', [{
      offset: 0, rows: [
        row('14:00', '12:00'),
        row('', '10:00'),
        row('08:00', '09:00', { kind: 'ROOM', roomId: '' }),
        row('09:00', '10:00', { kind: 'EXTERNAL', name: 'X', description: '' }),
        row('10:00', '11:00', { kind: 'EXTERNAL', name: 'Sítio', description: 'a'.repeat(2001) }),
      ],
    }])
    expect(msgs(f)).toEqual([
      'No dia 05/10, o horário que começa às 14:00 precisa terminar depois do início.',
      'No dia 05/10, preencha o início e o término do horário.',
      'No dia 05/10, das 08:00 às 09:00: escolha uma sala do Sindicato ou um local externo.',
      'Dê um nome ao local externo (de 2 a 120 letras).',
      'A descrição do local externo passa de 2.000 letras.',
    ])
  })

  it('dois horários sobrepostos, mesmo em lugares diferentes; encostado pode', () => {
    const f = form('2026-10-05', [{
      offset: 0, rows: [row('08:00', '12:00'), row('12:00', '13:00'), row('10:00', '11:00', sitio())],
    }])
    expect(msgs(f)).toEqual(['Dois horários se sobrepõem no dia 05/10: 08:00–12:00 e 10:00–11:00.'])
    expect(validateSchedule(f)[0].rowKey).toBe(f.days[0].rows[2].key)
  })

  it('o mesmo local com duas descrições; a vazia não conta', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('08:00', '12:00', sitio('A'))] },
      { offset: 1, rows: [row('08:00', '12:00', { kind: 'EXTERNAL', name: 'sitio sao joao', description: 'B' })] },
      { offset: 2, rows: [row('08:00', '12:00', sitio(''))] },
    ])
    expect(msgs(f)).toEqual(['O local externo "Sítio São João" aparece com duas descrições diferentes. Deixe uma só.'])
  })

  it('mais de um ano entre o primeiro e o último dia', () => {
    const f = form('2026-01-01', [{ offset: 0, rows: [row('08:00', '12:00')] }, { offset: 366, rows: [row('08:00', '12:00')] }])
    expect(msgs(f)).toEqual(['A programação passa de um ano. Confira as datas.'])
  })

  it('programação certa não tem questão', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00'), row('13:30', '17:00', sitio())] }])
    expect(validateSchedule(f)).toEqual([])
  })
})

describe('vagas (6.8)', () => {
  it('seatsHint: a sala principal é a do primeiro horário em sala; sem sala, obrigatório', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('07:00', '08:00', sitio()), row('08:00', '12:00', { kind: 'ROOM', roomId: 'sala-1' })] },
      { offset: 1, rows: [row('08:00', '12:00')] },
    ])
    expect(mainRoom(f)?.roomId).toBe('sala-1')
    expect(seatsHint(ROOMS, f)).toEqual({ required: false, placeholder: 'Vazio = capacidade da sala Sala 1 (12)', roomCapacity: 12 })
    const externo = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00', sitio())] }])
    expect(seatsHint(ROOMS, externo)).toEqual({ required: true, placeholder: 'Obrigatório: o curso não usa sala do Sindicato', roomCapacity: null })
    expect(seatsHint(ROOMS, form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00')] }])).placeholder)
      .toBe('Vazio = capacidade da sala Auditório (30)')
  })

  it('validateSeats usa as mensagens da API', () => {
    const comSala = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00')] }])
    const semSala = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00', sitio())] }])
    expect(validateSeats(null, comSala)).toBeNull()
    expect(validateSeats(null, semSala)).toBe('Informe o número de vagas: o curso não usa sala do Sindicato.')
    expect(validateSeats(0, comSala)).toBe('As vagas precisam ser um número inteiro maior que zero.')
    expect(validateSeats(2.5, comSala)).toBe('As vagas precisam ser um número inteiro maior que zero.')
    expect(validateSeats(10_001, comSala)).toBe('As vagas vão até 10.000.')
    expect(validateSeats(15, semSala)).toBeNull()
  })
})

describe('scheduleToBody', () => {
  it('manda em ordem de início, com a meia-noite no dia seguinte, os ids na edição e o bloco derivado', () => {
    const f = form('2026-10-05', [
      { offset: 0, rows: [row('13:30', '17:00', sitio(''), 's2'), row('08:00', '12:00', { kind: 'ROOM', roomId: 'sala-1' }, 's1')] },
      { offset: 1, rows: [row('19:00', '24:00')] },
    ])
    const body = scheduleToBody(f, true)
    expect(body.schedule).toEqual([
      { id: 's1', startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-05T12:00:00.000Z', roomId: 'sala-1' },
      { id: 's2', startTime: '2026-10-05T13:30:00.000Z', endTime: '2026-10-05T17:00:00.000Z', externalPlace: { name: 'Sítio São João' } },
      { startTime: '2026-10-06T19:00:00.000Z', endTime: '2026-10-07T00:00:00.000Z', roomId: 'sala-aud' },
    ])
    expect(body.rowKeys).toEqual([f.days[0].rows[1].key, f.days[0].rows[0].key, f.days[1].rows[0].key])
    expect(body).toMatchObject({ startTime: '2026-10-05T08:00:00.000Z', endTime: '2026-10-07T00:00:00.000Z', roomId: 'sala-1' })
    expect(scheduleToBody(f, false).schedule.some(s => s.id)).toBe(false)
  })

  it('curso todo em local externo não manda roomId; a descrição vai sem espaços nas pontas', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00', { kind: 'EXTERNAL', name: '  Sítio   Novo ', description: ' Porteira ' })] }])
    const body = scheduleToBody(f, false)
    expect(body.roomId).toBeUndefined()
    expect(body.schedule[0].externalPlace).toEqual({ name: 'Sítio Novo', description: 'Porteira' })
  })
})

describe('conflitos', () => {
  it('conflictsOf lê o corpo do erro e conflictMessage escreve a linha', () => {
    const data = {
      error: 'No dia 06/10…',
      conflicts: [{
        index: 1, startTime: '2026-10-06T08:00:00.000Z', endTime: '2026-10-06T12:00:00.000Z', roomId: 'sala-aud', roomName: 'Auditório',
        occupant: { kind: 'MEETING', id: 'b1', title: 'Diretoria', startTime: '2026-10-06T10:00:00.000Z', endTime: '2026-10-06T11:00:00.000Z' },
      }, { nada: true }],
    }
    const list = conflictsOf(data)
    expect(list).toHaveLength(1)
    expect(conflictMessage(list[0])).toBe('Sala Auditório ocupada: Reunião "Diretoria" (06/10, 10:00–11:00).')
    expect(conflictsOf({ error: 'x' })).toEqual([])
    expect(conflictsOf(null)).toEqual([])
  })

  it('a assinatura da linha muda quando a linha muda', () => {
    const f = form('2026-10-05', [{ offset: 0, rows: [row('08:00', '12:00')] }])
    const key = f.days[0].rows[0].key
    const before = rowSignature(f, key)
    expect(rowSignature(updateRow(f, key, { end: '11:00' }), key)).not.toBe(before)
    expect(rowSignature(shiftSchedule(f, '2026-10-06'), key)).not.toBe(before)
    expect(rowSignature(f, key)).toBe(before)
  })
})

describe('leitura (site e PDFs)', () => {
  const sessions = [
    session('s3', '2026-10-06T08:00:00.000Z', '2026-10-06T17:00:00.000Z', { kind: 'EXTERNAL', id: 'p1', name: 'Sítio São João', description: 'Porteira' }),
    session('s1', '2026-10-05T08:00:00.000Z', '2026-10-05T12:00:00.000Z'),
    session('s2', '2026-10-05T13:30:00.000Z', '2026-10-05T17:00:00.000Z', { kind: 'EXTERNAL', id: 'p1', name: 'Sítio São João', description: 'Porteira' }),
  ]

  it('agrupa por dia e escreve os horários e os lugares do dia', () => {
    const days = sessionsByDay(sessions)
    expect(days.map(d => d.date)).toEqual(['2026-10-05', '2026-10-06'])
    expect(dayTimesLabel(days[0].sessions)).toBe('08:00–12:00 e 13:30–17:00')
    expect(dayPlacesLabel(days[0].sessions)).toBe('Auditório; Sítio São João')
    expect(dayTimesLabel(days[1].sessions)).toBe('08:00–17:00')
  })

  it('isByDay: só o BY_DAY com horários mostra a lista dia a dia', () => {
    expect(isByDay({ scheduleKind: 'BY_DAY', schedule: sessions })).toBe(true)
    expect(isByDay({ scheduleKind: 'DAILY', schedule: sessions })).toBe(false)
    expect(isByDay({ scheduleKind: undefined, schedule: undefined })).toBe(false)
    expect(isByDay({ scheduleKind: 'BY_DAY', schedule: [] })).toBe(false)
  })

  it('emptySchedule: um dia sem data com uma linha vazia', () => {
    const f = emptySchedule()
    expect(f.start).toBe('')
    expect(f.days).toHaveLength(1)
    expect(f.days[0].rows).toHaveLength(1)
  })
})
