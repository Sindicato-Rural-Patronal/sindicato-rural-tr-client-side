import { describe, it, expect } from 'vitest'
import { auditChanges, auditFieldLabel, formatAuditValue } from '@/lib/audit-fields'

describe('auditoria: nome dos campos', () => {
  it('campos comuns em português; desconhecido sai como veio', () => {
    expect(auditFieldLabel('name')).toBe('Nome')
    expect(auditFieldLabel('email')).toBe('E-mail')
    expect(auditFieldLabel('phone')).toBe('Telefone')
    expect(auditFieldLabel('cpf')).toBe('CPF')
    expect(auditFieldLabel('status')).toBe('Situação')
    expect(auditFieldLabel('priceCents')).toBe('Preço')
    expect(auditFieldLabel('startTime')).toBe('Início')
    expect(auditFieldLabel('endTime')).toBe('Término')
    expect(auditFieldLabel('permissions')).toBe('Permissões')
    expect(auditFieldLabel('password')).toBe('Senha')
    expect(auditFieldLabel('schedule')).toBe('Programação')
    expect(auditFieldLabel('seats')).toBe('Vagas')
    expect(auditFieldLabel('campoNovo')).toBe('campoNovo')
  })
})

describe('auditoria: diretoria do site (decisão 009)', () => {
  it('os campos da gestão e do membro têm nome', () => {
    expect(auditFieldLabel('isPublished')).toBe('No site')
    expect(auditFieldLabel('members')).toBe('Membros')
    expect(auditFieldLabel('section')).toBe('Grupo')
    expect(auditFieldLabel('position')).toBe('Cargo')
    expect(auditFieldLabel('isSubstitute')).toBe('Suplente')
    expect(auditFieldLabel('showPhoto')).toBe('Foto no site')
    expect(auditFieldLabel('term')).toBe('Gestão')
  })

  it('na Diretoria, início e fim são do mandato; nos outros tipos, como antes', () => {
    expect(auditFieldLabel('startDate', 'Diretoria')).toBe('Início do mandato')
    expect(auditFieldLabel('endDate', 'Diretoria')).toBe('Fim do mandato')
    expect(auditFieldLabel('name', 'Diretoria')).toBe('Nome da gestão')
    expect(auditFieldLabel('position', 'Diretoria')).toBe('Cargo')
    expect(auditFieldLabel('startDate', 'Banner')).toBe(auditFieldLabel('startDate'))
    expect(auditFieldLabel('startDate', null)).toBe(auditFieldLabel('startDate'))
    expect(auditFieldLabel('name', 'Curso')).toBe('Nome')
  })

  it('a data pura do mandato sai em dd/mm/aaaa', () => {
    expect(formatAuditValue('startDate', '2024-01-01')).toBe('01/01/2024')
    expect(formatAuditValue('endDate', '2027-12-31')).toBe('31/12/2027')
    // Outro campo com o mesmo formato não muda.
    expect(formatAuditValue('name', '2024-01-01')).toBe('2024-01-01')
  })
})

