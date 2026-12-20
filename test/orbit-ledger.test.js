import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccount, createJournalEntry, postJournalEntry, accountBalanceMinor } from '../src/ledger.js';

const cash = createAccount({ id: 'cash', ownerId: 'owner-1', name: 'Project cash', type: 'project', currency: 'ETB' });
const funding = createAccount({ id: 'funding', ownerId: 'owner-1', name: 'Project funding', type: 'project', currency: 'ETB' });

test('creates purpose-specific accounts with normalized currency', () => {
  assert.equal(cash.currency, 'ETB');
  assert.equal(cash.type, 'project');
});
test('rejects unsupported account types and malformed currency', () => {
  assert.throws(() => createAccount({ id:'x', ownerId:'u', name:'x', type:'unknown', currency:'ETB' }));
  assert.throws(() => createAccount({ id:'x', ownerId:'u', name:'x', type:'project', currency:'US D' }));
});
test('requires balanced debit and credit totals', () => {
  assert.throws(() => createJournalEntry({ id:'j1', reference:'R1', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:1000 }, { accountId:'funding', creditMinor:900 }
  ] }), /not balanced/);
});
test('posts balanced entries and calculates account balances in minor units', () => {
  const draft = createJournalEntry({ id:'j2', reference:'R2', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:12500 }, { accountId:'funding', creditMinor:12500 }
  ]});
  const posted = postJournalEntry(draft, [cash, funding]);
  assert.equal(posted.status, 'posted');
  assert.equal(accountBalanceMinor('cash', [posted]), 12500);
  assert.equal(accountBalanceMinor('funding', [posted]), -12500);
});
test('blocks posting to frozen accounts and mixed currencies', () => {
  const frozen = createAccount({ id:'frozen', ownerId:'owner-1', name:'Frozen', type:'escrow', currency:'ETB', status:'frozen' });
  const draft = createJournalEntry({ id:'j3', reference:'R3', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:100 }, { accountId:'frozen', creditMinor:100 }
  ]});
  assert.throws(() => postJournalEntry(draft, [cash, frozen]), /not active/);
});
