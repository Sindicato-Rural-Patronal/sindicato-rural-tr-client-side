import { describe, it, expect } from 'vitest'
import { DOCUMENT_CATEGORIES, documentCategory, documentCategoryLabel } from '@/lib/document-categories'
import {
  DOCUMENT_MESSAGES, PUBLIC_PDF_MAX_BYTES, adminFileLabel, conventionHighlight, documentBody, documentDateLabel,
  documentForm, expiredConventionNotice, fileSizeLabel, groupAdminDocuments, periodLabel, publicFileHref,
  sortDocuments, validateDocumentForm, validatePdfFile,
  type AdminPublicDocument, type DocumentForm, type PublicDocumentItem,
} from '@/lib/public-documents'

// Documentos do site (decisão 012, parte A): as regras puras do painel e da
// página /documentos. Os dados são inventados.

function adm(over: Partial<AdminPublicDocument> = {}): AdminPublicDocument {
  return {
    id: 'd1', category: 'CONVENCOES', title: 'Convenção coletiva 2026/2027', description: null,
    validFrom: '2026-05-01', validUntil: '2027-04-30', registrationNumber: 'MR000001/2026', protocolDate: '2026-06-10',
    isPublished: true, status: 'PUBLISHED', isCurrent: true, validityEnded: false,
    file: { originalName: 'cct teste.pdf', size: 1234567, uploadedAt: '2026-06-11T12:00:00.000Z' },
    createdById: 'u1', updatedById: null, createdAt: '2026-06-11T12:00:00.000Z', updatedAt: '2026-06-11T12:00:00.000Z',
    ...over,
  }
}

function pub(over: Partial<PublicDocumentItem> = {}): PublicDocumentItem {
  return {
    id: 'p1', title: 'Convenção coletiva 2026/2027', description: null,
    validFrom: '2026-05-01', validUntil: '2027-04-30', isCurrent: true,
    registrationNumber: 'MR000001/2026', protocolDate: '2026-06-10',
    file: { name: 'convencao-coletiva-2026-2027.pdf', size: 1234567, url: '/public-documents/p1/file?v=abc123abc123' },
    ...over,
  }
}

const form = (over: Partial<DocumentForm> = {}): DocumentForm => ({
  category: 'CONVENCOES', title: 'Convenção coletiva 2026/2027', description: '', validFrom: '', validUntil: '',
  registrationNumber: '', protocolDate: '', isPublished: false, ...over,
})

describe('categorias (lista fixa, igual à do backend)', () => {
  it('as quatro, na ordem do site, com os rótulos e as âncoras da decisão', () => {
    expect(DOCUMENT_CATEGORIES.map(c => [c.value, c.label, c.anchor])).toEqual([
      ['CONVENCOES', 'Convenções trabalhistas', 'convencoes'],
      ['ESTATUTO', 'Estatuto', 'estatuto'],
      ['DEMARCACAO', 'Demarcação de terras', 'demarcacao'],
      ['INSTITUCIONAL', 'Institucional', 'institucional'],
    ])
  })

  it('só as convenções têm vigência e registro; categoria desconhecida sai como veio', () => {
    expect(DOCUMENT_CATEGORIES.filter(c => c.dates === 'validity' || c.registration).map(c => c.value)).toEqual(['CONVENCOES'])
    expect(documentCategoryLabel('EDITAIS')).toBe('EDITAIS')
    expect(documentCategory('EDITAIS')).toMatchObject({ dates: 'single', registration: false, anchor: 'editais' })
  })
})

describe('textos', () => {
  it('tamanho do arquivo como a API: "1,2 MB" e "265 KB"', () => {
    expect(fileSizeLabel(1234567)).toBe('1,2 MB')
    expect(fileSizeLabel(5.6 * 1024 * 1024)).toBe('5,6 MB')
    expect(fileSizeLabel(265 * 1024)).toBe('265 KB')
    expect(fileSizeLabel(10)).toBe('1 KB')
  })

  it('período pelos anos: "2026/2027", um ano só, ou nada', () => {
    expect(periodLabel({ validFrom: '2026-05-01', validUntil: '2027-04-30' })).toBe('2026/2027')
    expect(periodLabel({ validFrom: '2026-01-01', validUntil: '2026-12-31' })).toBe('2026')
    expect(periodLabel({ validFrom: '2025-05-01', validUntil: null })).toBe('2025')
    expect(periodLabel({ validFrom: null, validUntil: null })).toBeNull()
  })

  it('a vigência da convenção e a data das outras categorias', () => {
    expect(documentDateLabel(adm())).toBe('01/05/2026 a 30/04/2027')
    expect(documentDateLabel(adm({ validUntil: null }))).toBe('A partir de 01/05/2026')
    expect(documentDateLabel(adm({ validFrom: null }))).toBe('Até 30/04/2027')
    expect(documentDateLabel(adm({ validFrom: null, validUntil: null }))).toBeNull()
    expect(documentDateLabel(adm({ category: 'ESTATUTO', validFrom: '2019-03-15', validUntil: null }))).toBe('15/03/2019')
  })

  it('arquivo no painel: "nome original · tamanho"', () => {
    expect(adminFileLabel(adm().file)).toBe('cct teste.pdf · 1,2 MB')
    expect(adminFileLabel(null)).toBeNull()
  })

  it('o link do site leva o prefixo da API (a mesma origem)', () => {
    expect(publicFileHref(pub().file)).toBe('/api/public-documents/p1/file?v=abc123abc123')
  })
})

