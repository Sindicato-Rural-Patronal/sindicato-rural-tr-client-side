import type { ReactNode } from 'react'

interface ErrorAlertProps {
  message: string | null
  /** Botão dentro da caixa, embaixo da frase (ex.: "Ver o horário" do formulário do curso). */
  action?: ReactNode
}

export function ErrorAlert({ message, action }: ErrorAlertProps) {
  if (!message) return null
  if (action) {
    return (
      <div className="flex flex-col items-start rounded-lg border border-destructive/20 bg-destructive-soft px-3 pt-2 text-sm text-destructive">
        <p role="alert">{message}</p>
        {action}
      </div>
    )
  }
  return (
    <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive-soft px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  )
}
