import type { ButtonHTMLAttributes } from 'react'
import { Tooltip } from './Tooltip'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'aria-label'> & {
  /** What the icon means: the tooltip on hover or focus, and the name a screen reader says. */
  label: string
  side?: 'top' | 'right' | 'bottom' | 'left'
}

/**
 * A button with an icon and no words. `label` is required because an icon alone is a
 * guess, and it is the only way to build one — a bare `<button>` around an icon has
 * no name at all.
 */
export function IconButton({ label, side = 'bottom', type = 'button', ...button }: Props) {
  return (
    <Tooltip label={label} side={side}>
      <button {...button} type={type} aria-label={label} />
    </Tooltip>
  )
}
