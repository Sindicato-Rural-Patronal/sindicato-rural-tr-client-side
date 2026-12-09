import { describe, it, expect } from 'vitest'
import {
  addDaysYmd, brasiliaToday, daysBetweenYmd, nowWallClock, toWallIso, wallDate, wallDateMonthShort,
  wallDayLabel, wallEndLabel, wallTime, weekdayShort,
} from '@/lib/brasilia-time'
import { brasiliaToday as brasiliaTodayDeCourseStatus } from '@/utils/course-status'
import { nowWallClock as nowWallClockDeNews } from '@/lib/news-schedule'
import { wallDate as wallDateDaAgenda } from '@/lib/agenda'

// Decisão 004: "agora" e "hoje" de Brasília com Intl, os dígitos lidos sem fuso.

const MENOS_3H = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString()

describe('brasilia-time', () => {
  it('em 2026 dá o mesmo que o −3 h fixo de antes', () => {
    for (const iso of ['2026-01-01T00:00:00.000Z', '2026-06-15T12:34:56.789Z', '2026-10-05T02:59:59.999Z', '2026-12-31T23:00:00.000Z']) {
      const d = new Date(iso)
      expect(nowWallClock(d)).toBe(MENOS_3H(d))
      expect(brasiliaToday(d)).toBe(MENOS_3H(d).slice(0, 10))
    }
  })

  it('23h30 de Brasília (02h30 UTC do dia seguinte) ainda é hoje', () => {
    const d = new Date('2026-10-06T02:30:00.000Z')
    expect(brasiliaToday(d)).toBe('2026-10-05')
    expect(nowWallClock(d)).toBe('2026-10-05T23:30:00.000Z')
  })

  it('fim às 00:00 do dia seguinte aparece como "24:00"', () => {
    expect(wallEndLabel('2026-10-06T00:00:00.000Z', '2026-10-05T19:00:00.000Z')).toBe('24:00')
    expect(wallEndLabel('2026-10-06T00:00:00.000Z')).toBe('24:00')
    expect(wallEndLabel('2026-10-05T17:00:00.000Z', '2026-10-05T08:00:00.000Z')).toBe('17:00')
  })

  it('lê os dígitos do ISO sem converter fuso', () => {
    expect(wallDate('2026-10-05T01:00:00.000Z')).toBe('2026-10-05')
    expect(wallTime('2026-10-05T01:00:00.000Z')).toBe('01:00')
    expect(toWallIso('2026-10-05', '08:00')).toBe('2026-10-05T08:00:00.000Z')
    expect(wallDayLabel('2026-10-05T08:00:00.000Z')).toBe('05/10')
    expect(wallDayLabel('2026-10-05')).toBe('05/10')
    // Notícia publicada à 1h: continua no dia 05 (SR-164, item 3c da 004).
    expect(wallDateMonthShort('2026-10-05T01:00:00.000Z')).toBe('05 de out. de 2026')
  })

  it('soma e conta dias e diz o dia da semana', () => {
    expect(addDaysYmd('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDaysYmd('2026-03-01', -1)).toBe('2026-02-28')
    expect(daysBetweenYmd('2026-10-05', '2026-10-07')).toBe(2)
    expect(daysBetweenYmd('2026-10-07', '2026-10-05')).toBe(-2)
    expect(weekdayShort('2026-10-05')).toBe('seg')
    expect(weekdayShort('2026-10-10')).toBe('sáb')
  })

  it('quem importava as funções antigas continua recebendo as do módulo', () => {
    expect(brasiliaTodayDeCourseStatus).toBe(brasiliaToday)
    expect(nowWallClockDeNews).toBe(nowWallClock)
    expect(wallDateDaAgenda).toBe(wallDate)
  })
})
