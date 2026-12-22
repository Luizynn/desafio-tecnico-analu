/**
 * Mensagem de erro logo abaixo de um campo de modal (D-23, item 4; D-45,
 * item 2), com "!" além da cor (nada só por cor). O `id` vai no texto, para o
 * `aria-describedby` do campo ler só a mensagem.
 */
export function FieldError({
  id,
  message,
}: {
  readonly id: string
  /** `null` não desenha nada. */
  readonly message: string | null
}) {
  if (message === null) return null
  return (
    <p className="flex gap-1 text-caption text-red">
      <span aria-hidden="true" className="font-semibold">
        !
      </span>
      <span id={id}>{message}</span>
    </p>
  )
}
