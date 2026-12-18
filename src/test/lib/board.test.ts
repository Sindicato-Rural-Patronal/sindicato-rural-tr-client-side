import { describe, it, expect } from 'vitest'
import {
  BOARD_SECTIONS, applyOrder, boardSectionLabel, groupMembers, initialTermId, mandateEndedNotice, memberPositionLabel,
  membersCountLabel, moveInBucket, normalizePosition, normalizeTermName, orderedIds, publicBoardHasMembers,
  publishedMessage, splitPublicGroup, termPeriodLabel, termStatusLabel, termStatusTone, validateTermForm,
  type BoardMember,
} from '@/lib/board'

// Diretoria no site (decisão 009): as regras puras do painel e da página Sobre.

let seq = 0
function membro(over: Partial<BoardMember> & { section: string }): BoardMember {
  seq += 1
  const id = over.id ?? `m${seq}`
  return {
    id,
    userDataId: `p-${id}`,
    position: null,
    isSubstitute: false,
    showPhoto: false,
    order: seq,
    person: { id: `p-${id}`, name: `PESSOA ${id.toUpperCase()}`, avatar: null },
    ...over,
  }
}

describe('grupos', () => {
  it('a lista fixa tem os três grupos, na ordem do site (resposta 2 do usuário)', () => {
    expect(BOARD_SECTIONS.map(s => s.label)).toEqual(['Diretoria executiva', 'Conselho fiscal', 'Delegados representantes'])
    expect(BOARD_SECTIONS.map(s => s.value)).toEqual(['DIRETORIA', 'CONSELHO_FISCAL', 'DELEGADOS'])
  })

  it('rótulo do grupo; grupo que a lista não conhece sai como veio', () => {
    expect(boardSectionLabel('CONSELHO_FISCAL')).toBe('Conselho fiscal')
    expect(boardSectionLabel('NOVO_GRUPO')).toBe('NOVO_GRUPO')
  })
})

describe('groupMembers', () => {
  it('todos os grupos fixos aparecem, mesmo vazios, e o desconhecido vai para o fim', () => {
    const g = groupMembers([membro({ section: 'NOVO' }), membro({ section: 'DELEGADOS' })])
    expect(g.map(x => x.section)).toEqual(['DIRETORIA', 'CONSELHO_FISCAL', 'DELEGADOS', 'NOVO'])
    expect(g[0].holders).toEqual([])
    expect(g[3].label).toBe('NOVO')
  })

  it('separa titulares e suplentes, cada parte pela ordem (no empate, a ordem em que vieram)', () => {
    const a = membro({ id: 'a', section: 'DIRETORIA', order: 3 })
    const b = membro({ id: 'b', section: 'DIRETORIA', order: 1 })
    const c = membro({ id: 'c', section: 'DIRETORIA', order: 2, isSubstitute: true })
    const d = membro({ id: 'd', section: 'DIRETORIA', order: 2 })
    const e = membro({ id: 'e', section: 'DIRETORIA', order: 2 })
    const [dir] = groupMembers([a, b, c, d, e])
    expect(dir.holders.map(m => m.id)).toEqual(['b', 'd', 'e', 'a'])
    expect(dir.substitutes.map(m => m.id)).toEqual(['c'])
  })

  it('orderedIds: grupo por grupo, titulares e depois suplentes', () => {
    const s1 = membro({ id: 's1', section: 'DIRETORIA', isSubstitute: true, order: 0 })
    const c1 = membro({ id: 'c1', section: 'CONSELHO_FISCAL', order: 1 })
    const d1 = membro({ id: 'd1', section: 'DIRETORIA', order: 2 })
    expect(orderedIds(groupMembers([c1, s1, d1]))).toEqual(['d1', 's1', 'c1'])
  })
})

