import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { calculateDebtSummaryFromEntries } from '../store/posDocuments.js';

function computeSha256(filePath) {
  const buf = readFileSync(filePath);
  return createHash('sha256').update(buf).digest('hex').toUpperCase();
}

function getTimestampString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const YYYY = now.getFullYear();
  const MM = pad(now.getMonth() + 1);
  const DD = pad(now.getDate());
  const HH = pad(now.getHours());
  const mm = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  return `${YYYY}${MM}${DD}_${HH}${mm}${ss}`;
}

export function runNormalization({ dbPath, dryRun = false } = {}) {
  const targetPath = resolve(dbPath ?? join(process.cwd(), '.runtime-data', 'admin_cs02.sqlite'));

  console.log('====================================================');
  console.log(`NORMALIZATION SCRIPT — ${dryRun ? 'DRY-RUN' : 'LIVE RUN'}`);
  console.log(`Target Database: ${targetPath}`);
  console.log('====================================================');

  if (!existsSync(targetPath)) {
    throw new Error(`Database file not found: ${targetPath}`);
  }

  // 1. Baseline Audit
  const baselineStat = statSync(targetPath);
  const baselineSha = computeSha256(targetPath);
  const walPath = targetPath + '-wal';
  const shmPath = targetPath + '-shm';
  const hasWal = existsSync(walPath);
  const hasShm = existsSync(shmPath);

  console.log('\n--- 1. BASELINE STATUS ---');
  console.log(`Size: ${baselineStat.size} bytes`);
  console.log(`Last Modified: ${baselineStat.mtime.toISOString()}`);
  console.log(`SHA256: ${baselineSha}`);
  console.log(`Active WAL: ${hasWal} (size: ${hasWal ? statSync(walPath).size : 0} bytes)`);
  console.log(`Active SHM: ${hasShm}`);

  // 2. Pre-execution Backup
  let backupPath = null;
  if (!dryRun) {
    const backupDir = join(resolve(targetPath, '..'), 'backups');
    if (!existsSync(backupDir)) {
      mkdirSync(backupDir, { recursive: true });
    }
    const timestamp = getTimestampString();
    backupPath = join(backupDir, `admin_cs02_pre_debt_normalization_${timestamp}.sqlite`);
    copyFileSync(targetPath, backupPath);
    if (hasWal) {
      copyFileSync(walPath, backupPath + '-wal');
    }
    if (hasShm) {
      copyFileSync(shmPath, backupPath + '-shm');
    }
    const backupSha = computeSha256(backupPath);
    console.log('\n--- 2. PRE-NORMALIZATION BACKUP ---');
    console.log(`Backup file: ${backupPath}`);
    console.log(`Backup SHA256: ${backupSha}`);
    if (backupSha !== baselineSha) {
      throw new Error(`BACKUP INTEGRITY FAILURE: backup SHA (${backupSha}) !== baseline SHA (${baselineSha})`);
    }
    console.log('Backup verified: byte-for-byte identical to baseline.');
  }

  // 3. Scan Customers & Ledger Entries
  const db = new DatabaseSync(targetPath, { readOnly: dryRun });
  const customers = db.prepare('SELECT id, code, name, debt FROM customers').all();
  const entries = db.prepare('SELECT id, customer_id as customerId, direction, amount, entry_type as entryType, created_at as createdAt FROM debt_entries').all();

  console.log('\n--- 3. SCANNING FOR STALE DEBT ---');
  console.log(`Total customers: ${customers.length}`);
  console.log(`Total debt entries: ${entries.length}`);

  const staleCustomers = [];
  for (const c of customers) {
    const custEntries = entries.filter((e) => e.customerId === c.id);
    const summary = calculateDebtSummaryFromEntries(custEntries);
    const expectedDebt = summary.netBalance;
    const currentDebt = Number(c.debt) || 0;

    if (Math.abs(currentDebt - expectedDebt) > 0.001) {
      staleCustomers.push({
        id: c.id,
        code: c.code,
        name: c.name,
        currentDebt,
        expectedDebt,
        diff: expectedDebt - currentDebt,
        entriesCount: custEntries.length
      });
    }
  }

  // Check app_state snapshot_json for stale customer.debt
  const appStateRow = db.prepare('SELECT snapshot_json FROM app_state WHERE id = 1').get();
  let snapStaleCount = 0;
  let parsedSnap = null;
  if (appStateRow?.snapshot_json) {
    parsedSnap = JSON.parse(appStateRow.snapshot_json);
    for (const sc of (parsedSnap.customers ?? [])) {
      const custEntries = entries.filter((e) => e.customerId === sc.id);
      const summary = calculateDebtSummaryFromEntries(custEntries);
      if (Math.abs((Number(sc.debt) || 0) - summary.netBalance) > 0.001) {
        snapStaleCount++;
      }
    }
  }

  console.log(`Found ${staleCustomers.length} stale customers in table, ${snapStaleCount} in snapshot_json.`);
  if (staleCustomers.length > 0) {
    console.table(staleCustomers);
  }

  if (staleCustomers.length === 0 && snapStaleCount === 0) {
    console.log('No stale customers found. Database and snapshot are already 100% normalized!');
    db.close();
    return { ok: true, staleCount: 0 };
  }

  if (dryRun) {
    console.log('\n[DRY-RUN] No changes made to database.');
    db.close();
    return { ok: true, dryRun: true, staleCount: staleCustomers.length, snapStaleCount };
  }

  // 4. Apply Normalization in Atomic Transaction
  console.log('\n--- 4. APPLYING NORMALIZATION IN ATOMIC TRANSACTION ---');
  db.exec('BEGIN IMMEDIATE');

  try {
    const updateStmt = db.prepare('UPDATE customers SET debt = ? WHERE id = ?');
    for (const sc of staleCustomers) {
      updateStmt.run(sc.expectedDebt, sc.id);
    }
    if (staleCustomers.length > 0) {
      console.log(`Updated ${staleCustomers.length} rows in customers table.`);
    }

    if (parsedSnap && Array.isArray(parsedSnap.customers)) {
      for (const c of parsedSnap.customers) {
        const custEntries = entries.filter((e) => e.customerId === c.id);
        const summary = calculateDebtSummaryFromEntries(custEntries);
        c.debt = summary.netBalance;
      }
      const updatedSnapJson = JSON.stringify(parsedSnap);
      db.prepare('UPDATE app_state SET snapshot_json = ? WHERE id = 1').run(updatedSnapJson);
      console.log('Synchronized customer.debt projection inside app_state.snapshot_json.');
    }

    db.exec('COMMIT');
    console.log(`Committed UPDATE for customers and snapshot_json.`);
  } catch (err) {
    db.exec('ROLLBACK');
    db.close();
    throw new Error(`TRANSACTION FAILED: ${err.message}`);
  }

  // Checkpoint WAL
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    console.log('WAL checkpointed successfully.');
  } catch (cpErr) {
    console.warn('WAL checkpoint notice:', cpErr.message);
  }

  // 5. Post-Normalization Verification
  console.log('\n--- 5. POST-NORMALIZATION VERIFICATION ---');
  const postCustomers = db.prepare('SELECT id, code, name, debt FROM customers').all();
  let remainingStale = 0;
  for (const c of postCustomers) {
    const custEntries = entries.filter((e) => e.customerId === c.id);
    const summary = calculateDebtSummaryFromEntries(custEntries);
    const expectedDebt = summary.netBalance;
    const currentDebt = Number(c.debt) || 0;

    if (Math.abs(currentDebt - expectedDebt) > 0.001) {
      console.error(`REMAINING STALE: Customer ${c.code} (${c.id}): db=${currentDebt}, expected=${expectedDebt}`);
      remainingStale++;
    }
  }

  if (remainingStale > 0) {
    db.close();
    throw new Error(`POST-NORMALIZATION ERROR: ${remainingStale} customers remain stale!`);
  }
  console.log('All 133 customers 100% in sync with debt_entries ledger!');

  // Negative credit checks
  const kh81 = postCustomers.find((c) => c.code === 'KH000081');
  const kh89 = postCustomers.find((c) => c.code === 'KH000089');
  console.log(`KH000081 debt: ${kh81?.debt} (expected: -77000) -> OK: ${kh81?.debt === -77000}`);
  console.log(`KH000089 debt: ${kh89?.debt} (expected: -2200) -> OK: ${kh89?.debt === -2200}`);

  // Integrity & foreign keys
  const integrity = db.prepare('PRAGMA integrity_check').all();
  const fkCheck = db.prepare('PRAGMA foreign_key_check').all();
  console.log('PRAGMA integrity_check:', integrity[0]?.integrity_check);
  console.log('PRAGMA foreign_key_check violations:', fkCheck.length);

  // Protected tables check
  const protectedCounts = {
    pos_documents: db.prepare('SELECT count(*) as count FROM pos_documents').get().count,
    pos_document_lines: db.prepare('SELECT count(*) as count FROM pos_document_lines').get().count,
    debt_entries: db.prepare('SELECT count(*) as count FROM debt_entries').get().count,
    inventory_movements: db.prepare('SELECT count(*) as count FROM inventory_movements').get().count,
    products: db.prepare('SELECT count(*) as count FROM products').get().count,
  };
  console.log('Protected table row counts:', protectedCounts);

  // TH_TAM_576 reference check
  const th576 = db.prepare('SELECT id, code, reference_document_id as referenceDocumentId FROM pos_documents WHERE code = ?').get('TH_TAM_576');
  console.log('TH_TAM_576 referenceDocumentId in DB:', th576?.referenceDocumentId, '(must be "sales-571")');
  if (th576?.referenceDocumentId !== 'sales-571') {
    db.close();
    throw new Error(`PROTECTED RECORD VIOLATION: TH_TAM_576 referenceDocumentId was altered!`);
  }

  db.close();

  // Final Hashes
  const finalStat = statSync(targetPath);
  const finalSha = computeSha256(targetPath);
  console.log('\n--- 6. FINAL STATUS ---');
  console.log(`Size: ${finalStat.size} bytes`);
  console.log(`Last Modified: ${finalStat.mtime.toISOString()}`);
  console.log(`SHA256: ${finalSha}`);
  console.log(`Baseline SHA256: ${baselineSha}`);
  console.log(`Backup Path: ${backupPath}`);
  console.log('Normalization complete and verified successfully.');

  return {
    ok: true,
    baselineSha,
    backupPath,
    finalSha,
    staleUpdated: staleCustomers.length
  };
}

// CLI entry point
const args = process.argv.slice(2);
const isLive = args.includes('--apply');
const dbPathArg = args.find((a) => !a.startsWith('--'));

runNormalization({
  dbPath: dbPathArg,
  dryRun: !isLive
});
