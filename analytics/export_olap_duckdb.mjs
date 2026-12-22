import '../src/server/loadEnv.js';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuntimeSnapshot } from '../src/server/store/runtimePersistence.js';
import { listFacilityCodes, getTenantDbPath } from '../src/server/store/tenantStoreManager.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(__dirname, 'data');
mkdirSync(outputDir, { recursive: true });

function escapeCsv(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

function writeCsv(filename, headers, rows) {
  const filePath = resolve(outputDir, filename);
  const content = [
    headers.join(','),
    ...rows.map(r => r.map(escapeCsv).join(','))
  ].join('\n');
  writeFileSync(filePath, content, 'utf-8');
  console.log(`✅ Xuất ${rows.length} dòng vào ${filename}`);
}

async function loadSnapshotForTenant(code) {
  const localPath = getTenantDbPath(code);
  if (existsSync(localPath)) {
    try {
      return loadRuntimeSnapshot(localPath, { readOnly: true });
    } catch (e) {
      console.warn(`[Analytics] Failed to read local SQLite snapshot for ${code}:`, e.message);
    }
  }
  return null;
}

async function runEtl() {
  console.log('================================================================');
  console.log('🔄 BẮT ĐẦU TRÍCH XUẤT VÀ CHUẨN HOÁ DỮ LIỆU OLAP (ETL PIPELINE)');
  console.log('================================================================\n');

  const allCustomers = [];
  const allProducts = [];
  const allDocuments = [];
  const allLineItems = [];
  const allDebtLedger = [];

  for (const code of listFacilityCodes()) {
    console.log(`>>> Trích xuất dữ liệu cơ sở: ${code}...`);
    const snap = await loadSnapshotForTenant(code);
    if (!snap) {
      console.warn(`⚠️ Bỏ qua ${code}: Không tìm thấy snapshot.`);
      continue;
    }

    // 1. Dim Customers
    (snap.customers || []).forEach(c => {
      allCustomers.push([
        c.id,
        code,
        c.code || '',
        c.name || 'Khách vãng lai',
        c.phone || '',
        c.address || '',
        Math.round(Number(c.debt) || 0),
        Math.round(Number(c.credit) || 0)
      ]);
    });

    // 2. Dim Products
    (snap.products || []).forEach(p => {
      allProducts.push([
        p.id,
        code,
        p.code || '',
        p.name || '',
        p.productType || 'goods',
        Math.round(Number(p.basePrice) || 0),
        Number(p.stockOnHand) || 0,
        Math.round(Number(p.averageCost) || 0)
      ]);
    });

    // 3. Fact Documents & Line Items
    (snap.documents || []).forEach(d => {
      allDocuments.push([
        d.id,
        code,
        d.code || '',
        d.kind || 'sales',
        d.status || 'completed',
        d.customerId || '',
        d.createdAt || new Date().toISOString(),
        Math.round(Number(d.grossTotal) || 0),
        Math.round(Number(d.discountTotal) || 0),
        Math.round(Number(d.netTotal) || 0),
        Math.round(Number(d.paidAmount) || 0),
        Math.round(Number(d.remainingAmount) || 0)
      ]);

      (d.items || []).forEach((item, idx) => {
        allLineItems.push([
          item.id || `${d.id}-line-${idx + 1}`,
          d.id,
          item.productId || '',
          item.unit || '',
          Number(item.quantity) || 0,
          Math.round(Number(item.price) || 0),
          Math.round(Number(item.total) || 0)
        ]);
      });
    });

    // 4. Fact Debt Ledger
    (snap.customerDebtEntries || []).forEach(e => {
      allDebtLedger.push([
        e.id,
        code,
        e.customerId || '',
        e.documentId || '',
        e.type || 'invoice',
        Math.round(Number(e.amount) || 0),
        Math.round(Number(e.balanceAfter) || 0),
        e.timestamp || e.createdAt || new Date().toISOString()
      ]);
    });
  }

  // Write CSV Fact & Dimension tables
  writeCsv('dim_customers.csv', 
    ['customer_id', 'store_code', 'customer_code', 'customer_name', 'phone', 'address', 'current_debt', 'current_credit'], 
    allCustomers
  );

  writeCsv('dim_products.csv', 
    ['product_id', 'store_code', 'product_code', 'product_name', 'product_type', 'base_price', 'stock_on_hand', 'average_cost'], 
    allProducts
  );

  writeCsv('fact_pos_documents.csv', 
    ['document_id', 'store_code', 'document_code', 'kind', 'status', 'customer_id', 'created_at', 'gross_total', 'discount_total', 'net_total', 'paid_amount', 'remaining_debt'], 
    allDocuments
  );

  writeCsv('fact_pos_line_items.csv', 
    ['line_id', 'document_id', 'product_id', 'unit', 'quantity', 'unit_price', 'line_total'], 
    allLineItems
  );

  writeCsv('fact_debt_ledger.csv', 
    ['entry_id', 'store_code', 'customer_id', 'document_id', 'entry_type', 'amount', 'balance_after', 'entry_date'], 
    allDebtLedger
  );

  // Generate DuckDB initialization script
  const duckDbInitSql = `-- ==============================================================================
-- DuckDB OLAP Initialization Script for EziSALE Analytics
-- Thực thi trên DuckDB CLI: duckdb ezisale_analytics.duckdb -f analytics/init_duckdb.sql
-- ==============================================================================

CREATE OR REPLACE TABLE dim_customers AS 
SELECT * FROM read_csv_auto('analytics/data/dim_customers.csv');

CREATE OR REPLACE TABLE dim_products AS 
SELECT * FROM read_csv_auto('analytics/data/dim_products.csv');

CREATE OR REPLACE TABLE fact_pos_documents AS 
SELECT * FROM read_csv_auto('analytics/data/fact_pos_documents.csv');

CREATE OR REPLACE TABLE fact_pos_line_items AS 
SELECT * FROM read_csv_auto('analytics/data/fact_pos_line_items.csv');

CREATE OR REPLACE TABLE fact_debt_ledger AS 
SELECT * FROM read_csv_auto('analytics/data/fact_debt_ledger.csv');

-- Kiểm tra số lượng bản ghi đã nạp vào DuckDB:
SELECT 'dim_customers' AS table_name, count(*) AS total_rows FROM dim_customers
UNION ALL
SELECT 'dim_products', count(*) FROM dim_products
UNION ALL
SELECT 'fact_pos_documents', count(*) FROM fact_pos_documents
UNION ALL
SELECT 'fact_pos_line_items', count(*) FROM fact_pos_line_items
UNION ALL
SELECT 'fact_debt_ledger', count(*) FROM fact_debt_ledger;
`;

  writeFileSync(resolve(__dirname, 'init_duckdb.sql'), duckDbInitSql, 'utf-8');
  console.log(`✅ Đã tạo kịch bản DuckDB: analytics/init_duckdb.sql`);
  console.log('\n🎉 ETL HOÀN TẤT! Dữ liệu đã sẵn sàng cho DuckDB / Parquet / BI Dashboards.');
}

runEtl().catch(err => {
  console.error('Lỗi ETL:', err);
  process.exit(1);
});
