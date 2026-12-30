import { Moon, Sun } from 'lucide-react'
import { IconButton } from '@/shared/ui/IconButton'
import { useTheme } from './theme.store'

export function ThemeToggle() {
  const theme = useTheme((s) => s.theme)
  const toggle = useTheme((s) => s.toggle)
  const Icon = theme === 'dark' ? Sun : Moon

  return (
    <IconButton
      label={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      onClick={toggle}
      className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-raised hover:text-text"
    >
      <Icon className="size-4" />
    </IconButton>
  )
}
