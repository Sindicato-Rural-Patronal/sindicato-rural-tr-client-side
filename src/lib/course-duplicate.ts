import type { Course } from '@/@types/course'
import type { CourseFormData } from '@/lib/schemas'
import { scheduleForDuplicate, type RoomLike } from '@/lib/course-schedule'

/**
 * Formulário de "Duplicar curso": copia os dados do curso (título, descrição,
 * programação com os horários e os locais, vagas, preço, carga horária, mínimo
 * de alunos, observações) e deixa em branco o que é de cada turma — o "Começa
 * em" da programação, o prazo de inscrição e o nº do evento. A cópia começa
 * como rascunho. Salvar sem o "Começa em" pede "Escolha a data do primeiro dia.".
 *
 * `rooms` só serve à API de antes da F3, que não manda a programação nem o
 * `roomId`: a sala é achada pelo nome (`location`).
 */
export function courseToDuplicateForm(course: Course, rooms?: RoomLike[]): CourseFormData {
  return {
    name: course.title,
    description: course.description ?? '',
    status: 'UNPUBLISHED',
    schedule: scheduleForDuplicate(course, rooms),
    seats: course.seats ?? null,
    price: course.price ?? null,
    workloadHours: course.workloadHours ?? null,
    regDeadlineDate: '',
    regDeadlineHour: '',
    observations: course.observations ?? '',
    eventNumber: '',
    minStudents: course.minStudents ?? null,
  }
}
