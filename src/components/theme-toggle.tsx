import { Moon, Sun } from 'lucide-react';
import { useUiPreferences } from '../lib/preferences';
import { Button } from './ui/button';

export function ThemeToggle() {
  const theme = useUiPreferences((state) => state.theme);
  const toggleTheme = useUiPreferences((state) => state.toggleTheme);
  const nextTheme = theme === 'light' ? 'dark' : 'light';
  const Icon = theme === 'light' ? Moon : Sun;

  return (
    <Button
      aria-label="Toggle color theme"
      aria-pressed={theme === 'dark'}
      className="theme-toggle"
      onClick={toggleTheme}
      size="icon"
      title={`Switch to ${nextTheme} theme`}
      variant="outline"
    >
      <Icon aria-hidden="true" size={18} />
      <span className="sr-only">Switch to {nextTheme} theme</span>
    </Button>
  );
}
