import { z } from 'zod'
import { ROOM_NAMES } from '@/lib/room-names'
import type { ScheduleForm } from '@/lib/course-schedule'

const cpfSchema = z.string().min(1, 'CPF obrigatório')
  .refine(v => v.replace(/\D/g, '').length === 11, 'CPF inválido')

const phoneSchema = z.string().min(1, 'Telefone obrigatório')
  .refine(v => [10, 11].includes(v.replace(/\D/g, '').length), 'Telefone inválido')

export const pessoaSchema = z.object({
  name:  z.string().min(1, 'Nome obrigatório').max(50, 'Máximo 50 caracteres'),
  email: z.string().min(1, 'E-mail obrigatório').email('E-mail inválido'),
  phone: phoneSchema,
  cpf:   cpfSchema,
})

export const roomSchema = z.object({
  name:        z.string().refine(v => (ROOM_NAMES as readonly string[]).includes(v), 'Escolha a sala'),
  description: z.string().min(1, 'Descrição obrigatória'),
  maxCapacity: z.number().int().min(1, 'Mínimo 1'),
})

const SEATS_INTEGER = 'As vagas precisam ser um número inteiro maior que zero.'

export const courseBaseSchema = z.object({
  // Título em branco é permitido: o backend grava "CURSO SEM NOME". O cadastro
  // costuma começar pela programação, para já reservar a agenda.
  name:            z.string().optional().default(''),
  description:     z.string().optional().default(''),
  status:          z.enum(['PUBLIC', 'PRIVATE', 'UNPUBLISHED', 'IN_PROGRESS', 'COMPLETED']),
  // Programação (decisão 008): os dias e horários do editor. As regras (com as
  // mensagens da API) ficam em `validateSchedule`, conferidas ao salvar.
  schedule:        z.custom<ScheduleForm>(v => !!v && typeof v === 'object' && Array.isArray((v as ScheduleForm).days)),
  // Vagas do curso (6.8): vazio = a capacidade da sala principal. Obrigatório
  // sem sala (`validateSeats`, que olha a programação).
  seats:           z.number().int(SEATS_INTEGER).min(1, SEATS_INTEGER).max(10_000, 'As vagas vão até 10.000.').nullable().optional(),
  // null = campo vazio na tela. `undefined` não serve: o React Hook Form devolve
  // o valor padrão (o do curso) quando o campo vira undefined.
  price:           z.number().min(0).nullable().optional(),
  workloadHours:   z.number().int().min(0).nullable().optional(),
  regDeadlineDate: z.string().optional().default(''),
  regDeadlineHour: z.string().optional().default(''),
  observations:    z.string().optional().default(''),
  eventNumber:     z.string().optional().default(''),
  minStudents:     z.number().int().min(0).nullable().optional(),
})

export type RoomFormData   = z.infer<typeof roomSchema>
export type CourseFormData = z.input<typeof courseBaseSchema>
