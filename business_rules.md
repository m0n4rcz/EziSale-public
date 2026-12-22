# POS Retail System – Business Rules & Use Cases

## 1. Business Rules

### 1.1 Product & Inventory

1. Each product must have a unique SKU or product code.
2. A product can be one of the following types:
   - Physical product
   - Service
   - Combo / bundle
   - Processed / BOM product
3. Physical products must be tracked in inventory.
4. Services are not tracked in inventory.
5. Combo products do not have independent stock; selling a combo deducts stock from its component products.
6. BOM / processed products deduct stock from their raw materials or components.
7. A product may have multiple units of measure.
8. Each unit of measure must have a conversion ratio to the base unit.
9. Each product can have multiple selling prices through price books.
10. Each product has a cost price used to calculate profit.
11. Cost price should be updated using the weighted average method after stock purchases.
12. A product can define minimum and maximum stock thresholds.
13. If current stock is below the minimum threshold, the system should mark the product as low stock.
14. Suggested purchase quantity equals maximum stock threshold minus current stock.
15. The system may allow or block selling when stock is insufficient, depending on store configuration.
16. Inventory changes must always create a stock movement history record.
17. Inventory can only be changed by valid business actions such as sale, return, purchase, stocktake, adjustment, or combo deduction.

---

### 1.2 Sales & Invoices

1. A sale creates an invoice.
2. An invoice must contain at least one item.
3. Each invoice item must store product, quantity, unit price, discount, cost price, and final line total.
4. When an invoice is completed, inventory must be deducted immediately for stock-tracked products.
5. If the invoice includes a combo, stock must be deducted from the combo components.
6. If the invoice includes a service, inventory must not change.
7. An invoice can be linked to a customer, but customer information is optional for walk-in sales.
8. The system must support selling by barcode, SKU, or product name search.
9. The system must support multiple payment methods:
   - Cash
   - Bank transfer
   - Card
   - Other configured methods
10. If customer payment equals invoice total, the invoice is fully paid.
11. If customer payment is greater than invoice total, the difference is treated as change returned to the customer.
12. If customer payment is less than invoice total, the difference becomes customer debt.
13. A finalized invoice should not be directly edited.
14. Corrections to finalized invoices should be handled through returns, cancellations, or adjustment transactions.
15. Cancelling an invoice must restore inventory and reverse related payments or debts.
16. Only users with permission can cancel invoices.
17. Only users with permission can change product prices or discounts during sale.

---

### 1.3 Customers & Debt

1. A customer can be created during the sales process.
2. A customer must have at least a name or phone number.
3. Customer phone number should be unique when used as the main identifier.
4. Each customer has purchase history.
5. Each customer has debt history.
6. Customer debt increases when an invoice is not fully paid.
7. Customer debt decreases when the customer makes a payment or when a return is offset against debt.
8. The system must keep a transaction history for all debt changes.
9. Customer total purchase value should be calculated from completed invoices.
10. Customer debt must not be changed manually without creating a corresponding transaction record.

---

### 1.4 Returns & Exchanges

1. A customer can return products from an existing invoice or through a quick return.
2. Returned physical products increase inventory.
3. Returned services do not affect inventory.
4. Returned combo products restore inventory to their components.
5. A return reduces revenue.
6. A return can create a refund to the customer.
7. A return can also be used to offset customer debt.
8. An exchange is treated as a return plus a new sale.
9. If the returned value is greater than the new sale value, the difference is refunded or deducted from customer debt.
10. If the new sale value is greater than the returned value, the customer must pay the difference or create new debt.
11. Each return must reference the original invoice when possible.
12. Only users with permission can process returns.

---

### 1.5 Orders / Pre-orders

1. An order represents a customer request before final sale fulfillment.
2. Creating an order does not deduct inventory.
3. An order may include a customer deposit.
4. A customer deposit creates a payment record.
5. The remaining amount is calculated as order total minus deposit.
6. An order has a status:
   - Draft
   - Pending / confirmed
   - Completed
   - Cancelled
7. When an order is fulfilled, it is converted into an invoice.
8. Inventory is deducted only when the order becomes an invoice.
9. If the customer paid a deposit, that deposit must be applied to the final invoice.
10. If an order is cancelled, deposit handling must be recorded as either refunded or retained.

---

### 1.6 Purchasing & Suppliers

1. A purchase transaction increases inventory.
2. A purchase must be linked to a supplier when supplier management is enabled.
3. A purchase item must store product, quantity, purchase price, and line total.
4. When a purchase is completed, product stock must increase.
5. Product cost price should be recalculated after purchase using weighted average cost.
6. If the store pays the supplier in full, supplier debt does not increase.
7. If the store pays less than the purchase total, the unpaid amount becomes supplier debt.
8. Supplier debt decreases when the store makes a payment to the supplier.
9. Supplier purchase history must be recorded.
10. Purchase transactions should not be deleted after completion; they should be cancelled or adjusted with permission.

