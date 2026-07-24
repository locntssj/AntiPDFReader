import { useState, useEffect } from 'react';
import { getSettings, saveSettings } from '../utils/tauriBridge';

export function useTheme() {
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    // Load theme from settings
    getSettings().then(settings => {
      if (settings && settings.theme) {
        setTheme(settings.theme);
        document.documentElement.dataset.theme = settings.theme;
      } else {
        document.documentElement.dataset.theme = 'dark';
      }
    });
  }, []);

  const applyTheme = (next) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    getSettings().then(settings => {
      saveSettings({ ...settings, theme: next });
    });
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : theme === 'light' ? 'sepia' : 'dark';
    applyTheme(next);
  };

  return { theme, toggleTheme, setTheme: applyTheme };
}
