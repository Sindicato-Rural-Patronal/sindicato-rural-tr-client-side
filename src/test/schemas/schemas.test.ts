import { describe, it, expect } from 'vitest'
import { pessoaSchema, roomSchema, courseBaseSchema } from '@/lib/schemas'
import { emptySchedule } from '@/lib/course-schedule'

describe('pessoaSchema', () => {
  const valid = { name: 'João Silva', email: 'joao@email.com', phone: '11987654321', cpf: '123.456.789-01' }

  it('valida dados corretos', () => {
    expect(pessoaSchema.safeParse(valid).success).toBe(true)
  })

  it('rejeita nome vazio', () => {
    const result = pessoaSchema.safeParse({ ...valid, name: '' })
    expect(result.success).toBe(false)
  })

  it('rejeita email inválido', () => {
    const result = pessoaSchema.safeParse({ ...valid, email: 'nao-e-email' })
    expect(result.success).toBe(false)
  })

  it('rejeita CPF com menos de 11 dígitos', () => {
    const result = pessoaSchema.safeParse({ ...valid, cpf: '123.456' })
    expect(result.success).toBe(false)
  })

  it('rejeita telefone com menos de 10 dígitos', () => {
    const result = pessoaSchema.safeParse({ ...valid, phone: '1198' })
    expect(result.success).toBe(false)
  })

  it('rejeita objeto vazio', () => {
    expect(pessoaSchema.safeParse({}).success).toBe(false)
  })
})

describe('roomSchema', () => {
  const valid = { name: 'SALA 1', description: 'Sala principal', maxCapacity: 30 }

  it('valida dados corretos', () => {
    expect(roomSchema.safeParse(valid).success).toBe(true)
  })

  it('rejeita capacidade 0', () => {
    const result = roomSchema.safeParse({ ...valid, maxCapacity: 0 })
    expect(result.success).toBe(false)
  })

  it('rejeita nome vazio', () => {
    const result = roomSchema.safeParse({ ...valid, name: '' })
    expect(result.success).toBe(false)
  })

  it('rejeita sala fora da lista fixa', () => {
    expect(roomSchema.safeParse({ ...valid, name: 'LABORATORIO 01' }).success).toBe(false)
    expect(roomSchema.safeParse({ ...valid, name: 'SALA DE VIDEO CONFERENCIA' }).success).toBe(true)
  })
})

describe('courseBaseSchema', () => {
  const valid = {
    name: 'Curso de Milho',
    status: 'PUBLIC' as const,
    schedule: emptySchedule(),
  }

  it('valida dados mínimos obrigatórios', () => {
    expect(courseBaseSchema.safeParse(valid).success).toBe(true)
  })

  it('aceita título vazio (o backend grava "CURSO SEM NOME")', () => {
    // O cadastro do curso costuma começar pela programação, para já reservar a
    // agenda; o título vem depois.
    expect(courseBaseSchema.safeParse({ ...valid, name: '' }).success).toBe(true)
    const semCampo = { ...valid } as Record<string, unknown>
    delete semCampo.name
    expect(courseBaseSchema.safeParse(semCampo).success).toBe(true)
  })

  it('rejeita sem a programação', () => {
    const semProgramacao = { ...valid } as Record<string, unknown>
    delete semProgramacao.schedule
    expect(courseBaseSchema.safeParse(semProgramacao).success).toBe(false)
  })

  it('rejeita status inválido', () => {
    const result = courseBaseSchema.safeParse({ ...valid, status: 'INVALIDO' })
    expect(result.success).toBe(false)
  })

  it('aceita price = 0', () => {
    const result = courseBaseSchema.safeParse({ ...valid, price: 0 })
    expect(result.success).toBe(true)
  })

  it('vagas: vazio vale; inteiro de 1 a 10.000, com as mensagens da API', () => {
    expect(courseBaseSchema.safeParse({ ...valid, seats: null }).success).toBe(true)
    expect(courseBaseSchema.safeParse({ ...valid, seats: 30 }).success).toBe(true)
    const zero = courseBaseSchema.safeParse({ ...valid, seats: 0 })
    expect(zero.success).toBe(false)
    expect(zero.error?.issues[0].message).toBe('As vagas precisam ser um número inteiro maior que zero.')
    expect(courseBaseSchema.safeParse({ ...valid, seats: 2.5 }).error?.issues[0].message)
      .toBe('As vagas precisam ser um número inteiro maior que zero.')
    expect(courseBaseSchema.safeParse({ ...valid, seats: 10_001 }).error?.issues[0].message).toBe('As vagas vão até 10.000.')
  })
})
