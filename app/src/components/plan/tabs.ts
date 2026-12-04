export type Group = 'accounts' | 'schedules' | 'budgets' | 'goals' | 'debts'
export type Tab = Group | 'cushion'

export const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'accounts', label: 'Balances', empty: 'No accounts yet. Add checking first: Plan uses its available balance.' },
  { id: 'schedules', label: 'Bills and paydays', empty: 'No bills or paydays yet.' },
  { id: 'budgets', label: 'Budgets', empty: 'No monthly budgets yet.' },
  { id: 'goals', label: 'Goals', empty: 'No savings goals yet.' },
  { id: 'debts', label: 'Debt payments', empty: 'No debt payment plans yet. Add the debt as a balance first.' },
  { id: 'cushion', label: 'Safety buffer and alerts', empty: '' },
]
