/** Formatting shared by server and client components. Dates are ISO `YYYY-MM-DD` in UTC. */

const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** `$1,643` — whole dollars, real minus sign for negatives. */
export function usd(n: number | null | undefined, fallback = '—') {
  if (n === null || n === undefined || !Number.isFinite(n)) return fallback
  const text = whole.format(Math.abs(n))
  return n < 0 && Math.round(Math.abs(n)) !== 0 ? '−' + text : text
}

/** `$39.99` — cents shown, real minus sign for negatives. */
export function usdCents(n: number | null | undefined, fallback = '—') {
  if (n === null || n === undefined || !Number.isFinite(n)) return fallback
  const text = exact.format(Math.abs(n))
  return n < 0 && Math.abs(n) >= 0.005 ? '−' + text : text
}

/** Signed amount for ledgers: `−$12.40` or `+$2,425.00`. */
export function signedCents(n: number) {
  return (n < 0 ? '−' : '+') + exact.format(Math.abs(n))
}

/** Money in another currency, e.g. `€12.00`. Falls back to a code suffix. */
export function foreign(n: number, currency: string | null) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency ?? 'USD' }).format(Math.abs(n))
  } catch {
    return Math.abs(n).toFixed(2) + ' ' + (currency ?? '')
  }
}

const utc = (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso)

/** `Dec 15` */
export function shortDate(iso: string) {
  return utc(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** `Mon, Dec 14` */
export function longDate(iso: string) {
  return utc(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** `Aug 2027` */
export function monthYear(iso: string) {
  return utc(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** `November` */
export function monthName(isoMonth: string) {
  return utc(isoMonth.slice(0, 7) + '-01').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
}

/** `Nov 14 and Nov 28`, `Nov 1, Nov 8 and Nov 15` */
export function listJoin(items: string[]) {
  if (items.length <= 1) return items.join('')
  return items.slice(0, -1).join(', ') + ' and ' + items.at(-1)
}

export function plural(n: number, one: string, many = one + 's') {
  return n + ' ' + (n === 1 ? one : many)
}

const CATEGORY_NAMES: Record<string, string> = {
  FOOD_AND_DRINK: 'Food and drink',
  GENERAL_MERCHANDISE: 'Shopping',
  TRANSPORTATION: 'Transport',
  RENT_AND_UTILITIES: 'Rent and utilities',
  ENTERTAINMENT: 'Entertainment',
  MEDICAL: 'Health',
  PERSONAL_CARE: 'Personal care',
  GENERAL_SERVICES: 'Services',
  GOVERNMENT_AND_NON_PROFIT: 'Government and nonprofit',
  HOME_IMPROVEMENT: 'Home',
  TRAVEL: 'Travel',
  LOAN_PAYMENTS: 'Loan payments',
  BANK_FEES: 'Bank fees',
  INCOME: 'Income',
  TRANSFER_IN: 'Transfers in',
  TRANSFER_OUT: 'Transfers out',
  OTHER: 'Other',
}

/** Turns Plaid categories such as `FOOD_AND_DRINK_GROCERIES` into readable names. */
export function categoryName(category: string | null | undefined) {
  if (!category) return 'Uncategorized'
  if (CATEGORY_NAMES[category]) return CATEGORY_NAMES[category]
  for (const [key, name] of Object.entries(CATEGORY_NAMES)) {
    if (category.startsWith(key + '_')) return humanize(category.slice(key.length + 1)) || name
  }
  return humanize(category)
}

function humanize(raw: string) {
  const text = raw.replaceAll('_', ' ').toLowerCase().trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}
