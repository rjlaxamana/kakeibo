import type { AppSettings, CategoryRecord } from './types';

export const DEFAULT_EXPENSE_CATEGORIES: CategoryRecord[] = [
  {
    id: 'necessities',
    type: 'expense',
    name: 'Necessities',
    icon: '🛒',
    color: '#e8a0b4',
    sortOrder: 1,
  },
  { id: 'bills', type: 'expense', name: 'Bills', icon: '🧾', color: '#7ec8a0', sortOrder: 2 },
  {
    id: 'eating-out',
    type: 'expense',
    name: 'Eating Out',
    icon: '🍽️',
    color: '#6ab4d4',
    sortOrder: 3,
  },
  {
    id: 'transport',
    type: 'expense',
    name: 'Transport',
    icon: '🚃',
    color: '#f0c070',
    sortOrder: 4,
  },
  { id: 'apparel', type: 'expense', name: 'Apparel', icon: '🛍️', color: '#c09ee8', sortOrder: 5 },
  {
    id: 'entertainment',
    type: 'expense',
    name: 'Entertainment',
    icon: '🎮',
    color: '#e07878',
    sortOrder: 6,
  },
  { id: 'travel', type: 'expense', name: 'Travel', icon: '✈️', color: '#70c8c0', sortOrder: 7 },
  { id: 'health', type: 'expense', name: 'Health', icon: '💊', color: '#e8b070', sortOrder: 8 },
  {
    id: 'self-care',
    type: 'expense',
    name: 'Self Care',
    icon: '💆',
    color: '#a0c8e8',
    sortOrder: 9,
  },
  { id: 'gifts', type: 'expense', name: 'Gifts', icon: '🎁', color: '#d0e870', sortOrder: 10 },
  {
    id: 'investments',
    type: 'expense',
    name: 'Investments',
    icon: '📈',
    color: '#e8d0a0',
    sortOrder: 11,
  },
  { id: 'others', type: 'expense', name: 'Others', icon: '📦', color: '#b4a0e8', sortOrder: 12 },
];

export const DEFAULT_INCOME_CATEGORIES: CategoryRecord[] = [
  {
    id: 'remittance',
    type: 'income',
    name: 'Remittance',
    icon: '💸',
    color: '#7ec8a0',
    sortOrder: 1,
  },
  {
    id: 'scholarship',
    type: 'income',
    name: 'Scholarship',
    icon: '🎓',
    color: '#6ab4d4',
    sortOrder: 2,
  },
  {
    id: 'reimbursement',
    type: 'income',
    name: 'Reimbursement',
    icon: '⏮️',
    color: '#f0c070',
    sortOrder: 3,
  },
  { id: 'baito', type: 'income', name: 'Baito', icon: '💼', color: '#c09ee8', sortOrder: 4 },
  { id: 'inc-others', type: 'income', name: 'Others', icon: '📦', color: '#b4a0e8', sortOrder: 5 },
];

export const DEFAULT_SETTINGS: AppSettings = {
  currency: 'JPY',
  notifications: {
    osEnabled: false,
    limitWarning: true,
    limitReached: true,
    recurringAutoLog: true,
  },
  theme: 'system',
  chartRange: {
    mode: 'current_year',
  },
};

export const CATEGORY_COLOR_PALETTE = [
  '#e8a0b4',
  '#7ec8a0',
  '#6ab4d4',
  '#f0c070',
  '#c09ee8',
  '#e07878',
  '#70c8c0',
  '#e8b070',
  '#a0c8e8',
  '#d0e870',
  '#e8d0a0',
  '#b4a0e8',
];
