import { saveBlob } from '@/utils/download'

/**
 * Abre o PDF da agenda (lista detalhada e quadro da semana) numa aba nova; com
 * a aba bloqueada, baixa o arquivo. Sem 'noopener' no `window.open`: com ele o
 * navegador devolve null mesmo abrindo a aba, e o arquivo baixava toda vez
 * (a lista detalhada fazia isso até a SR-207). O `opener` é cortado à mão.
 */
export function abrirOuBaixarPdf(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob)
  const aba = window.open(url, '_blank')
  if (aba) aba.opener = null
  else saveBlob(blob, nome)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
