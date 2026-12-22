# EziSale OLAP Analytics Pipeline (DuckDB)

This module extracts transactional POS data from local multi-tenant SQLite databases (`.runtime-data/tenants/*.sqlite`) into a normalized Star Schema (CSV) ready for DuckDB OLAP analysis.

## Pipeline Workflow

1. **Seed local demo data** (if you haven't already):
   ```bash
   npm run seed
   ```

2. **Export Star Schema CSVs & DuckDB init script**:
   ```bash
   npm run analytics:export
   ```
   Generates CSV files under `analytics/data/` (`dim_customers.csv`, `dim_products.csv`, `fact_pos_documents.csv`, `fact_pos_line_items.csv`, `fact_debt_ledger.csv`) and `analytics/init_duckdb.sql`.

3. **Load into DuckDB & run analytical queries**:
   ```bash
   duckdb analytics/data/ezisale_analytics.duckdb -f analytics/init_duckdb.sql
   duckdb analytics/data/ezisale_analytics.duckdb < analytics/queries/01_daily_revenue_and_margins.sql
   ```

## Included Analytical Queries

- `01_daily_revenue_and_margins.sql` — Daily revenue, COGS, and gross margin analysis.
- `02_customer_debt_aging.sql` — Accounts receivable aging buckets.
- `03_pareto_top_products.sql` — ABC / 80-20 Pareto SKU revenue contribution.
- `04_customer_lifetime_value_rfm.sql` — RFM (Recency, Frequency, Monetary) customer segmentation.