describe('auditoria: documento do site (decisão 012)', () => {
  // A API grava "Documento do site" com os campos do documento; a categoria já
  // vem como rótulo e o arquivo já vem pronto (nome · tamanho · começo do hash).
  const mudanca = [
    { field: 'category', before: 'Institucional', after: 'Convenções trabalhistas' },
    { field: 'title', before: 'CCT', after: 'Convenção coletiva 2026/2027' },
    { field: 'description', before: null, after: 'Pisos salariais' },
    { field: 'validFrom', before: null, after: '2026-05-01' },
    { field: 'validUntil', before: null, after: '2027-04-30' },
    { field: 'registrationNumber', before: null, after: 'MR000001/2026' },
    { field: 'protocolDate', before: null, after: '2026-06-10' },
    { field: 'isPublished', before: false, after: true },
    { field: 'file', before: null, after: 'cct.pdf · 1,2 MB · 3f2a9c1b' },
  ]

  it('cada campo tem o nome da tela', () => {
    expect(auditChanges(mudanca).map(c => auditFieldLabel(c.field, 'Documento do site'))).toEqual([
      'Categoria', 'Título', 'Descrição', 'Início da vigência', 'Fim da vigência', 'Nº de registro',
      'Data de protocolo', 'No site', 'Arquivo',
    ])
  })

  it('as datas puras em dd/mm/aaaa; a categoria, o registro e o arquivo como vieram', () => {
    expect(formatAuditValue('validFrom', '2026-05-01')).toBe('01/05/2026')
    expect(formatAuditValue('validUntil', '2027-04-30')).toBe('30/04/2027')
    expect(formatAuditValue('protocolDate', '2026-06-10')).toBe('10/06/2026')
    expect(formatAuditValue('validUntil', null)).toBe('—')
    expect(formatAuditValue('category', 'Convenções trabalhistas')).toBe('Convenções trabalhistas')
    expect(formatAuditValue('registrationNumber', 'MR000001/2026')).toBe('MR000001/2026')
    expect(formatAuditValue('file', 'cct.pdf · 1,2 MB · 3f2a9c1b')).toBe('cct.pdf · 1,2 MB · 3f2a9c1b')
    expect(formatAuditValue('isPublished', true)).toBe('Sim')
  })
})

describe('auditoria: observação da inscrição (SR-197)', () => {
  it('"registrationNotes" aparece como "Observação", e o texto sai como veio', () => {
    expect(auditFieldLabel('registrationNotes')).toBe('Observação')
    expect(formatAuditValue('registrationNotes', 'Chega às 9h')).toBe('Chega às 9h')
    expect(formatAuditValue('registrationNotes', null)).toBe('—')
  })
})

describe('auditoria: valores de antes/depois', () => {
  it('vazio, sim/não e presença', () => {
    expect(formatAuditValue('email', null)).toBe('—')
    expect(formatAuditValue('email', '')).toBe('—')
    expect(formatAuditValue('confirmed', true)).toBe('Sim')
    expect(formatAuditValue('read', false)).toBe('Não')
    expect(formatAuditValue('attended', true)).toBe('Presente')
    expect(formatAuditValue('attended', false)).toBe('Faltou')
  })

  it('números, centavos e situações conhecidas', () => {
    expect(formatAuditValue('maxCapacity', 1200)).toBe('1.200')
    expect(formatAuditValue('amountCents', 12050).replace(/\s/g, ' ')).toBe('R$ 120,50')
    expect(formatAuditValue('status', 'IN_PROGRESS')).toBe('Em andamento')
    expect(formatAuditValue('status', 'COMPLETED')).toBe('Concluído')
    expect(formatAuditValue('name', 'JOÃO')).toBe('JOÃO')
  })

  it('datas: meia-noite vira só a data; horário do curso sai como gravado; demais no horário de Brasília', () => {
    expect(formatAuditValue('birthDate', '1990-05-01T00:00:00.000Z')).toBe('01/05/1990')
    expect(formatAuditValue('startTime', '2032-03-01T08:30:00.000Z')).toBe('01/03/2032 08:30')
    expect(formatAuditValue('expiresAt', '2026-09-17T13:05:00.000Z')).toMatch(/17\/09\/2026,? 10:05/)
  })
})

describe('auditoria: correção do Nº do lançamento', () => {
  // PATCH /admin/finance/transactions/:id com `number` guarda { field: "number", before, after } (decisão 005).
  it('o campo "number" aparece como "Nº"', () => {
    expect(auditFieldLabel('number')).toBe('Nº')
  })

  it('o valor sai sem separador de milhar: é um número de identificação ("Nº: 1234 → 5000")', () => {
    expect(formatAuditValue('number', 1234)).toBe('1234')
    expect(formatAuditValue('number', 5000)).toBe('5000')
    expect(formatAuditValue('number', null)).toBe('—')
    // Os outros números continuam com o separador.
    expect(formatAuditValue('maxCapacity', 1234)).toBe('1.234')
  })
})

