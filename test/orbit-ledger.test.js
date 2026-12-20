import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAccount, createJournalEntry, postJournalEntry,
  accountBalanceMinor, reverseJournalEntry
} from '../src/ledger.js';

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
test('requires an owner and at least two balanced ledger lines', () => {
  assert.throws(() => createJournalEntry({ id:'j0', reference:'R0', currency:'ETB', lines:[] }), /Owner ID/);
  assert.throws(() => createJournalEntry({ id:'j1', ownerId:'owner-1', reference:'R1', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:1000 }, { accountId:'funding', creditMinor:900 }
  ] }), /not balanced/);
});
test('rejects zero, negative, unsafe and dual-sided line amounts', () => {
  const base = { id:'j2', ownerId:'owner-1', reference:'R2', currency:'ETB' };
  assert.throws(() => createJournalEntry({ ...base, lines:[
    { accountId:'cash' }, { accountId:'funding', creditMinor:0 }
  ] }));
  assert.throws(() => createJournalEntry({ ...base, lines:[
    { accountId:'cash', debitMinor:-1 }, { accountId:'funding', creditMinor:1 }
  ] }));
  assert.throws(() => createJournalEntry({ ...base, lines:[
    { accountId:'cash', debitMinor:Number.MAX_SAFE_INTEGER + 1 }, { accountId:'funding', creditMinor:1 }
  ] }));
  assert.throws(() => createJournalEntry({ ...base, lines:[
    { accountId:'cash', debitMinor:10, creditMinor:10 }, { accountId:'funding', creditMinor:10 }
  ] }));
});
test('posts balanced entries and calculates account balances in minor units', () => {
  const draft = createJournalEntry({ id:'j3', ownerId:'owner-1', reference:'R3', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:12500 }, { accountId:'funding', creditMinor:12500 }
  ]});
  const posted = postJournalEntry(draft, [cash, funding]);
  assert.equal(posted.status, 'posted');
  assert.equal(accountBalanceMinor('cash', [posted]), 12500);
  assert.equal(accountBalanceMinor('funding', [posted]), -12500);
});
test('blocks accounts owned by another user, frozen accounts and mixed currencies', () => {
  const foreign = createAccount({ id:'foreign', ownerId:'owner-2', name:'Foreign', type:'escrow', currency:'ETB' });
  const frozen = createAccount({ id:'frozen', ownerId:'owner-1', name:'Frozen', type:'escrow', currency:'ETB', status:'frozen' });
  const usd = createAccount({ id:'usd', ownerId:'owner-1', name:'USD', type:'escrow', currency:'USD' });
  const make = (id, currency, accountId) => createJournalEntry({ id, ownerId:'owner-1', reference:id, currency, lines:[
    { accountId:'cash', debitMinor:100 }, { accountId, creditMinor:100 }
  ]});
  assert.throws(() => postJournalEntry(make('j4','ETB','foreign'), [cash,foreign]), /belong to the journal owner/);
  assert.throws(() => postJournalEntry(make('j5','ETB','frozen'), [cash,frozen]), /not active/);
  assert.throws(() => postJournalEntry(make('j6','ETB','usd'), [cash,usd]), /entry currency/);
});
test('does not allow posting a posted entry twice', () => {
  const draft = createJournalEntry({ id:'j7', ownerId:'owner-1', reference:'R7', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:100 }, { accountId:'funding', creditMinor:100 }
  ]});
  const posted = postJournalEntry(draft, [cash,funding]);
  assert.throws(() => postJournalEntry(posted, [cash,funding]), /Only draft/);
});
test('reverses a posted entry with a balanced compensating entry', () => {
  const draft = createJournalEntry({ id:'j8', ownerId:'owner-1', reference:'R8', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:5000, memo:'Incoming funds' },
    { accountId:'funding', creditMinor:5000, memo:'Funding source' }
  ]});
  const posted = postJournalEntry(draft, [cash,funding]);
  const reversal = reverseJournalEntry(posted, { id:'j9', reference:'R9' });
  const reversed = postJournalEntry(reversal, [cash,funding]);
  assert.equal(accountBalanceMinor('cash', [posted,reversed]), 0);
  assert.equal(accountBalanceMinor('funding', [posted,reversed]), 0);
  assert.equal(posted.status, 'posted');
});
test('rejects reversal of an unposted entry', () => {
  const draft = createJournalEntry({ id:'j10', ownerId:'owner-1', reference:'R10', currency:'ETB', lines:[
    { accountId:'cash', debitMinor:1 }, { accountId:'funding', creditMinor:1 }
  ]});
  assert.throws(() => reverseJournalEntry(draft, { id:'j11', reference:'R11' }), /Only posted/);
});
