import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { AgendaPdfDay } from '@/lib/agenda-pdf'

// Os PDFs da agenda (lista detalhada e quadro da semana) abrem numa aba nova e
// só baixam o arquivo quando a aba é bloqueada (SR-207). Com 'noopener' no
// window.open o navegador devolvia null mesmo abrindo a aba, e a lista
// detalhada abria a aba E baixava o arquivo toda vez.

const saveBlob = vi.fn()
vi.mock('@/utils/download', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/download')>()),
  saveBlob: (...args: unknown[]) => saveBlob(...args),
}))
// Desenhar o PDF de verdade não interessa aqui (os *.render.test.tsx cuidam disso).
vi.mock('@react-pdf/renderer', async importOriginal => ({
  ...(await importOriginal<typeof import('@react-pdf/renderer')>()),
  pdf: () => ({ toBlob: () => Promise.resolve(new Blob(['%PDF'], { type: 'application/pdf' })) }),
}))

const { abrirOuBaixarPdf } = await import('@/lib/agenda-abrir-pdf')
const { printAgendaPdf } = await import('@/lib/agenda-pdf')
const { printQuadroDaSemana } = await import('@/lib/agenda-quadro-pdf')
const { quadroDaSemana } = await import('@/lib/agenda-quadro')

let open: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  saveBlob.mockReset()
  // O jsdom não tem createObjectURL.
  URL.createObjectURL = vi.fn(() => 'blob:agenda')
  URL.revokeObjectURL = vi.fn()
  open = vi.spyOn(window, 'open')
})
afterEach(() => { open.mockRestore() })

/** Uma aba "aberta": o opener começa apontando para esta janela. */
function abaAberta() {
  const aba = { opener: window } as unknown as Window
  open.mockReturnValue(aba)
  return aba
}

describe('abrirOuBaixarPdf', () => {
  it('abre numa aba nova, sem noopener, corta o opener e não baixa', () => {
    const aba = abaAberta()
    abrirOuBaixarPdf(new Blob(['%PDF']), 'agenda.pdf')
    expect(open).toHaveBeenCalledWith('blob:agenda', '_blank')
    expect(open.mock.calls[0]).toHaveLength(2)
    expect(aba.opener).toBeNull()
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('com a aba bloqueada, baixa o arquivo', () => {
    open.mockReturnValue(null)
    const blob = new Blob(['%PDF'])
    abrirOuBaixarPdf(blob, 'agenda.pdf')
    expect(saveBlob).toHaveBeenCalledWith(blob, 'agenda.pdf')
  })
})

describe('os dois PDFs da agenda usam o mesmo jeito', () => {
  const dia: AgendaPdfDay = { date: '2026-12-21', items: [] }
  const quadro = quadroDaSemana([], [{ id: 'r1', name: 'AUDITORIO' }], '2026-12-23')

  it('a lista detalhada abre a aba e não baixa', async () => {
    abaAberta()
    await printAgendaPdf([dia], '2026-12-21', '2026-12-21')
    expect(open).toHaveBeenCalledWith('blob:agenda', '_blank')
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('a lista detalhada baixa quando a aba é bloqueada', async () => {
    open.mockReturnValue(null)
    await printAgendaPdf([dia], '2026-12-21', '2026-12-27')
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.pdf$/))
  })

  it('o quadro da semana abre a aba e, bloqueada, baixa com o nome da semana', async () => {
    abaAberta()
    await printQuadroDaSemana(quadro)
    expect(open).toHaveBeenCalledWith('blob:agenda', '_blank')
    expect(saveBlob).not.toHaveBeenCalled()

    open.mockReturnValue(null)
    await printQuadroDaSemana(quadro)
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'quadro-da-semana-2026-12-21-a-2026-12-27.pdf')
  })
})