describe('agrupar e ordenar', () => {
  it('categoria na ordem da lista; dentro, a mais nova primeiro e sem data por último; depois o título', () => {
    const docs = [
      adm({ id: 'est', category: 'ESTATUTO', title: 'Estatuto', validFrom: null }),
      adm({ id: 'c24', title: 'CCT 2024/2025', validFrom: '2024-05-01' }),
      adm({ id: 'semdata', title: 'Aditivo', validFrom: null }),
      adm({ id: 'c26', title: 'CCT 2026/2027', validFrom: '2026-05-01' }),
      adm({ id: 'inst', category: 'INSTITUCIONAL', title: 'Folder', validFrom: null }),
      adm({ id: 'c25b', title: 'CCT B', validFrom: '2025-05-01' }),
      adm({ id: 'c25a', title: 'CCT A', validFrom: '2025-05-01' }),
    ]
    expect(sortDocuments(docs).map(d => d.id)).toEqual(['c26', 'c25a', 'c25b', 'c24', 'semdata', 'est', 'inst'])
    const groups = groupAdminDocuments(docs)
    expect(groups.map(g => [g.label, g.documents.length])).toEqual([
      ['Convenções trabalhistas', 5], ['Estatuto', 1], ['Institucional', 1],
    ])
    // O filtro deixa só a categoria escolhida; categoria sem documento não vira grupo.
    expect(groupAdminDocuments(docs, 'ESTATUTO').map(g => g.category)).toEqual(['ESTATUTO'])
    expect(groupAdminDocuments(docs, 'DEMARCACAO')).toEqual([])
  })

  it('categoria que a lista daqui não conhece vai para o fim', () => {
    const groups = groupAdminDocuments([adm({ id: 'x', category: 'EDITAIS' }), adm({ id: 'y', category: 'ESTATUTO' })])
    expect(groups.map(g => g.category)).toEqual(['ESTATUTO', 'EDITAIS'])
  })
})

describe('aviso da convenção vencida (painel)', () => {
  it('só quando a mais recente venceu e nenhuma está vigente', () => {
    const vencida = adm({ id: 'a', validFrom: '2025-05-01', validUntil: '2026-04-30', isCurrent: false, validityEnded: true })
    const antiga = adm({ id: 'b', validFrom: '2024-05-01', validUntil: '2025-04-30', isCurrent: false, validityEnded: true })
    expect(expiredConventionNotice([antiga, vencida]))
      .toBe('A convenção mais recente venceu em 30/04/2026. Quando a nova for registrada, cadastre aqui.')
    // Com uma vigente (mesmo em rascunho), convenção antiga vencida é normal.
    expect(expiredConventionNotice([antiga, vencida, adm({ id: 'c', isCurrent: true })])).toBeNull()
    // A mais recente ainda não começou (não venceu): sem aviso.
    expect(expiredConventionNotice([antiga, adm({ id: 'f', validFrom: '2027-05-01', validUntil: '2028-04-30', isCurrent: false })])).toBeNull()
    // Sem convenção, ou só outras categorias: nada.
    expect(expiredConventionNotice([adm({ category: 'ESTATUTO', isCurrent: false, validityEnded: true })])).toBeNull()
    expect(expiredConventionNotice([])).toBeNull()
  })
})

describe('destaque das convenções (site)', () => {
  it('a vigente em destaque e as outras da mais nova para a mais antiga', () => {
    const atual = pub({ id: 'atual' })
    const antiga = pub({ id: 'antiga', validFrom: '2025-05-01', validUntil: '2026-04-30', isCurrent: false })
    const maisAntiga = pub({ id: 'mais', validFrom: '2024-05-01', validUntil: '2025-04-30', isCurrent: false })
    const h = conventionHighlight([maisAntiga, atual, antiga], '2026-12-17')!
    expect(h.featured.id).toBe('atual')
    expect(h.featuredEnded).toBe(false)
    expect(h.others.map(d => d.id)).toEqual(['antiga', 'mais'])
    expect(h.othersIncludeNewer).toBe(false)
  })

  it('sem vigente, a mais recente, com a vigência encerrada', () => {
    const vencida = pub({ id: 'v', validFrom: '2025-05-01', validUntil: '2026-04-30', isCurrent: false })
    const antiga = pub({ id: 'a', validFrom: '2024-05-01', validUntil: '2025-04-30', isCurrent: false })
    const h = conventionHighlight([antiga, vencida], '2026-12-17')!
    expect(h.featured.id).toBe('v')
    expect(h.featuredEnded).toBe(true)
    expect(h.others.map(d => d.id)).toEqual(['a'])
  })

  it('convenção futura publicada antes: a vigente continua no destaque e a lista não se chama "Anteriores"', () => {
    const atual = pub({ id: 'atual' })
    const futura = pub({ id: 'futura', validFrom: '2027-05-01', validUntil: '2028-04-30', isCurrent: false })
    const h = conventionHighlight([futura, atual], '2026-12-17')!
    expect(h.featured.id).toBe('atual')
    expect(h.others.map(d => d.id)).toEqual(['futura'])
    expect(h.othersIncludeNewer).toBe(true)
  })

  it('o último dia da vigência ainda não é "encerrada"; sem convenção, nada', () => {
    const h = conventionHighlight([pub({ isCurrent: false, validUntil: '2026-12-17' })], '2026-12-17')!
    expect(h.featuredEnded).toBe(false)
    expect(conventionHighlight([])).toBeNull()
  })
})

