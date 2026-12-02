// Типы данных раздела «Финансы» — журнал доходов/расходов, регулярные/разовые
// платежи и расчёт «сколько нужно накопить к дате X».

export type FinTxType = 'income' | 'expense';

export interface FinBill {
  id: string;
  name: string;
  category: string;
  amount: number;
  is_recurring: boolean;
  due_day: number;
  one_off_date: string | null;
  active: boolean;
  last_paid_period: string;
  notes: string;
  created_at: string;
  updated_at: string;
  next_due_date: string | null;
  paid_current_period: boolean;
  days_until_due: number | null;
}

export interface FinTransaction {
  id: string;
  type: FinTxType;
  category: string;
  amount: number;
  date_str: string;
  note: string;
  linked_bill_id: string | null;
  created_at: string;
}

export interface FinBalance {
  opening_balance: number;
  total_income: number;
  total_expense: number;
  current_balance: number;
}

export interface FinForecastItem {
  bill_id: string;
  name: string;
  category: string;
  amount: number;
  due_date: string;
}

export interface FinForecast {
  start_date: string;
  target_date: string;
  items: FinForecastItem[];
  total_needed: number;
  current_balance: number;
  shortfall: number;
  surplus: number;
}

export interface FinStats {
  current_balance: number;
  month_income: number;
  month_expense: number;
  month_expense_by_category: Record<string, number>;
  active_bills: number;
}

export interface FinCategoryMeta {
  id: string;
  label: string;
  icon: string;
}

export const TX_TYPE_LABELS: Record<FinTxType, string> = {
  income: 'Доход',
  expense: 'Расход',
};
