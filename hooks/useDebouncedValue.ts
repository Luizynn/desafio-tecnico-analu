'use client'

import { useEffect, useState } from 'react'

/** O valor, mas só depois de `delayMs` sem mudar (ex.: anunciar a busca ao parar de digitar). */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}