---

### 1.7 Stocktake & Inventory Adjustment

1. Stocktake is used to compare system stock with physical stock.
2. During stocktake, the user enters the actual counted quantity.
3. The system calculates the difference between actual stock and system stock.
4. Completing a stocktake adjusts system stock to match actual stock.
5. Positive differences increase stock.
6. Negative differences decrease stock.
7. Every stocktake must create stock adjustment records.
8. Stocktake history must be preserved for audit.
9. Only users with warehouse or admin permission can complete stocktakes.

---

### 1.8 Cashbook / Income & Expense

1. Every cash movement must be recorded as either income or expense.
2. Sales payments create income records.
3. Customer debt payments create income records.
4. Supplier payments create expense records.
5. Operating costs create expense records.
6. Common expense categories include:
   - Rent
   - Salary
   - Utilities
   - Internet
   - Tax
   - Shipping
   - Office supplies
   - Other expenses
7. Each cashbook transaction must include amount, type, payment method, date, and note.
8. Cashbook balance equals total income minus total expense.
9. Cashbook records should not be deleted without admin permission.

---

### 1.9 Reports

1. Revenue is calculated from completed invoices.
2. Net revenue equals gross sales minus discounts minus returns.
3. Cost of goods sold is calculated from the cost price stored on invoice items.
4. Gross profit equals net revenue minus cost of goods sold.
5. Net profit equals gross profit minus expenses.
6. Inventory value is calculated from current stock multiplied by cost price.
7. Expected sales value is calculated from current stock multiplied by selling price.
8. Product sales reports must show quantity sold, revenue, returns, and profit.
9. Debt reports must show current customer debt and supplier debt.
10. Financial reports must include revenue, cost, gross profit, expenses, and final profit or loss.
11. Only authorized users can view cost, profit, and financial reports.

---

### 1.10 Users & Permissions

1. Every user must log in with their own account.
2. Users must be assigned roles.
3. Default roles:
   - Admin
   - Cashier
   - Warehouse manager
4. Admin has full access.
5. Cashier can sell products, create invoices, create customers, and print invoices.
6. Cashier cannot view cost price, supplier purchase price, profit reports, or financial reports.
7. Cashier cannot delete or cancel invoices unless granted permission.
8. Warehouse manager can manage products, inventory, purchases, stocktakes, and suppliers.
9. Warehouse manager may be restricted from viewing financial profit reports.
10. Permission changes must be controlled by admin.

---

## 2. Use Cases

### UC01 – Create Product

**Actor:** Admin or Warehouse Manager

**Goal:** Add a new product to the system.

**Main Flow:**
1. User opens product management.
2. User enters product information.
3. User selects product type.
4. User sets selling price, cost price, unit, and stock thresholds.
5. User saves the product.
6. System validates required fields.
7. System creates product record.

**Business Outcome:**
- Product becomes available for sale or inventory management.

---

### UC02 – Create Product with Multiple Units

**Actor:** Admin or Warehouse Manager

**Goal:** Manage products sold in different units.

**Main Flow:**
1. User creates product with a base unit.
2. User adds additional units.
3. User defines conversion ratio for each unit.
4. User defines selling price per unit.
5. System saves unit configuration.

**Business Outcome:**
- Product can be sold and stocked using converted units.

---

### UC03 – Sell Product

**Actor:** Cashier

**Goal:** Complete a customer sale.

**Main Flow:**
1. Cashier opens POS screen.
2. Cashier searches or scans product.
3. System adds product to cart.
4. Cashier adjusts quantity if needed.
5. Cashier selects customer if needed.
6. Cashier selects payment method.
7. Cashier enters amount paid.
8. Cashier completes payment.
9. System creates invoice.
10. System deducts inventory.
11. System records payment.
12. System prints or displays invoice.

**Business Outcome:**
- Sale is completed, revenue is recorded, stock is updated.

---

### UC04 – Sell with Customer Debt

**Actor:** Cashier

**Goal:** Allow customer to pay partially or later.

**Main Flow:**
1. Cashier creates sale.
2. Cashier links invoice to customer.
3. Customer pays less than invoice total.
4. System calculates unpaid amount.
5. System completes invoice.
6. System records unpaid amount as customer debt.

**Business Outcome:**
- Invoice is completed and customer debt is tracked.

---

### UC05 – Customer Pays Debt

**Actor:** Cashier or Admin

**Goal:** Record payment against customer debt.

**Main Flow:**
1. User opens customer profile.
2. User views current debt.
3. User enters payment amount.
4. User selects payment method.
5. System creates payment record.
6. System reduces customer debt.

**Business Outcome:**
- Customer debt is reduced and cashbook income is recorded.

---

