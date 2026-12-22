-- ==============================================================================
-- Query 04: Phân khúc Khách hàng theo mô hình RFM (Customer LTV & Segmentation)
-- R (Recency): Ngày kể từ đơn gần nhất
-- F (Frequency): Tổng số đơn hàng
-- M (Monetary): Tổng tiền đã chi tiêu
-- ==============================================================================

WITH customer_rfm_raw AS (
    SELECT 
        d.customer_id,
        c.customer_name,
        c.phone,
        MAX(d.created_at) AS last_order_date,
        DATEDIFF('day', CAST(MAX(d.created_at) AS DATE), CURRENT_DATE) AS recency_days,
        COUNT(DISTINCT d.document_id) AS frequency_orders,
        SUM(d.net_total) AS monetary_total_spent
    FROM fact_pos_documents d
    JOIN dim_customers c ON d.customer_id = c.customer_id
    WHERE d.kind = 'sales' AND d.status = 'completed'
    GROUP BY d.customer_id, c.customer_name, c.phone
),
rfm_scores AS (
    SELECT 
        *,
        NTILE(4) OVER (ORDER BY recency_days ASC) AS r_score,     -- Mới mua điểm cao hơn
        NTILE(4) OVER (ORDER BY frequency_orders ASC) AS f_score, -- Mua nhiều điểm cao hơn
        NTILE(4) OVER (ORDER BY monetary_total_spent ASC) AS m_score -- Chi nhiều điểm cao hơn
    FROM customer_rfm_raw
)
SELECT 
    customer_id,
    customer_name,
    phone,
    recency_days,
    frequency_orders,
    monetary_total_spent,
    (r_score * 100 + f_score * 10 + m_score) AS rfm_composite_score,
    CASE 
        WHEN r_score >= 3 AND f_score >= 3 AND m_score >= 3 THEN 'VIP / Khách hàng trung thành chủ lực'
        WHEN r_score >= 3 AND f_score >= 2 THEN 'Khách hàng tiềm năng phát triển'
        WHEN r_score <= 2 AND f_score >= 3 THEN 'Khách hàng có nguy cơ rời bỏ (Cần chăm sóc)'
        WHEN r_score <= 1 THEN 'Khách hàng đã ngừng giao dịch'
        ELSE 'Khách hàng phổ thông'
    END AS customer_segment
FROM rfm_scores
ORDER BY monetary_total_spent DESC;
