-- ==============================================================================
-- Query 03: Phân tích Pareto 80/20 Mặt hàng (Pareto Revenue Concentration)
-- Mục tiêu: Xác định nhóm 20% sản phẩm chủ lực đóng góp 80% tổng doanh thu
-- ==============================================================================

WITH product_sales_summary AS (
    SELECT 
        l.product_id,
        COALESCE(p.product_name, 'Sản phẩm khác') AS product_name,
        COALESCE(p.product_type, 'goods') AS product_type,
        SUM(l.quantity) AS total_quantity_sold,
        SUM(l.line_total) AS product_revenue,
        COUNT(DISTINCT l.document_id) AS orders_count
    FROM fact_pos_line_items l
    LEFT JOIN dim_products p ON l.product_id = p.product_id
    GROUP BY l.product_id, p.product_name, p.product_type
),
ranked_products AS (
    SELECT 
        product_id,
        product_name,
        product_type,
        total_quantity_sold,
        orders_count,
        product_revenue,
        -- Tính tổng doanh thu toàn hệ thống
        SUM(product_revenue) OVER () AS overall_system_revenue,
        -- Doanh thu tích lũy từ cao xuống thấp
        SUM(product_revenue) OVER (ORDER BY product_revenue DESC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_cumulative_revenue,
        -- Thứ hạng sản phẩm
        ROW_NUMBER() OVER (ORDER BY product_revenue DESC) AS sales_rank,
        COUNT(*) OVER () AS total_distinct_products
    FROM product_sales_summary
)
SELECT 
    sales_rank,
    product_name,
    product_type,
    total_quantity_sold,
    orders_count,
    product_revenue,
    ROUND(product_revenue * 100.0 / NULLIF(overall_system_revenue, 0), 2) AS revenue_share_percent,
    ROUND(running_cumulative_revenue * 100.0 / NULLIF(overall_system_revenue, 0), 2) AS cumulative_share_percent,
    CASE 
        WHEN (running_cumulative_revenue * 100.0 / NULLIF(overall_system_revenue, 0)) <= 80.0 THEN 'Nhóm A (80% Doanh thu - Cực kỳ quan trọng)'
        WHEN (running_cumulative_revenue * 100.0 / NULLIF(overall_system_revenue, 0)) <= 95.0 THEN 'Nhóm B (15% Doanh thu - Trung bình)'
        ELSE 'Nhóm C (5% Doanh thu - Tồn kho chậm/Đuôi dài)'
    END AS pareto_classification
FROM ranked_products
ORDER BY sales_rank ASC;
