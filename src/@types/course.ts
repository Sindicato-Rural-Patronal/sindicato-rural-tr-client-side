export type CourseInstructor = {
  id: string
  userDataId: string
  title: string | null
  category: string | null
  name: string
  bio: string | null
  avatar: string | null
  linkedin: string | null
  instagram: string | null
  facebook: string | null
}

/** Lugar de um horário da programação (decisão 008): sala do Sindicato ou local externo. */
export type CourseSessionPlace = {
  kind: 'ROOM' | 'EXTERNAL'
  id: string
  name: string
  /** Só no local externo: endereço, referência, contato, link do mapa. Aparece no site. */
  description: string | null
}

/** Um horário da programação: um dia, início e término (hora de parede, ISO com Z) e um lugar. */
export type CourseSession = {
  id: string
  startTime: string
  /** Mesmo dia do início; a meia-noite vem como 00:00 do dia seguinte ("24:00" na tela). */
  endTime: string
  place: CourseSessionPlace
}

/**
 * Formato da programação (calculado pela API). `DAILY` (o mesmo horário em dias
 * seguidos, na sala principal) e `CONTINUOUS` (o bloco contínuo dos cursos
 * convertidos) mostram o resumo de sempre; `BY_DAY` mostra a lista dia a dia.
 */
export type CourseScheduleKind = 'DAILY' | 'CONTINUOUS' | 'BY_DAY'

/** Shape returned by the backend — already English field names. */
export type Course = {
  id: string
  status: 'PUBLIC' | 'PRIVATE' | 'UNPUBLISHED' | 'IN_PROGRESS' | 'COMPLETED'
  title: string
  description: string
  /** As vagas que valem: `seats ?? capacidade da sala principal` (decisão 008, 6.8). */
  maxStudents: number
  minStudents: number
  enrolled: number
  preEnrolled: number
  waitlist: number
  coverImage: string | null
  /** Miniatura WebP (~640px) da capa, para cards; null/ausente → usar coverImage. */
  coverImageThumb?: string | null
  price: number
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  workloadHours: number
  location: string
  instructorName: string
  /** Dia do prazo de inscrição, "YYYY-MM-DD". */
  registrationDeadline: string | null
  /** Hora do prazo "HH:MM" (Brasília) quando informada; null/ausente = vale o dia inteiro. */
  registrationDeadlineTime?: string | null
  observations: string | null
  eventNumber: string | null
  photoGallery: { id: string; url: string; caption: string }[]
  instructors: CourseInstructor[]
  // Programação (decisão 008). Opcionais: a API de antes da F3 não manda, e a
  // tela continua funcionando com os campos de cima (`scheduleFromCourse`).
  /** Sala principal (a do primeiro horário em sala); null no curso sem sala. */
  roomId?: string | null
  /** Vagas do próprio curso; null = a capacidade da sala principal. */
  seats?: number | null
  scheduleKind?: CourseScheduleKind
  /** Soma dos horários, em horas, com uma casa decimal. */
  scheduleHours?: number
  /** Horários ativos, por início. */
  schedule?: CourseSession[]
}
