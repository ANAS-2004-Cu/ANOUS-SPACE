import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const STORAGE_KEY = 'anous-space:lang';
const listeners = new Set<() => void>();

function readInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // Storage can be blocked; fall back to the browser language.
  }
  return typeof navigator !== 'undefined' && navigator.language?.startsWith('ar') ? 'ar' : 'en';
}

let currentLang: Lang = readInitialLang();

function applyToDocument(lang: Lang) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'ANOUS-SPACE — أنس جمال' : 'ANOUS-SPACE — Anas Gamal';
}

applyToDocument(currentLang);

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang) {
  if (lang === currentLang) return;
  currentLang = lang;
  applyToDocument(lang);
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // The choice just won't survive a reload.
  }
  listeners.forEach((notify) => notify());
}

/** Picks the text for the active language. Call it at render or event time, not at module load. */
export function tr(en: string, ar: string): string {
  return currentLang === 'ar' ? ar : en;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** Re-renders the calling component when the language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

/** A counted noun. Arabic has its own forms for one, two, 3-10 and larger numbers. */
export function count(n: number, en: [string, string], ar: [string, string, string, string]): string {
  if (currentLang === 'en') return `${n} ${n === 1 ? en[0] : en[1]}`;
  const [one, two, few, many] = ar;
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
}
