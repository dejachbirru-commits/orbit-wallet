// ORBIT universal account and double-entry ledger primitives.
// Money is represented as integer minor units; never use floating-point amounts.
export const ACCOUNT_TYPES = Object.freeze([
  'personal', 'business', 'savings', 'investment', 'project', 'humanitarian',
  'community', 'trade', 'lending', 'borrowing', 'treasury', 'escrow'
]);

export const ACCOUNT_STATUSES = Object.freeze(['active', 'frozen', 'closed']);
export const ENTRY_STATUSES = Object.freeze(['draft', 'posted', 'reversed']);

const text = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(field + ' is required.');
  return value.trim();
};
const integer = (value, field) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(field + ' must be a non-negative safe integer in minor units.');
  return value;
};

export function createAccount({ id, ownerId, name, type, currency, status = 'active' }) {
  id = text(id, 'Account ID');
  ownerId = text(ownerId, 'Owner ID');
  name = text(name, 'Account name');
  currency = text(currency, 'Currency').toUpperCase();
  if (!ACCOUNT_TYPES.includes(type)) throw new Error('Unsupported account type.');
  if (!/^[A-Z]{3,8}$/.test(currency)) throw new Error('Currency must be a 3–8 letter code.');
  if (!ACCOUNT_STATUSES.includes(status)) throw new Error('Unsupported account status.');
  return Object.freeze({ id, ownerId, name, type, currency, status });
}

export function createJournalEntry({ id, reference, description = '', currency, lines, createdAt = new Date().toISOString() }) {
  id = text(id, 'Entry ID');
  reference = text(reference, 'Reference');
  currency = text(currency, 'Currency').toUpperCase();
  if (!Array.isArray(lines) || lines.length < 2) throw new Error('A journal entry requires at least two ledger lines.');
  const normalized = lines.map((line, index) => {
    const accountId = text(line.accountId, 'Line ' + (index + 1) + ' account ID');
    const debit = integer(line.debitMinor ?? 0, 'Debit');
    const credit = integer(line.creditMinor ?? 0, 'Credit');
    if ((debit === 0) === (credit === 0)) throw new Error('Each line must contain either a debit or a credit, not both.');
    return Object.freeze({ accountId, debitMinor: debit, creditMinor: credit, memo: String(line.memo || '') });
  });
  const debits = normalized.reduce((sum, line) => sum + line.debitMinor, 0);
  const credits = normalized.reduce((sum, line) => sum + line.creditMinor, 0);
  if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits) || debits !== credits || debits === 0) {
    throw new Error('Journal entry is not balanced: total debits must equal total credits.');
  }
  return Object.freeze({
    id, reference, description: String(description), currency, lines: Object.freeze(normalized),
    totalMinor: debits, status: 'draft', createdAt
  });
}

export function postJournalEntry(entry, accounts) {
  if (!entry || entry.status !== 'draft') throw new Error('Only draft journal entries can be posted.');
  const byId = new Map(accounts.map(account => [account.id, account]));
  for (const line of entry.lines) {
    const account = byId.get(line.accountId);
    if (!account) throw new Error('Ledger account not found: ' + line.accountId);
    if (account.status !== 'active') throw new Error('Ledger account is not active: ' + line.accountId);
    if (account.currency !== entry.currency) throw new Error('All accounts in an entry must use the entry currency.');
  }
  return Object.freeze({ ...entry, status: 'posted', postedAt: new Date().toISOString() });
}

export function accountBalanceMinor(accountId, entries) {
  text(accountId, 'Account ID');
  return entries.filter(entry => entry.status === 'posted').reduce((balance, entry) => {
    return balance + entry.lines.reduce((sum, line) => sum + (line.accountId === accountId ? line.debitMinor - line.creditMinor : 0), 0);
  }, 0);
}
