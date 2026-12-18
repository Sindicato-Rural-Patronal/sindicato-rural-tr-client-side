import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Presentation } from 'lucide-react'
import type { Course } from '@/@types/course'
import { Button } from '@/components/ui/button'
import { useOrgInfo } from '@/hooks/useSiteSettings'

/** O PDF já baixou: o aviso fica mais tempo, para a pessoa não imprimir sem perceber. */
const CARTAZ_SEM_CAPA = 'O cartaz saiu sem a capa: a imagem não carregou.'

/**
 * "Cartaz" (SR-196): o cartaz do curso em PDF, A4 em pé, para imprimir e pendurar no
 * mural. Só o que o site já mostra do curso, sem dado de inscrito, por isso não passa pela
 * auditoria. O endereço do site é o desta página (`window.location.host`) + "/cursos".
 */
export function CartazButton({ course }: { course: Course | null | undefined }) {
  const org = useOrgInfo()
  const [gerando, setGerando] = useState(false)

  async function gerar() {
    if (!course) return
    setGerando(true)
    try {
      const { downloadCartazPdf } = await import('@/lib/cartaz-pdf')
      const { faltouCapa } = await downloadCartazPdf(course, org, `${window.location.host}/cursos`)
      if (faltouCapa) toast.warning(CARTAZ_SEM_CAPA, { duration: 12000 })
    } catch {
      toast.error('Erro ao gerar o cartaz.')
    } finally {
      setGerando(false)
    }
  }

  return (
    <Button
      variant="outline"
      // 44 px de toque no celular sem mudar o desenho: o rodapé da janela tem os botões de 36 px
      // a 8 px um do outro, e o `::after` passa só 4 px em cima e embaixo, então não encosta neles.
      className="relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-[5px]"
      disabled={!course || gerando}
      onClick={gerar}
      title="Cartaz do curso em PDF para imprimir e pendurar no mural"
    >
      {gerando ? <Loader2 className="size-4 animate-spin" /> : <Presentation className="size-4" />} Cartaz
    </Button>
  )
}
