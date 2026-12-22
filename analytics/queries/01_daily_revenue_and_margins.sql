-- ==============================================================================
-- Query 01: Báo cáo Doanh thu & Tăng trưởng theo ngày (Daily Revenue & Margins)
-- Mục tiêu: Phân tích doanh số bán hàng, chiết khấu và dòng tiền thực thu theo ngày
-- ==============================================================================

WITH daily_sales AS (
    SELECT 
        CAST(created_at AS DATE) AS sale_date,
        COUNT(DISTINCT document_id) AS total_invoices,
        COUNT(DISTINCT customer_id) AS active_customers,
        SUM(gross_total) AS total_gross_sales,
        SUM(discount_total) AS total_discounts,
        SUM(net_total) AS total_net_revenue,
        SUM(paid_amount) AS cash_collected_at_sale,
        SUM(remaining_debt) AS credit_sales_debt_incurred
    FROM fact_pos_documents
    WHERE kind = 'sales' AND status = 'completed'
    GROUP BY CAST(created_at AS DATE)
)
SELECT 
    sale_date,
    total_invoices,
    active_customers,
    ROUND(total_net_revenue / NULLIF(total_invoices, 0), 0) AS average_order_value,
    total_gross_sales,
    total_discounts,
    ROUND(total_discounts * 100.0 / NULLIF(total_gross_sales, 0), 2) AS discount_rate_percent,
    total_net_revenue,
    cash_collected_at_sale,
    credit_sales_debt_incurred,
    -- Tính tăng trưởng doanh thu so với ngày hôm trước (Window Function)
    LAG(total_net_revenue, 1) OVER (ORDER BY sale_date) AS prev_day_revenue,
    ROUND((total_net_revenue - LAG(total_net_revenue, 1) OVER (ORDER BY sale_date)) * 100.0 / 
          NULLIF(LAG(total_net_revenue, 1) OVER (ORDER BY sale_date), 0), 2) AS day_on_day_growth_percent
FROM daily_sales
ORDER BY sale_date DESC;
