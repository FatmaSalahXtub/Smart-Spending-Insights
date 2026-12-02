import { useSyncExternalStore } from 'react';
import { DICT, RULES, INNER } from './translations';
import { codeFromEnglishName, currencyName } from './currencies';

export type Lang = 'ar' | 'fr' | 'en';
export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: 'ar', label: 'العربية', short: 'ع' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'en', label: 'English', short: 'EN' },
];

const KEY = 'masroufi_lang';
const IDX: Record<Lang, number> = { ar: 0, fr: 1, en: 2 };

function initialLang(): Lang {
  try {
    const s = localStorage.getItem(KEY) as Lang | null;
    if (s && IDX[s] !== undefined) return s;
  } catch {}
  return 'ar';
}

let lang: Lang = initialLang();
const subs = new Set<() => void>();

export const getLang = () => lang;
export const getLocale = () => (lang === 'ar' ? 'ar-TN-u-nu-latn' : lang === 'fr' ? 'fr-TN' : 'en-GB');
export const getNumLocale = () => (lang === 'en' ? 'en-GB' : 'fr-TN');
export const getLangName = () => (lang === 'ar' ? 'Arabic' : lang === 'fr' ? 'French' : 'English');

// ---- text translation ---------------------------------------------------
export function translate(s: string): string {
  if (lang === 'en') return s;
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!m || !m[2]) return s;
  const core = m[2];
  const hit = DICT[core] ?? DICT[core.replace(/\s+/g, ' ')];
  if (hit) return m[1] + hit[IDX[lang]] + m[3];
  for (const r of RULES) {
    if (r.re.test(core)) {
      let out = core.replace(r.re, r[lang]);
      for (const k of INNER) if (out.includes(k)) out = out.split(k).join(DICT[k][IDX[lang]]);
      return m[1] + out + m[3];
    }
  }
  const cur = codeFromEnglishName(core);
  if (cur) return m[1] + currencyName(cur, lang) + m[3];
  return s;
}

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const origText = new WeakMap<Text, string>();
const doneText = new WeakMap<Text, string>();
const origAttr = new WeakMap<Element, Record<string, string>>();
const doneAttr = new WeakMap<Element, Record<string, string>>();

function skipNode(n: Node): boolean {
  const p = n.parentElement;
  if (!p) return true;
  const tag = p.tagName;
  return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'TEXTAREA' || !!p.closest('[data-no-i18n]');
}

function doText(n: Text) {
  if (skipNode(n)) return;
  const cur = n.data;
  let o = origText.get(n);
  if (o === undefined || doneText.get(n) !== cur) {
    o = cur;
    origText.set(n, o);
  }
  const t = translate(o);
  doneText.set(n, t);
  if (cur !== t) n.data = t;
}

function doAttrs(el: Element) {
  if (el.closest('[data-no-i18n]')) return;
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a)!;
    const o = origAttr.get(el) ?? {};
    const d = doneAttr.get(el) ?? {};
    if (o[a] === undefined || d[a] !== cur) o[a] = cur;
    const t = translate(o[a]);
    d[a] = t;
    origAttr.set(el, o);
    doneAttr.set(el, d);
    if (cur !== t) el.setAttribute(a, t);
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  doAttrs(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = w.nextNode())) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text);
    else doAttrs(n as Element);
  }
}

function applyDocument() {
  const el = document.documentElement;
  el.lang = lang;
  el.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'مصروفي — دفتر مصاريفك' : lang === 'fr' ? 'Masroufi — Gestion de vos dépenses' : 'Masroufi — Expense Tracker';
  walk(document.body);
}

export function setLang(next: Lang) {
  lang = next;
  try { localStorage.setItem(KEY, next); } catch {}
  applyDocument();
  subs.forEach((f) => f());
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => lang
  );
}

export function initI18n() {
  applyDocument();
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') doText(m.target as Text);
      else if (m.type === 'attributes') doAttrs(m.target as Element);
      else m.addedNodes.forEach((n) => walk(n));
    }
  });
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
