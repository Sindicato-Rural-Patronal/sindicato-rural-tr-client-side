// "O que mudou" na auditoria: nome dos campos em português e valores legíveis.
// O backend guarda [{ field, before, after }] com o nome da coluna/campo da API
// (lib/audit-diff.ts); campo sem tradução aparece como veio.

export type AuditValue = string | number | boolean | null

export type AuditChange = {
  field: string
  before: AuditValue
  after: AuditValue
}

export const AUDIT_FIELD_LABELS: Record<string, string> = {
  // Pessoa / empresa
  name: 'Nome',
  nickname: 'Apelido',
  tradeName: 'Nome fantasia',
  email: 'E-mail',
  phone: 'Telefone',
  phone2: 'Telefone 2',
  phone3: 'Telefone 3',
  cpf: 'CPF',
  cnpj: 'CNPJ',
  rg: 'RG',
  rgIssuer: 'Órgão emissor',
  birthDate: 'Nascimento',
  birthPlace: 'Naturalidade',
  nationality: 'Nacionalidade',
  gender: 'Sexo',
  ethnicity: 'Etnia',
  educationLevel: 'Escolaridade',
  maritalStatus: 'Estado civil',
  avatar: 'Foto',
  memberType: 'Tipo de membro',
  memberClassification: 'Classificação',
  memberStatus: 'Situação do associado',
  memberSince: 'Associado desde',
  membershipValidUntil: 'Validade da associação',
  memberNotes: 'Observações do associado',
  boardMember: 'Diretoria',
  boardPosition: 'Cargo na diretoria',
  cadPro: 'CAD/PRO',
  stateRegistration: 'Inscrição estadual',
  website: 'Site',
  isPartner: 'Parceira',
  partnerUrl: 'Link da parceira',
  partnerLogo: 'Logo da parceira',
  address: 'Endereço',
  registration: 'Matrícula',
  person: 'Pessoa',
  // Acesso
  username: 'Usuário',
  password: 'Senha',
  rule: 'Regra',
  permissions: 'Permissões',
  expiresAt: 'Expira em',
  usedAt: 'Usado em',
  // Cursos e inscrições
  status: 'Situação',
  title: 'Título',
  subtitle: 'Subtítulo',
  description: 'Descrição',
  price: 'Preço',
  priceCents: 'Preço',
  startTime: 'Início',
  endTime: 'Término',
  startDate: 'Início',
  endDate: 'Término',
  registrationDeadline: 'Prazo de inscrição',
  workloadHours: 'Carga horária',
  minStudents: 'Mínimo de alunos',
  // Programação dos cursos (decisão 008): os horários e as vagas do curso.
  schedule: 'Programação',
  seats: 'Vagas',
  eventNumber: 'Número do evento',
  observations: 'Observações',
  course: 'Curso',
  room: 'Sala',
  maxCapacity: 'Capacidade',
  instructor: 'Instrutor',
  confirmed: 'Confirmada',
  attended: 'Presença',
  filename: 'Arquivo',
  bio: 'Biografia',
  // Site
  content: 'Conteúdo',
  summary: 'Resumo',
  bannerUrl: 'Imagem',
  imageUrl: 'Imagem',
  logoUrl: 'Logo',
  url: 'Imagem',
  caption: 'Legenda',
  buttons: 'Botões',
  active: 'Ativo',
  isActive: 'Ativo',
  order: 'Ordem',
  read: 'Lida',
  subject: 'Assunto',
  message: 'Mensagem',
  slug: 'Endereço da página',
  priceRows: 'Tabela de valores',
  documents: 'Documentos',
  highlights: 'Destaques',
  aboutText: 'Texto do Sobre',
  orgPhone: 'Telefone do sindicato',
  orgEmail: 'E-mail do sindicato',
  orgStreet: 'Rua do sindicato',
  orgDistrict: 'Bairro do sindicato',
  orgCity: 'Cidade do sindicato',
  orgState: 'UF do sindicato',
  orgZip: 'CEP do sindicato',
  orgHours: 'Horário de atendimento',
  orgMapQuery: 'Busca do mapa',
  facebook: 'Facebook',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  linkedin: 'LinkedIn',
  // Cotações
  unit: 'Unidade',
  value: 'Valor',
  variation: 'Variação',
  period: 'Período',
  referenceDate: 'Data de referência',
  quotesSource: 'Fonte das cotações',
  // Financeiro
  number: 'Nº',
  amountCents: 'Valor',
  date: 'Data',
  type: 'Tipo',
  method: 'Forma de pagamento',
  category: 'Categoria',
  account: 'Caixa',
  color: 'Cor',
  notes: 'Observações',
  // Observação da equipe na inscrição (SR-197/SR-198).
  registrationNotes: 'Observação',
  // Fechamento de caixa: reabrir apaga o fechamento, e a trilha guarda o que estava fechado.
  month: 'Mês',
  expectedBalanceCents: 'Saldo esperado',
  countedBalanceCents: 'Saldo contado',
  differenceCents: 'Diferença',
  closedAt: 'Fechado em',
  // Modelo de relatório da equipe (SR-114/SR-115): o `name` já é "Nome". Os
  // campos vêm pelos rótulos ("Nome, CPF") e o formato pelo nome ("CSV", "PDF", "Excel").
  fields: 'Campos',
  format: 'Formato',
  onlyConfirmed: 'Só confirmadas',
  // Visão da lista (decisão 007, SR-149): os filtros que a visão liga, já em palavras
  // ("Tipo: Entrada · Sem transferências entre caixas · Período: mês passado").
  filters: 'Filtros',
  // Diretoria (decisão 009): a gestão (`name`, `startDate`, `endDate` têm o rótulo
  // próprio em AUDIT_FIELD_LABELS_BY_ENTITY) e o membro. `members` vem pronto
  // ("Diretoria executiva: Presidente JOAO DA SILVA, …"), `section` já é o rótulo do
  // grupo, e `person`/`term` são os nomes da pessoa e da gestão.
  isPublished: 'No site',
  members: 'Membros',
  section: 'Grupo',
  position: 'Cargo',
  isSubstitute: 'Suplente',
  showPhoto: 'Foto no site',
  term: 'Gestão',
  // Documento do site (decisão 012): `category` (o rótulo), `title`, `description` e
  // `isPublished` já têm nome. As datas são puras ("AAAA-MM-DD") e `file` vem pronto
  // ("CCT 2026.pdf · 1,2 MB · 3f2a9c1b": o nome original, o tamanho e o começo do SHA-256).
  validFrom: 'Início da vigência',
  validUntil: 'Fim da vigência',
  registrationNumber: 'Nº de registro',
  protocolDate: 'Data de protocolo',
  file: 'Arquivo',
}

