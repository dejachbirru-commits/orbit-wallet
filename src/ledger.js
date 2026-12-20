// ORBIT universal account and double-entry ledger primitives.
// All monetary values are integer minor units. Never use floating-point money.
export const ACCOUNT_TYPES = Object.freeze([
  'personal', 'business', 'savings', 'investment', 'project', 'humanitarian',
  'community', 'trade', 'lending', 'borrowing', 'treasury', 'escrow'
]);
export const ACCOUNT_STATUSES = Object.freeze(['active', 'frozen', 'closed']);
export const ENTRY_STATUSES = Object.freeze(['draft', 'posted', 'reversed']);

const requiredText = (value, field) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(field + ' is required.');
  return value.trim();
};
const minorUnits = (value, field) => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(field + ' must be a non-negative safe integer in minor units.');
  }
  return value;
};

export function createAccount({ id, ownerId, name, type, currency, status = 'active' }) {
  id = requiredText(id, 'Account ID');
  ownerId = requiredText(ownerId, 'Owner ID');
  name = requiredText(name, 'Account name');
  currency = requiredText(currency, 'Currency').toUpperCase();
  if (!ACCOUNT_TYPES.includes(type)) throw new Error('Unsupported account type.');
  if (!/^[A-Z]{3,8}$/.test(currency)) throw new Error('Currency must be a 3–8 letter code.');
  if (!ACCOUNT_STATUSES.includes(status)) throw new Error('Unsupported account status.');
  return Object.freeze({ id, ownerId, name, type, currency, status });
}

export function createJournalEntry({
  id, ownerId, reference, description = '', currency, lines, createdAt = new Date().toISOString()
}) {
  id = requiredText(id, 'Entry ID');
  ownerId = requiredText(ownerId, 'Owner ID');
  reference = requiredText(reference, 'Reference');
  currency = requiredText(currency, 'Currency').toUpperCase();
  if (!/^[A-Z]{3,8}$/.test(currency)) throw new Error('Currency must be a 3–8 letter code.');
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error('A journal entry requires at least two ledger lines.');
  }
  const normalized = lines.map((line, index) => {
    if (!line || typeof line !== 'object') throw new Error('Invalid ledger line.');
    const accountId = requiredText(line.accountId, 'Line ' + (index + 1) + ' account ID');
    const debit = minorUnits(line.debitMinor ?? 0, 'Debit');
    const credit = minorUnits(line.creditMinor ?? 0, 'Credit');
    if ((debit === 0) === (credit === 0)) {
      throw new Error('Each line must contain either a debit or a credit, not both.');
    }
    return Object.freeze({ accountId, debitMinor: debit, creditMinor: credit, memo: String(line.memo || '') });
  });
  const debits = normalized.reduce((sum, line) => sum + line.debitMinor, 0);
  const credits = normalized.reduce((sum, line) => sum + line.creditMinor, 0);
  if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits) || debits !== credits || debits === 0) {
    throw new Error('Journal entry is not balanced: total debits must equal total credits.');
  }
  const timestamp = new Date(createdAt);
  if (Number.isNaN(timestamp.getTime())) throw new Error('Created-at timestamp is invalid.');
  return Object.freeze({
    id, ownerId, reference, description: String(description), currency,
    lines: Object.freeze(normalized), totalMinor: debits, status: 'draft',
    createdAt: timestamp.toISOString()
  });
}

export function postJournalEntry(entry, accounts) {
  if (!entry || entry.status !== 'draft') throw new Error('Only draft journal entries can be posted.');
  if (!Array.isArray(accounts)) throw new Error('Accounts are required to post a journal entry.');
  const byId = new Map(accounts.map(account => [account.id, account]));
  for (const line of entry.lines) {
    const account = byId.get(line.accountId);
    if (!account) throw new Error('Ledger account not found: ' + line.accountId);
    if (account.ownerId !== entry.ownerId) throw new Error('All ledger accounts must belong to the journal owner.');
    if (account.status !== 'active') throw new Error('Ledger account is not active: ' + line.accountId);
    if (account.currency !== entry.currency) throw new Error('All accounts in an entry must use the entry currency.');
  }
  return Object.freeze({ ...entry, status: 'posted', postedAt: new Date().toISOString() });
}

// Reversals are new compensating entries; posted history is never edited.
export function reverseJournalEntry(entry, { id, reference, createdAt = new Date().toISOString() }) {
  if (!entry || entry.status !== 'posted') throw new Error('Only posted journal entries can be reversed.');
  return createJournalEntry({
    id, ownerId: entry.ownerId, reference,
    description: 'Reversal of ' + entry.reference,
    currency: entry.currency,
    createdAt,
    lines: entry.lines.map(line => ({
      accountId: line.accountId,
      debitMinor: line.creditMinor,
      creditMinor: line.debitMinor,
      memo: 'Reversal: ' + line.memo
    }))
  });
}

export function accountBalanceMinor(accountId, entries) {
  requiredText(accountId, 'Account ID');
  if (!Array.isArray(entries)) throw new Error('Journal entries are required.');
  const balance = entries.filter(entry => entry.status === 'posted').reduce((total, entry) => {
    return total + entry.lines.reduce((sum, line) => {
      return sum + (line.accountId === accountId ? line.debitMinor - line.creditMinor : 0);
    }, 0);
  }, 0);
  if (!Number.isSafeInteger(balance)) throw new Error('Calculated balance exceeds the safe integer range.');
  return balance;
}
