/** A colour and emoji per spending category, so lists read at a glance. */
const STYLES: Record<string, { emoji: string; color: string }> = {
  FOOD_AND_DRINK: { emoji: '🍜', color: '#e8590c' },
  GENERAL_MERCHANDISE: { emoji: '🛍️', color: '#7048e8' },
  TRANSPORTATION: { emoji: '🚕', color: '#1c7ed6' },
  RENT_AND_UTILITIES: { emoji: '🏠', color: '#007f5f' },
  ENTERTAINMENT: { emoji: '🎬', color: '#d6336c' },
  MEDICAL: { emoji: '🩺', color: '#0c8599' },
  PERSONAL_CARE: { emoji: '🧴', color: '#ae3ec9' },
  GENERAL_SERVICES: { emoji: '🧰', color: '#5c7cfa' },
  HOME_IMPROVEMENT: { emoji: '🔨', color: '#a0522d' },
  TRAVEL: { emoji: '✈️', color: '#1098ad' },
  LOAN_PAYMENTS: { emoji: '🏦', color: '#495057' },
  BANK_FEES: { emoji: '🧾', color: '#c92a2a' },
  INCOME: { emoji: '💵', color: '#2b8a3e' },
  TRANSFER_IN: { emoji: '↘️', color: '#2b8a3e' },
  TRANSFER_OUT: { emoji: '↗️', color: '#868e96' },
}
const FALLBACK = { emoji: '•', color: '#868e96' }

export function categoryStyle(category: string | null | undefined) {
  if (!category) return FALLBACK
  if (STYLES[category]) return STYLES[category]
  const key = Object.keys(STYLES).find((k) => category.startsWith(k + '_'))
  return key ? STYLES[key] : FALLBACK
}
