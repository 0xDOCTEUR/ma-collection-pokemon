import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { UiSelect, type UiOption } from './UiSelect'

interface OptionProps {
  value?: string | number
  children?: ReactNode
  disabled?: boolean
}

/** Texte d'un nœud React (« {n} notées », « Top {n} »…). */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

/** Les <option> d'un menu, même rangées dans des groupes ou produites par un .map(). */
function collectOptions(children: ReactNode, out: UiOption<string>[] = []): UiOption<string>[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    const el = child as ReactElement<OptionProps>
    if (el.type === 'option') {
      if (el.props.disabled) return
      const label = textOf(el.props.children).trim()
      out.push({ value: String(el.props.value ?? label), label })
    } else {
      collectOptions(el.props.children, out)
    }
  })
  return out
}

interface Props {
  value: string | number
  onChange: (event: { target: { value: string } }) => void
  children: ReactNode
  disabled?: boolean
  'aria-label'?: string
}

/**
 * Remplace un <select> natif par le menu au style du site, sans réécrire ses <option> :
 * on garde la même écriture (value, onChange(e.target.value), <option>…).
 */
export function FilterSelect({ value, onChange, children, disabled, 'aria-label': ariaLabel }: Props) {
  const options = collectOptions(children)
  return (
    <UiSelect
      value={String(value)}
      options={options}
      disabled={disabled}
      ariaLabel={ariaLabel}
      onChange={(v) => onChange({ target: { value: v } })}
    />
  )
}
