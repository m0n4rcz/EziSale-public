-- ==============================================================================
-- Query 02: Báo cáo Phân loại Tuổi nợ Khách hàng (Customer Debt Aging Buckets)
-- Chuẩn tài chính: 0-30 ngày (Trong hạn), 31-60 ngày (Quá hạn ngắn), 
--                 61-90 ngày (Cần theo dõi), >90 ngày (Nợ xấu / Rủi ro cao)
-- ==============================================================================

WITH latest_unpaid_invoices AS (
    SELECT 
        d.customer_id,
        c.customer_name,
        c.phone,
        d.document_id,
        d.document_code,
        d.created_at,
        d.net_total,
        d.remaining_debt,
        -- Tính số ngày nợ từ ngày lập hoá đơn đến hiện tại
        DATEDIFF('day', CAST(d.created_at AS DATE), CURRENT_DATE) AS days_outstanding
    FROM fact_pos_documents d
    JOIN dim_customers c ON d.customer_id = c.customer_id
    WHERE d.remaining_debt > 0 AND d.status = 'completed'
),
debt_buckets AS (
    SELECT 
        customer_id,
        customer_name,
        phone,
        document_code,
        created_at,
        days_outstanding,
        remaining_debt,
        CASE 
            WHEN days_outstanding <= 30 THEN '1. 0 - 30 ngày (Trong hạn)'
            WHEN days_outstanding <= 60 THEN '2. 31 - 60 ngày (Quá hạn nhẹ)'
            WHEN days_outstanding <= 90 THEN '3. 61 - 90 ngày (Cần theo dõi)'
            ELSE '4. > 90 ngày (Nợ xấu / Rủi ro)'
        END AS aging_bucket
    FROM latest_unpaid_invoices
)
-- Tổng hợp danh mục theo từng khách hàng và phân bổ vào các nhóm tuổi nợ
SELECT 
    customer_id,
    customer_name,
    phone,
    COUNT(document_code) AS total_unpaid_invoices,
    SUM(remaining_debt) AS total_outstanding_debt,
    SUM(CASE WHEN days_outstanding <= 30 THEN remaining_debt ELSE 0 END) AS debt_0_to_30_days,
    SUM(CASE WHEN days_outstanding BETWEEN 31 AND 60 THEN remaining_debt ELSE 0 END) AS debt_31_to_60_days,
    SUM(CASE WHEN days_outstanding BETWEEN 61 AND 90 THEN remaining_debt ELSE 0 END) AS debt_61_to_90_days,
    SUM(CASE WHEN days_outstanding > 90 THEN remaining_debt ELSE 0 END) AS debt_over_90_days,
    MAX(days_outstanding) AS oldest_invoice_age_days
FROM debt_buckets
GROUP BY customer_id, customer_name, phone
ORDER BY total_outstanding_debt DESC;