describe('moveInBucket', () => {
  const lista = () => [
    membro({ id: 'p', section: 'DIRETORIA', order: 0 }),
    membro({ id: 'v', section: 'DIRETORIA', order: 1 }),
    membro({ id: 'ps', section: 'DIRETORIA', order: 2, isSubstitute: true }),
    membro({ id: 'f1', section: 'CONSELHO_FISCAL', order: 3 }),
    membro({ id: 'f2', section: 'CONSELHO_FISCAL', order: 4 }),
  ]

  it('o primeiro não sobe e o último não desce', () => {
    expect(moveInBucket(lista(), 'p', -1)).toBeNull()
    expect(moveInBucket(lista(), 'v', 1)).toBeNull()
    expect(moveInBucket(lista(), 'f2', 1)).toBeNull()
  })

  it('troca com o vizinho do mesmo grupo e devolve a lista inteira', () => {
    expect(moveInBucket(lista(), 'v', -1)).toEqual(['v', 'p', 'ps', 'f1', 'f2'])
    expect(moveInBucket(lista(), 'f1', 1)).toEqual(['p', 'v', 'ps', 'f2', 'f1'])
  })

  it('o suplente único não troca com titular nem com outro grupo', () => {
    expect(moveInBucket(lista(), 'ps', -1)).toBeNull()
    expect(moveInBucket(lista(), 'ps', 1)).toBeNull()
  })

  it('membro que não está na lista: null', () => {
    expect(moveInBucket(lista(), 'xx', 1)).toBeNull()
  })

  it('applyOrder põe a ordem nova (a resposta otimista)', () => {
    const r = applyOrder(lista(), ['v', 'p', 'ps', 'f1', 'f2'])
    expect(r.map(m => [m.id, m.order])).toEqual([['v', 0], ['p', 1], ['ps', 2], ['f1', 3], ['f2', 4]])
  })
})

describe('textos do painel', () => {
  it('período e situação', () => {
    expect(termPeriodLabel({ startDate: '2024-01-01', endDate: '2027-12-31' })).toBe('01/01/2024 a 31/12/2027')
    expect(termStatusLabel({ status: 'CURRENT', startDate: '2024-01-01' })).toBe('No site agora')
    expect(termStatusLabel({ status: 'UPCOMING', startDate: '2028-01-01' })).toBe('Entra no site em 01/01/2028')
    expect(termStatusLabel({ status: 'PAST', startDate: '2020-01-01' })).toBe('Encerrada')
    expect(termStatusLabel({ status: 'DRAFT', startDate: '2024-01-01' })).toBe('Rascunho: não aparece no site')
    expect(termStatusTone('CURRENT')).toBe('success')
    expect(termStatusTone('UPCOMING')).toBe('outline')
    expect(termStatusTone('DRAFT')).toBe('neutral')
  })

  it('aviso do mandato vencido só na gestão atual', () => {
    expect(mandateEndedNotice({ status: 'CURRENT', mandateEnded: true, endDate: '2025-12-31' }))
      .toBe('O mandato terminou em 31/12/2025. A gestão continua no site até outra ser publicada.')
    expect(mandateEndedNotice({ status: 'CURRENT', mandateEnded: false, endDate: '2027-12-31' })).toBeNull()
    expect(mandateEndedNotice({ status: 'PAST', mandateEnded: true, endDate: '2020-12-31' })).toBeNull()
  })

  it('aviso depois de publicar, pela situação que a API devolveu', () => {
    const t = { name: 'Gestão 2024–2027', startDate: '2028-01-01' }
    expect(publishedMessage({ ...t, status: 'CURRENT' })).toBe('"Gestão 2024–2027" está no site.')
    expect(publishedMessage({ ...t, status: 'UPCOMING' })).toBe('"Gestão 2024–2027" entra no site em 01/01/2028.')
    expect(publishedMessage({ ...t, status: 'PAST' })).toContain('o site mostra uma gestão mais nova')
  })

  it('contagem e cargo', () => {
    expect(membersCountLabel(1)).toBe('1 membro')
    expect(membersCountLabel(0)).toBe('0 membros')
    expect(membersCountLabel(12)).toBe('12 membros')
    expect(memberPositionLabel({ position: null })).toBe('Sem cargo')
    expect(memberPositionLabel({ position: '  ' })).toBe('Sem cargo')
    expect(memberPositionLabel({ position: 'Presidente' })).toBe('Presidente')
  })

  it('a gestão aberta: a atual; sem atual, a primeira; sem gestão, null', () => {
    expect(initialTermId([{ id: 'a', status: 'UPCOMING' }, { id: 'b', status: 'CURRENT' }])).toBe('b')
    expect(initialTermId([{ id: 'a', status: 'DRAFT' }, { id: 'b', status: 'PAST' }])).toBe('a')
    expect(initialTermId([])).toBeNull()
  })
})

