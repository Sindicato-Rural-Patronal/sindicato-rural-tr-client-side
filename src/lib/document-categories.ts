// Categorias dos documentos do site (decisão 012, parte A): lista fixa, IGUAL à
// do backend (`lib/document-categories.ts` de lá): mudou uma, mude a outra. A
// ordem é a do site. Um item por linha, com o valor como primeiro texto entre
// aspas (é assim que o teste das listas fixas do backend lê este arquivo).
//
// `dates` e `registration` só dizem quais campos o painel mostra: a API aceita
// todos os campos em qualquer categoria. A eleição (decisão 011) acrescenta
// `EDITAIS` ("Editais e atas") quando precisar.

export type DocumentDates = 'validity' | 'single'

export type DocumentCategoryInfo = {
  value: string
  /** Como aparece no site, no painel e na auditoria. */
  label: string
  /** Âncora da seção na página /documentos (sem o #). */
  anchor: string
  /** `validity` = início e fim da vigência; `single` = a data do documento. */
  dates: DocumentDates
  /** Mostra o nº de registro e a data de protocolo (o Mediador do MTE). */
  registration: boolean
  /** Exemplo do campo Título no formulário. */
  titleExample: string
}

export const DOCUMENT_CATEGORIES: readonly DocumentCategoryInfo[] = [
  { value: 'CONVENCOES', label: 'Convenções trabalhistas', anchor: 'convencoes', dates: 'validity', registration: true, titleExample: 'Ex.: Convenção 2026/2027' },
  { value: 'ESTATUTO', label: 'Estatuto', anchor: 'estatuto', dates: 'single', registration: false, titleExample: 'Ex.: Estatuto social' },
  { value: 'DEMARCACAO', label: 'Demarcação de terras', anchor: 'demarcacao', dates: 'single', registration: false, titleExample: 'Ex.: Transcrição da Gleba 12' },
  { value: 'INSTITUCIONAL', label: 'Institucional', anchor: 'institucional', dates: 'single', registration: false, titleExample: 'Ex.: Folder institucional' },
]

/** A categoria das convenções: a única com vigência e com o destaque da vigente no site. */
export const CONVENCOES = 'CONVENCOES'

/** A categoria da lista; valor fora dela (categoria nova no backend) ganha o básico. */
export function documentCategory(value: string): DocumentCategoryInfo {
  return DOCUMENT_CATEGORIES.find(c => c.value === value) ?? {
    value,
    label: value,
    anchor: value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    dates: 'single',
    registration: false,
    titleExample: '',
  }
}

/** Rótulo da categoria; valor fora da lista sai como veio. */
export function documentCategoryLabel(value: string): string {
  return documentCategory(value).label
}

/** Posição na ordem do site; as que a lista daqui não conhece vão para o fim. */
export function documentCategoryRank(value: string): number {
  const i = DOCUMENT_CATEGORIES.findIndex(c => c.value === value)
  return i === -1 ? DOCUMENT_CATEGORIES.length : i
}
