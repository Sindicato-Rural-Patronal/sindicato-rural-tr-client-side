import { describe, it, expect } from 'vitest'
import { buildCourseBody } from '@/lib/course-body'
import type { CourseFormData } from '@/lib/schemas'
import type { ScheduleForm } from '@/lib/course-schedule'

// Criar e editar montam o mesmo corpo, mas campo em branco quer dizer coisas
// diferentes: na criação, "sem valor"; na edição, "apague o que estava gravado"
// (fora do PATCH a API mantém o valor antigo).

const programa: ScheduleForm = {
  start: '2026-12-01',
  days: [
    { key: 'd0', offset: 0, rows: [{ key: 'a', id: 's1', start: '08:00', end: '17:00', place: { kind: 'ROOM', roomId: 'r1' } }] },
    { key: 'd1', offset: 1, rows: [{ key: 'b', id: 's2', start: '08:00', end: '17:00', place: { kind: 'EXTERNAL', name: 'Sítio', description: '' } }] },
  ],
}

function form(over: Partial<CourseFormData> = {}): CourseFormData {
  return {
    name: 'Curso de Soja', description: 'Texto', status: 'PUBLIC',
    schedule: programa, seats: 20,
    price: 100, workloadHours: 8, minStudents: 5,
    regDeadlineDate: '2026-11-30', regDeadlineHour: '12:00',
    observations: 'Trazer bota', eventNumber: 'EVT-1',
    ...over,
  } as CourseFormData
}

describe('buildCourseBody: edição', () => {
  it('prazo, observações e número do evento esvaziados vão como null', () => {
    const body = buildCourseBody(form({ regDeadlineDate: '', regDeadlineHour: '', observations: '', eventNumber: '' }), true)
    expect(body.registrationDeadline).toBeNull()
    expect(body.observations).toBeNull()
    expect(body.eventNumber).toBeNull()
    // o corpo vai para o JSON com o null (não some)
    expect(JSON.parse(JSON.stringify(body))).toMatchObject({ registrationDeadline: null, observations: null, eventNumber: null })
  })

  it('campos preenchidos continuam indo com o valor', () => {
    const body = buildCourseBody(form(), true)
    expect(body).toMatchObject({
      registrationDeadline: '2026-11-30T12:00:00.000Z',
      observations: 'Trazer bota',
      eventNumber: 'EVT-1',
    })
  })

  it('só o campo esvaziado vai como null', () => {
    const body = buildCourseBody(form({ observations: '' }), true)
    expect(body.observations).toBeNull()
    expect(body.eventNumber).toBe('EVT-1')
    expect(body.registrationDeadline).toBe('2026-11-30T12:00:00.000Z')
  })

  it('preço, carga horária e mínimo esvaziados vão como null (a API grava 0)', () => {
    const body = buildCourseBody(form({ price: undefined, workloadHours: undefined, minStudents: undefined }), true)
    expect(body.price).toBeNull()
    expect(body.workloadHours).toBeNull()
    expect(body.minStudents).toBeNull()
  })

  it('vagas esvaziadas vão como null (volta para a capacidade da sala principal)', () => {
    expect(buildCourseBody(form({ seats: null }), true).seats).toBeNull()
    expect(buildCourseBody(form(), true).seats).toBe(20)
  })

  it('manda a programação inteira com os ids dos horários e o bloco derivado', () => {
    const body = buildCourseBody(form(), true)
    expect(body.schedule).toEqual([
      { id: 's1', startTime: '2026-12-01T08:00:00.000Z', endTime: '2026-12-01T17:00:00.000Z', roomId: 'r1' },
      { id: 's2', startTime: '2026-12-02T08:00:00.000Z', endTime: '2026-12-02T17:00:00.000Z', externalPlace: { name: 'Sítio' } },
    ])
    expect(body).toMatchObject({ startTime: '2026-12-01T08:00:00.000Z', endTime: '2026-12-02T17:00:00.000Z', roomId: 'r1' })
  })

  it('zero digitado continua sendo 0, não null', () => {
    const body = buildCourseBody(form({ price: 0, workloadHours: 0, minStudents: 0 }), true)
    expect(body).toMatchObject({ price: 0, workloadHours: 0, minStudents: 0 })
  })
})

describe('buildCourseBody: criação', () => {
  it('campo em branco fica fora do corpo, sem null', () => {
    const body = buildCourseBody(form({ regDeadlineDate: '', regDeadlineHour: '', observations: '', eventNumber: '' }), false)
    expect(body).not.toHaveProperty('registrationDeadline')
    expect(body).not.toHaveProperty('observations')
    expect(body).not.toHaveProperty('eventNumber')
  })

  it('números em branco também ficam fora, sem null', () => {
    const body = buildCourseBody(form({ price: undefined, workloadHours: undefined, minStudents: undefined }), false)
    expect(body).not.toHaveProperty('price')
    expect(body).not.toHaveProperty('workloadHours')
    expect(body).not.toHaveProperty('minStudents')
  })

  it('manda o horário de parede como ISO com Z, sem converter fuso, e sem os ids dos horários', () => {
    const body = buildCourseBody(form(), false)
    expect(body.startTime).toBe('2026-12-01T08:00:00.000Z')
    expect(body.endTime).toBe('2026-12-02T17:00:00.000Z')
    expect(body.schedule?.map(s => s.id)).toEqual([undefined, undefined])
    expect(body.schedule?.[0].startTime).toBe('2026-12-01T08:00:00.000Z')
  })

  it('vagas em branco ficam fora; curso sem sala não manda roomId', () => {
    const semSala: ScheduleForm = { start: '2026-12-01', days: [programa.days[1]] }
    const body = buildCourseBody(form({ seats: null, schedule: semSala }), false)
    expect(body).not.toHaveProperty('seats')
    expect(body).not.toHaveProperty('roomId')
  })
})
