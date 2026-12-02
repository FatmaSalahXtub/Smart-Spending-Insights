// Every active ISO 4217 currency. Names come from the browser (Intl) in the language of the interface.
export const ALL_CURRENCY_CODES: string[] = (
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL'
).split(' ');

export const POPULAR_CURRENCIES = ['TND', 'EUR', 'USD', 'GBP', 'MAD', 'DZD', 'LYD', 'EGP', 'SAR', 'AED', 'CAD', 'TRY'];

const CODE_SET = new Set(ALL_CURRENCY_CODES);
export const isCurrencyCode = (code: string) => CODE_SET.has(code);

const namers: Record<string, any> = {};
function namer(locale: string) {
  if (!(locale in namers)) {
    try {
      namers[locale] = new (Intl as any).DisplayNames([locale], { type: 'currency' });
    } catch {
      namers[locale] = null;
    }
  }
  return namers[locale];
}

/** Currency name in the requested language ('ar' | 'fr' | 'en'). Falls back to the code. */
export function currencyName(code: string, lang: string): string {
  try {
    const n: string = namer(lang)?.of(code) || code;
    return lang === 'fr' ? n.charAt(0).toUpperCase() + n.slice(1) : n;
  } catch {
    return code;
  }
}

const symbolCache: Record<string, string> = {};
export function currencySymbol(code: string): string {
  if (code === 'TND') return 'DT';
  if (!(code in symbolCache)) {
    try {
      const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'symbol' }).formatToParts(1);
      symbolCache[code] = parts.find((p) => p.type === 'currency')?.value || code;
    } catch {
      symbolCache[code] = code;
    }
  }
  return symbolCache[code];
}

export function currencyDecimals(code: string): number {
  if (code === 'TND') return 3;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

let englishNameIndex: Map<string, string> | null = null;
/** English currency name -> code (used to translate names that appear as plain text). */
export function codeFromEnglishName(name: string): string | undefined {
  if (!englishNameIndex) {
    englishNameIndex = new Map();
    for (const code of ALL_CURRENCY_CODES) englishNameIndex.set(currencyName(code, 'en'), code);
  }
  return englishNameIndex.get(name);
}
