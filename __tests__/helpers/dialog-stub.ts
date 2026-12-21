/**
 * Stub do `<dialog>` nativo para o jsdom (que não tem `showModal`/`close`).
 *
 * Imita só o que os testes precisam do navegador:
 * - `showModal()` põe o atributo `open` e foca o `[autofocus]` (ou o primeiro
 *   botão/campo) de dentro;
 * - `close()` tira `open` e dispara o evento `close`;
 * - Esc dispara `cancel` (cancelável) e, se ninguém der `preventDefault()`,
 *   fecha, como o navegador faz;
 * - NÃO devolve o foco a quem abriu (o navegador faz, mas o ⋯ pode ter sido
 *   recriado; a implementação deve focá-lo por conta própria, ver
 *   `docs/design/dialogos.md`) e NÃO emula `inert`: foco preso e "resto da
 *   página inerte" (CA-118) só são verificados no E2E.
 * - Clique no fundo = clique no próprio `<dialog>` (`event.target === dialog`).
 */
const FOCUSABLE = 'button, input, select, textarea, [href], [tabindex]'

export function installDialogStub(): void {
  const proto = HTMLDialogElement.prototype
  const open = new Set<HTMLDialogElement>()

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    const top = [...open].at(-1)
    if (!top) return
    const cancel = new Event('cancel', { cancelable: true })
    top.dispatchEvent(cancel)
    if (!cancel.defaultPrevented) top.close()
  }

  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
    open.add(this)
    document.addEventListener('keydown', onKeyDown)
    const target =
      this.querySelector<HTMLElement>('[autofocus]') ??
      this.querySelector<HTMLElement>(FOCUSABLE)
    target?.focus()
  }
  proto.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    open.delete(this)
    if (open.size === 0) document.removeEventListener('keydown', onKeyDown)
    this.dispatchEvent(new Event('close'))
  }
}