describe('auditoria: modelo de relatório da equipe (SR-115)', () => {
  // PATCH e DELETE de /admin/report-templates/:dataset/:id guardam o que mudou
  // (back: reportTemplateAuditSnapshot e AUDIT_FIELD_LABELS, SR-114).
  const mudanca = [
    { field: 'name', before: 'Contatos', after: 'Telefones da equipe' },
    { field: 'fields', before: 'Nome, Telefone', after: 'Nome, Telefone, E-mail' },
    { field: 'format', before: 'CSV', after: 'Excel' },
    { field: 'onlyConfirmed', before: false, after: true },
  ]

  it('os campos com o mesmo nome da planilha da auditoria', () => {
    expect(auditChanges(mudanca).map(c => auditFieldLabel(c.field))).toEqual(['Nome', 'Campos', 'Formato', 'Só confirmadas'])
  })

  it('os valores saem como vieram (rótulos e o nome do formato); "Só confirmadas" em sim/não', () => {
    expect(formatAuditValue('fields', 'Nome, Telefone, E-mail')).toBe('Nome, Telefone, E-mail')
    expect(formatAuditValue('format', 'Excel')).toBe('Excel')
    expect(formatAuditValue('format', null)).toBe('—')
    expect(formatAuditValue('onlyConfirmed', true)).toBe('Sim')
    expect(formatAuditValue('onlyConfirmed', false)).toBe('Não')
  })

  it('visão da lista (SR-149/SR-150): "Filtros" com o texto em palavras como veio', () => {
    expect(auditFieldLabel('filters')).toBe('Filtros')
    const texto = 'Tipo: Entrada · Sem transferências entre caixas · Período: mês passado'
    expect(formatAuditValue('filters', texto)).toBe(texto)
    expect(formatAuditValue('filters', null)).toBe('—')
  })
})

describe('auditoria: reabrir o mês (Fechamento de caixa)', () => {
  // DELETE /admin/finance/closings/:id apaga o fechamento; a trilha guarda o que
  // estava fechado em `changes` (back: audit-snapshot.ts + removedSnapshot).
  const reabertura = [
    { field: 'month', before: '2026-10', after: null },
    { field: 'account', before: 'BANCO', after: null },
    { field: 'expectedBalanceCents', before: 130000, after: null },
    { field: 'countedBalanceCents', before: 129500, after: null },
    { field: 'differenceCents', before: -500, after: null },
    { field: 'notes', before: 'FALTOU TROCO', after: null },
    { field: 'closedAt', before: '2026-10-31T20:00:00.000Z', after: null },
  ]

  it('cada campo guardado tem nome em português', () => {
    expect(auditChanges(reabertura).map(c => auditFieldLabel(c.field))).toEqual([
      'Mês', 'Caixa', 'Saldo esperado', 'Saldo contado', 'Diferença', 'Observações', 'Fechado em',
    ])
  })

  it('valores legíveis: mês "10/2026", dinheiro em reais e a hora do fechamento em Brasília', () => {
    expect(formatAuditValue('month', '2026-10')).toBe('10/2026')
    expect(formatAuditValue('countedBalanceCents', 129500).replace(/\s/g, ' ')).toBe('R$ 1.295,00')
    expect(formatAuditValue('differenceCents', -500).replace(/\s/g, ' ')).toBe('-R$ 5,00')
    expect(formatAuditValue('closedAt', '2026-10-31T20:00:00.000Z')).toMatch(/31\/10\/2026,? 17:00/)
    expect(formatAuditValue('month', null)).toBe('—')
  })

  it('o formato de mês vale só para campo de mês (texto "2026-10" em outro campo sai como veio)', () => {
    expect(formatAuditValue('startMonth', '2026-01')).toBe('01/2026')
    expect(formatAuditValue('description', '2026-10')).toBe('2026-10')
  })
})

describe('auditoria: lista de alterações', () => {
  it('ignora resposta antiga ou malformada', () => {
    expect(auditChanges(null)).toEqual([])
    expect(auditChanges('x')).toEqual([])
    expect(auditChanges([{ field: 'name', before: 'A', after: 'B' }, { lixo: true }, null])).toEqual([
      { field: 'name', before: 'A', after: 'B' },
    ])
  })
})