describe('formulário da gestão (as regras da API)', () => {
  const ok = { name: 'Gestão 2024–2027', startDate: '2024-01-01', endDate: '2027-12-31' }

  it('certo: null', () => {
    expect(validateTermForm(ok)).toBeNull()
    // O mesmo dia, 10 anos depois, ainda vale.
    expect(validateTermForm({ ...ok, endDate: '2034-01-01' })).toBeNull()
    expect(validateTermForm({ ...ok, endDate: '2024-01-01' })).toBeNull()
  })

  it('nome de 2 a 80 letras, contado depois de juntar os espaços', () => {
    expect(validateTermForm({ ...ok, name: ' a ' })).toBe('Dê um nome à gestão (de 2 a 80 letras).')
    expect(validateTermForm({ ...ok, name: 'x'.repeat(81) })).toBe('Dê um nome à gestão (de 2 a 80 letras).')
    expect(normalizeTermName('  Gestão   2024  ')).toBe('Gestão 2024')
  })

  it('datas', () => {
    expect(validateTermForm({ ...ok, startDate: '' })).toBe('Informe o início e o fim do mandato.')
    expect(validateTermForm({ ...ok, startDate: '1899-12-31' })).toBe('Data inválida: use AAAA-MM-DD, com ano entre 1900 e 2999.')
    expect(validateTermForm({ ...ok, endDate: '2023-12-31' })).toBe('O fim do mandato precisa ser no mesmo dia do início ou depois.')
    expect(validateTermForm({ ...ok, endDate: '2034-01-02' })).toBe('O mandato passa de 10 anos. Confira as datas.')
  })

  it('cargo: espaços juntados, vazio vira null', () => {
    expect(normalizePosition('  2º   Secretário ')).toBe('2º Secretário')
    expect(normalizePosition('   ')).toBeNull()
  })
})

describe('site', () => {
  it('a seção só existe com gestão atual e pelo menos um membro', () => {
    const term = { name: 'G', startDate: '2024-01-01', endDate: '2027-12-31' }
    const m = { name: 'A', position: null, isSubstitute: false, photo: null }
    expect(publicBoardHasMembers(undefined)).toBe(false)
    expect(publicBoardHasMembers({ term: null, groups: [] })).toBe(false)
    expect(publicBoardHasMembers({ term, groups: [{ section: 'DIRETORIA', label: 'Diretoria executiva', members: [] }] })).toBe(false)
    expect(publicBoardHasMembers({ term, groups: [{ section: 'DIRETORIA', label: 'Diretoria executiva', members: [m] }] })).toBe(true)
  })

  it('separa titulares e suplentes, na ordem que veio', () => {
    const g = {
      section: 'DIRETORIA', label: 'Diretoria executiva',
      members: [
        { name: 'A', position: 'Presidente', isSubstitute: false, photo: null },
        { name: 'B', position: null, isSubstitute: true, photo: null },
        { name: 'C', position: 'Tesoureiro', isSubstitute: false, photo: null },
      ],
    }
    const { holders, substitutes } = splitPublicGroup(g)
    expect(holders.map(m => m.name)).toEqual(['A', 'C'])
    expect(substitutes.map(m => m.name)).toEqual(['B'])
  })
})
