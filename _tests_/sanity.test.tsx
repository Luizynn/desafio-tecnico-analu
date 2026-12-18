import { useState } from 'react'
import { expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

function Contador() {
  const [n, setN] = useState(0)
  return <button onClick={() => setN(n + 1)}>Cliques: {n}</button>
}

test('incrementa ao clicar', async () => {
  const user = userEvent.setup()
  render(<Contador />)
  const botao = screen.getByRole('button', { name: 'Cliques: 0' })
  await user.click(botao)
  expect(botao).toHaveTextContent('Cliques: 1')
})
