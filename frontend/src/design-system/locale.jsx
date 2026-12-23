import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { languages, messages } from './messages.js';

const LocaleContext = createContext(null);
const key = 'vefa-loyalty.locale';

function initialLocale() {
  try {
    const saved = localStorage.getItem(key);
    return languages.some(({ value }) => value === saved) ? saved : 'ar';
  } catch {
    return 'ar';
  }
}

export function LocaleProvider({ children }) {
  const [locale, setLocale] = useState(initialLocale);
  const value = useMemo(() => ({
    locale,
    direction: languages.find((item) => item.value === locale).direction,
    t: messages[locale],
    setLocale: (next) => {
      if (languages.some(({ value }) => value === next)) setLocale(next);
    },
  }), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = value.direction;
    try { localStorage.setItem(key, locale); } catch { /* storage optional */ }
  }, [locale, value.direction]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('LocaleProvider is required');
  return context;
}
