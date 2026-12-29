import { useEffect, useState } from 'react'
import { layoutWidth, onLayoutChange } from '../utils/layoutWidth'

/** Vrai sur un écran de téléphone (largeur de mise en page ≤ `maxWidth` px). */
export function useNarrow(maxWidth = 720): boolean {
  const [narrow, setNarrow] = useState(() => layoutWidth() <= maxWidth)
  useEffect(() => {
    const update = () => setNarrow(layoutWidth() <= maxWidth)
    update()
    return onLayoutChange(update)
  }, [maxWidth])
  return narrow
}
