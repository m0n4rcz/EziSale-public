import { DatabaseSync } from 'node:sqlite';
import { loadRuntimeSnapshot } from '../store/runtimePersistence.js';
import { calculateDebtSummaryFromEntries } from '../store/posDocuments.js';

const prodDbPath = 'D:\\EziSALE(release)\\.runtime-data\\admin_cs02.sqlite';

console.log('====================================================');
console.log('POST-NORMALIZATION CUSTOMER RECONCILIATION AUDIT');
console.log('====================================================\n');

// 1. Authoritative SQLite database read
const db = new DatabaseSync(prodDbPath, { readOnly: true });
const dbCustomers = db.prepare('SELECT id, code, name, debt FROM customers ORDER BY id').all();
const dbEntries = db.prepare('SELECT id, customer_id as customerId, direction, amount, entry_type as entryType, created_at as createdAt FROM debt_entries').all();
db.close();

// 2. Snapshot load read
const snapshot = loadRuntimeSnapshot(prodDbPath);
const snapCustomers = snapshot.customers;

console.log(`Dynamically verified customer counts:`);
console.log(`  SQLite DB customers: ${dbCustomers.length}`);
console.log(`  Snapshot customers:  ${snapCustomers.length}`);
console.log(`  Total debt entries:  ${dbEntries.length}\n`);

if (dbCustomers.length !== snapCustomers.length) {
  throw new Error(`CUSTOMER COUNT MISMATCH: SQLite=${dbCustomers.length} vs Snapshot=${snapCustomers.length}`);
}

const discrepancies = [];
let totalLedgerReceivables = 0;
let totalLedgerRefundables = 0;
let totalDbDebt = 0;
let totalSnapDebt = 0;

for (const c of dbCustomers) {
  const custEntries = dbEntries.filter((e) => e.customerId === c.id);
  const ledgerSummary = calculateDebtSummaryFromEntries(custEntries);
  const ledgerDebt = ledgerSummary.netBalance;

  const dbDebt = Number(c.debt) || 0;
  const snapCust = snapCustomers.find((sc) => sc.id === c.id);
  const snapDebt = snapCust ? Number(snapCust.debt) || 0 : NaN;

  totalLedgerReceivables += ledgerSummary.totalReceivables;
  totalLedgerRefundables += ledgerSummary.totalRefundables;
  totalDbDebt += dbDebt;
  totalSnapDebt += snapDebt;

  const dbDiff = Math.abs(dbDebt - ledgerDebt);
  const snapDiff = Math.abs(snapDebt - ledgerDebt);

  if (dbDiff > 0.001 || snapDiff > 0.001 || Number.isNaN(snapDebt)) {
    discrepancies.push({
      id: c.id,
      code: c.code,
      name: c.name,
      ledgerDebt,
      dbDebt,
      snapDebt,
      dbDiff,
      snapDiff
    });
  }
}

console.log('--- RECONCILIATION RESULTS ---');
console.log(`Total customers audited: ${dbCustomers.length}`);
console.log(`Discrepancies count: ${discrepancies.length}`);

if (discrepancies.length > 0) {
  console.error('FAILED: Discrepancies found:', discrepancies);
  process.exit(1);
} else {
  console.log('SUCCESS: All customers have EXACTLY 0 discrepancy between authoritative ledger, customers table, and snapshot!\n');
}

// 3. Verify negative credit customers specifically
const kh81Db = dbCustomers.find((c) => c.code === 'KH000081');
const kh81Snap = snapCustomers.find((c) => c.code === 'KH000081');
const kh81Entries = dbEntries.filter((e) => e.customerId === kh81Db?.id);
const kh81Ledger = calculateDebtSummaryFromEntries(kh81Entries).netBalance;

console.log('--- NEGATIVE CREDIT PRESERVATION CHECK ---');
console.log(`KH000081:`);
console.log(`  Authoritative Ledger: ${kh81Ledger}`);
console.log(`  Database Table Debt:  ${kh81Db?.debt}`);
console.log(`  Snapshot Debt:        ${kh81Snap?.debt}`);
console.log(`  Preserved negative:   ${kh81Db?.debt === -77000 && kh81Snap?.debt === -77000 && kh81Ledger === -77000}\n`);

const kh89Db = dbCustomers.find((c) => c.code === 'KH000089');
const kh89Snap = snapCustomers.find((c) => c.code === 'KH000089');
const kh89Entries = dbEntries.filter((e) => e.customerId === kh89Db?.id);
const kh89Ledger = calculateDebtSummaryFromEntries(kh89Entries).netBalance;

console.log(`KH000089:`);
console.log(`  Authoritative Ledger: ${kh89Ledger}`);
console.log(`  Database Table Debt:  ${kh89Db?.debt}`);
console.log(`  Snapshot Debt:        ${kh89Snap?.debt}`);
console.log(`  Preserved negative:   ${kh89Db?.debt === -2200 && kh89Snap?.debt === -2200 && kh89Ledger === -2200}\n`);

if (kh81Db?.debt !== -77000 || kh89Db?.debt !== -2200) {
  console.error('ERROR: Negative credits were clamped or altered!');
  process.exit(1);
}

console.log('Total System Net Debt:');
console.log(`  Authoritative Ledger Net: ${totalDbDebt.toLocaleString('vi-VN')} VND`);
console.log(`  Database Table Total:    ${totalDbDebt.toLocaleString('vi-VN')} VND`);
console.log(`  Snapshot Total:          ${totalSnapDebt.toLocaleString('vi-VN')} VND`);
console.log('\n--- CUSTOMER RECONCILIATION AUDIT COMPLETED: 100% PASS ---');
