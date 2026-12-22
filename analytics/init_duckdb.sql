-- ==============================================================================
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
