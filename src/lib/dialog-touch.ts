// Toque e altura das janelas no celular (abaixo de 768 px; SR-202). Vai no `className` do
// `DialogContent`. O computador não muda.

/**
 * O "x" de fechar com 44 × 44 px de toque e o mesmo desenho (32 px): o `::after` passa 7 px
 * da caixa de dentro do botão, que tem 30 px por causa da borda, como no calendário do
 * `DatePicker`. O título não chega lá: o `DialogHeader` reserva a direita.
 */
export const DIALOG_CLOSE_TOUCH = [
  'max-md:[&>[data-slot=dialog-close]]:after:absolute',
  'max-md:[&>[data-slot=dialog-close]]:after:-inset-[7px]',
].join(' ')

/** A janela rola quando não cabe na altura do celular, em vez de cortar o título e os botões. */
export const DIALOG_SCROLL_MOBILE = 'max-md:max-h-[90vh] max-md:overflow-y-auto'