/**
 * Rótulos que dependem do tipo do registro (a `entity` da linha): o mesmo campo
 * com outro sentido. `startDate`/`endDate` são "Início"/"Término" no curso e no
 * banner, mas o mandato na gestão da diretoria.
 */
export const AUDIT_FIELD_LABELS_BY_ENTITY: Record<string, Record<string, string>> = {
  Diretoria: {
    name: 'Nome da gestão',
    startDate: 'Início do mandato',
    endDate: 'Fim do mandato',
  },
}

export function auditFieldLabel(field: string, entity?: string | null): string {
  const daEntidade = entity && Object.hasOwn(AUDIT_FIELD_LABELS_BY_ENTITY, entity)
    ? AUDIT_FIELD_LABELS_BY_ENTITY[entity]
    : null
  if (daEntidade && Object.hasOwn(daEntidade, field)) return daEntidade[field]
  return Object.hasOwn(AUDIT_FIELD_LABELS, field) ? AUDIT_FIELD_LABELS[field] : field
}

// Datas puras que não terminam em "Date" (a vigência do documento do site, decisão 012).
const PURE_DATE_FIELDS = new Set(['validFrom', 'validUntil'])

// Campos gravados como "relógio local com Z" (horário do curso): mostra como está.
const WALL_CLOCK_FIELDS = new Set(['startTime', 'endTime', 'registrationDeadline'])

const VALUE_LABELS: Record<string, string> = {
  PUBLIC: 'Público',
  PRIVATE: 'Privado',
  UNPUBLISHED: 'Não publicado',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluído',
  PUBLISHED: 'Publicado',
  ACTIVE: 'Ativo',
  INACTIVE: 'Inativo',
  MORNING: 'Manhã',
  AFTERNOON: 'Tarde',
  IN: 'Entrada',
  OUT: 'Saída',
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):\d{2}(?:\.\d+)?Z$/

/** Valor para a tabela "O que mudou": vazio → "—", sim/não, datas em pt-BR. */
export function formatAuditValue(field: string, value: AuditValue | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') {
    if (field === 'attended') return value ? 'Presente' : 'Faltou'
    return value ? 'Sim' : 'Não'
  }
  if (typeof value === 'number') {
    // Nº do lançamento é identificador: "1234", não "1.234".
    if (field === 'number') return String(value)
    if (field.endsWith('Cents')) return (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    return value.toLocaleString('pt-BR')
  }
  // Mês do Financeiro ("2026-10", fechamento e recorrência) → "10/2026".
  const ym = /^(\d{4})-(\d{2})$/.exec(value)
  if (ym && (field === 'month' || field.endsWith('Month'))) return `${ym[2]}/${ym[1]}`
  // Data pura "AAAA-MM-DD" (o mandato da diretoria e as datas do documento do site,
  // decisão 004) → "01/01/2024".
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (ymd && (field.endsWith('Date') || PURE_DATE_FIELDS.has(field))) return `${ymd[3]}/${ymd[2]}/${ymd[1]}`
  const iso = value.match(ISO_RE)
  if (iso) {
    const [, y, m, d, hh, mm] = iso
    // Meia-noite UTC = só a data (nascimento, validade...).
    if (hh === '00' && mm === '00' && value.includes('T00:00:00')) return `${d}/${m}/${y}`
    if (WALL_CLOCK_FIELDS.has(field)) return `${d}/${m}/${y} ${hh}:${mm}`
    return new Date(value).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  return Object.hasOwn(VALUE_LABELS, value) ? VALUE_LABELS[value] : value
}

/** Linhas válidas de `changes` (resposta antiga ou malformada → lista vazia). */
export function auditChanges(changes: unknown): AuditChange[] {
  if (!Array.isArray(changes)) return []
  return changes.filter(
    (c): c is AuditChange => !!c && typeof c === 'object' && typeof (c as AuditChange).field === 'string',
  )
}
