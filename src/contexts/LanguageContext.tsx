import React, { createContext, useContext, useEffect, useState } from 'react';
import { Language } from '@/lib/i18n';
import { extractLangFromPathname } from '@/lib/seoRoutes';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'en';

    // Respect localized SEO entry paths (/gu/* or /hi/*) before falling back to stored preference
    const { lang: pathLang } = extractLangFromPathname(window.location.pathname);
    if (pathLang !== 'en') {
      return pathLang;
    }

    try {
      const savedLang = localStorage.getItem('app-language') as Language;
      if (savedLang === 'en' || savedLang === 'gu' || savedLang === 'hi') {
        return savedLang;
      }
    } catch {
      // Ignore storage errors in private browsing
    }
    return 'en';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('app-language', lang);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