describe('formulário (as regras da API)', () => {
  it('título de 3 a 150 letras, com os espaços juntados', () => {
    expect(validateDocumentForm(form({ title: '  ab  ' }), true)).toBe(DOCUMENT_MESSAGES.title)
    expect(validateDocumentForm(form({ title: 'x'.repeat(151) }), true)).toBe(DOCUMENT_MESSAGES.title)
    expect(validateDocumentForm(form({ title: 'a  b' }), true)).toBeNull()
  })

  it('descrição até 300 e nº de registro até 40', () => {
    expect(validateDocumentForm(form({ description: 'x'.repeat(301) }), true)).toBe(DOCUMENT_MESSAGES.description)
    expect(validateDocumentForm(form({ registrationNumber: 'x'.repeat(41) }), true)).toBe(DOCUMENT_MESSAGES.registration)
  })

  it('datas que existem, ano de 1900 a 2999, e o fim no dia do início ou depois', () => {
    expect(validateDocumentForm(form({ validFrom: '2026-02-30' }), true)).toBe(DOCUMENT_MESSAGES.date)
    expect(validateDocumentForm(form({ protocolDate: '1899-12-31' }), true)).toBe(DOCUMENT_MESSAGES.date)
    expect(validateDocumentForm(form({ validFrom: '2026-05-01', validUntil: '2026-04-30' }), true)).toBe(DOCUMENT_MESSAGES.validity)
    expect(validateDocumentForm(form({ validFrom: '2026-05-01', validUntil: '2026-05-01' }), true)).toBeNull()
  })

  it('a categoria sem vigência nem registro não confere o que não mostra', () => {
    expect(validateDocumentForm(form({ category: 'ESTATUTO', validUntil: 'lixo', registrationNumber: 'x'.repeat(41) }), true)).toBeNull()
  })

  it('publicar sem PDF', () => {
    expect(validateDocumentForm(form({ isPublished: true }), false)).toBe(DOCUMENT_MESSAGES.publishWithoutFile)
    expect(validateDocumentForm(form({ isPublished: true }), true)).toBeNull()
  })

  it('o corpo da criação leva só o que tem valor; a edição limpa com null o que a categoria não mostra', () => {
    const f = form({ title: '  CCT   2026 ', description: ' ', validFrom: '2026-05-01', registrationNumber: ' MR1 ' })
    expect(documentBody(f, false)).toEqual({ category: 'CONVENCOES', title: 'CCT 2026', validFrom: '2026-05-01', registrationNumber: 'MR1' })
    expect(documentBody({ ...f, category: 'ESTATUTO', validUntil: '2027-01-01', protocolDate: '2026-01-01' }, true)).toEqual({
      category: 'ESTATUTO', title: 'CCT 2026', description: null, validFrom: '2026-05-01',
      validUntil: null, registrationNumber: null, protocolDate: null,
    })
  })

  it('o formulário de um documento e o vazio (desligado no site)', () => {
    expect(documentForm(null, 'ESTATUTO')).toMatchObject({ category: 'ESTATUTO', title: '', isPublished: false })
    expect(documentForm(adm({ description: null }), 'ESTATUTO')).toMatchObject({
      category: 'CONVENCOES', description: '', validFrom: '2026-05-01', isPublished: true,
    })
  })
})

describe('arquivo antes de enviar', () => {
  const f = (name: string, size: number, type = 'application/pdf') => ({ name, size, type })
  it('PDF de até 10 MB passa; vazio, grande demais e outro tipo não', () => {
    expect(validatePdfFile(f('cct.pdf', 1000))).toBeNull()
    expect(validatePdfFile(f('CCT.PDF', 1000, ''))).toBeNull()
    expect(validatePdfFile(f('cct.pdf', PUBLIC_PDF_MAX_BYTES))).toBeNull()
    expect(validatePdfFile(f('cct.pdf', PUBLIC_PDF_MAX_BYTES + 1))).toBe(DOCUMENT_MESSAGES.tooBig)
    expect(validatePdfFile(f('cct.pdf', 0))).toBe(DOCUMENT_MESSAGES.emptyFile)
    expect(validatePdfFile(f('foto.jpg', 1000, 'image/jpeg'))).toBe(DOCUMENT_MESSAGES.notPdf)
  })
})
