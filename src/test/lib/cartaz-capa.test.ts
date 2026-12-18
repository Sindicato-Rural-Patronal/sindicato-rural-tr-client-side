import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// A capa do cartaz (SR-202): quando o curso tem capa e ela não carrega, o cartaz sai sem a
// imagem e quem gerou é avisado. A biblioteca de PDF é trocada: aqui não se gera PDF de
// verdade (o desenho é de cartaz-pdf.render.test).

const saveBlob = vi.fn()
vi.mock('@/utils/download', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/download')>()),
  saveBlob: (...args: unknown[]) => saveBlob(...args),
}))
const pdf = vi.fn((_documento: { props: { capa: string | null } }) => ({ toBlob: () => Promise.resolve(new Blob(['%PDF'])) }))
vi.mock('@react-pdf/renderer', async importOriginal => ({
  ...(await importOriginal<typeof import('@react-pdf/renderer')>()),
  pdf: (documento: { props: { capa: string | null } }) => pdf(documento),
}))

const { downloadCartazPdf } = await import('@/lib/cartaz-pdf')
type Curso = Parameters<typeof downloadCartazPdf>[0]

const CAPA = 'https://exemplo.test/capa.jpg'
const curso = (coverImage?: string | null): Curso => ({
  title: 'Liderança Rural', description: '', startDate: '2026-10-05', endDate: '2026-10-07',
  startTime: '08:00', endTime: '17:00', location: 'AUDITORIO', price: 0, registrationDeadline: null,
  instructorName: '', coverImage,
})
const org = { phone: '', street: '', district: '', city: '', state: '', zip: '' }
const gerar = (c: Curso) => downloadCartazPdf(c, org, 'www.exemplo.test/cursos')
/** A capa que foi para o documento. */
const capaNoCartaz = () => pdf.mock.calls[0][0].props.capa

const fetchFalso = vi.fn()
const responde = (type: string, ok = true) => fetchFalso.mockResolvedValue({ ok, blob: () => Promise.resolve(new Blob(['x'], { type })) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchFalso)
})
afterEach(() => vi.unstubAllGlobals())

describe('a capa do cartaz', () => {
  it('carregou: vai para o cartaz, sem aviso', async () => {
    responde('image/jpeg')
    expect(await gerar(curso(CAPA))).toEqual({ faltouCapa: false })
    expect(fetchFalso).toHaveBeenCalledWith(CAPA)
    expect(capaNoCartaz()).toMatch(/^data:image\/jpeg;base64,/)
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'cartaz-lideranca-rural.pdf')
  })

  it('curso sem capa: não busca nada e não avisa', async () => {
    for (const vazia of [null, undefined, '']) {
      expect(await gerar(curso(vazia))).toEqual({ faltouCapa: false })
    }
    expect(fetchFalso).not.toHaveBeenCalled()
  })

  it.each([
    ['sem rede', () => fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))],
    ['404', () => responde('image/jpeg', false)],
    ['formato que o PDF não lê', () => responde('image/webp')],
  ])('não carregou (%s): o cartaz baixa sem ela e avisa', async (_caso, simular) => {
    simular()
    expect(await gerar(curso(CAPA))).toEqual({ faltouCapa: true })
    expect(capaNoCartaz()).toBeNull()
    expect(saveBlob).toHaveBeenCalledTimes(1)
  })
})