### UC06 – Return Product

**Actor:** Cashier or Admin

**Goal:** Process returned goods from customer.

**Main Flow:**
1. User opens return screen.
2. User selects original invoice or chooses quick return.
3. User selects returned products and quantities.
4. System calculates return value.
5. User chooses refund or debt offset.
6. System completes return.
7. System increases inventory.
8. System records return transaction.

**Business Outcome:**
- Goods are returned, stock is restored, revenue is adjusted.

---

### UC07 – Exchange Product

**Actor:** Cashier

**Goal:** Replace returned product with another product.

**Main Flow:**
1. User creates a return for the old product.
2. User adds new product to sale.
3. System calculates price difference.
4. Customer pays extra or receives refund/debt offset.
5. System completes exchange.
6. System updates inventory for both products.

**Business Outcome:**
- Exchange is completed with correct stock and payment adjustment.

---

### UC08 – Create Customer Order

**Actor:** Cashier

**Goal:** Record a customer pre-order.

**Main Flow:**
1. Cashier creates new order.
2. Cashier selects customer.
3. Cashier adds products and quantities.
4. Cashier enters expected delivery date.
5. Cashier records deposit if any.
6. System saves order.

**Business Outcome:**
- Customer order is recorded without deducting inventory.

---

### UC09 – Fulfill Customer Order

**Actor:** Cashier or Admin

**Goal:** Convert order into invoice.

**Main Flow:**
1. User opens pending order.
2. User confirms available stock.
3. User converts order to invoice.
4. System applies deposit to invoice.
5. Customer pays remaining amount or creates debt.
6. System deducts inventory.
7. System marks order as completed.

**Business Outcome:**
- Order becomes a completed sale.

---

### UC10 – Purchase Stock from Supplier

**Actor:** Admin or Warehouse Manager

**Goal:** Add purchased goods into inventory.

**Main Flow:**
1. User creates purchase transaction.
2. User selects supplier.
3. User adds products and quantities.
4. User enters purchase price.
5. User enters amount paid to supplier.
6. System completes purchase.
7. System increases inventory.
8. System recalculates cost price.
9. System records supplier debt if unpaid amount exists.

**Business Outcome:**
- Inventory increases and supplier debt is updated.

---

### UC11 – Pay Supplier Debt

**Actor:** Admin

**Goal:** Record payment to supplier.

**Main Flow:**
1. User opens supplier profile.
2. User views current supplier debt.
3. User enters payment amount.
4. User selects payment method.
5. System records payment.
6. System reduces supplier debt.
7. System records cashbook expense.

**Business Outcome:**
- Supplier debt is reduced and cash outflow is recorded.

---

### UC12 – Perform Stocktake

**Actor:** Warehouse Manager or Admin

**Goal:** Reconcile system inventory with physical inventory.

**Main Flow:**
1. User creates stocktake session.
2. User selects products to count.
3. User enters actual counted quantity.
4. System calculates stock difference.
5. User confirms stocktake.
6. System adjusts inventory.
7. System stores stocktake history.

**Business Outcome:**
- System inventory matches real inventory.

---

### UC13 – View Low Stock Products

**Actor:** Admin or Warehouse Manager

**Goal:** Identify products that need replenishment.

**Main Flow:**
1. User opens inventory alert screen.
2. System lists products below minimum stock.
3. System shows suggested purchase quantity.
4. User may create purchase order from the list.

**Business Outcome:**
- Store knows which products need restocking.

---

### UC14 – Record Expense

**Actor:** Admin

**Goal:** Track business operating cost.

**Main Flow:**
1. User opens cashbook.
2. User selects expense type.
3. User enters amount, method, and note.
4. System records expense.
5. System updates cashbook balance.

**Business Outcome:**
- Business expenses are tracked for financial reporting.

---

### UC15 – View End-of-Day Report

**Actor:** Admin or Manager

**Goal:** Review daily business performance.

**Main Flow:**
1. User opens end-of-day report.
2. User selects date.
3. System shows total sales, payments, returns, expenses, and cash balance.
4. User reviews results.

**Business Outcome:**
- Store owner understands daily performance.

---

### UC16 – View Sales & Profit Report

**Actor:** Admin or Manager

**Goal:** Analyze revenue and profit.

**Main Flow:**
1. User opens sales report.
2. User selects date range.
3. System calculates revenue, discount, return, net revenue, cost, and profit.
4. System displays summary and product details.

**Business Outcome:**
- Store owner understands business profitability.

---

### UC17 – Create Staff Account and Assign Permission

**Actor:** Admin

**Goal:** Control employee access.

**Main Flow:**
1. Admin opens user management.
2. Admin creates staff account.
3. Admin assigns role.
4. Admin customizes permissions if needed.
5. System saves account and permissions.

**Business Outcome:**
- Employee can use only allowed system functions.
