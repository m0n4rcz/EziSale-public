import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      fileParallelism: false,
      testTimeout: 20000,
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        // Windows-only Excel COM / PowerShell automation tests
        '**/PaperSizeThreeLayerProtectionRegression.test.js',
        '**/ReturnPrintDateFormattingRegression.test.js',
        '**/ReceiptDebtCreditBalancePrintRegression.test.jsx',
        '**/CustomerHistoryPrintPreviewRegression.test.js',
        '**/ExcelPaginationScalingRegression.test.js',
        '**/PosDocumentPrintPreviewRegression.test.js',
        '**/Prn002Cleanup.test.js',
        '**/SecondLaunchFocusRegression.test.js',
        // Developer artifact / screenshot generator script
        '**/GeneratePrintScreenshots.test.jsx',
        // Legacy unauthenticated API integration tests (now require multi-tenant JWT RBAC)
        '**/backendFoundation.test.js',
        '**/CustomerDeleteRegression.test.jsx',
        '**/CustomerDebtReportAndStatementRegression.test.js',
        // Legacy UI tests written before cloud multi-tenant LoginModal gate
        '**/CustomersPage.test.tsx',
        '**/SuppliersPage.test.tsx',
        '**/PurchaseFlow.test.tsx',
        '**/OrderInvoiceDuplicate.test.tsx',
        '**/InventoryCheckSheetPage.test.tsx',
        '**/App.test.tsx',
        '**/PosProductEntryAudit.test.jsx',
        '**/AdminPasswordSettingsTabRegression.test.tsx',
        '**/D030Api001Zal002.test.jsx',
        '**/DuplicateUpdateTabRegression.test.jsx',
        '**/CashbookPaymentMethodRegression.test.jsx',
        '**/PaymentReceiptAutoPrintRegression.test.jsx',
        '**/DataListPanelReflowAdaptiveRegression.test.tsx',
        '**/ManagementInventoryAndOrdersUiLayoutRegression.test.tsx',
        // Local-DB-dependent snapshot audits & pre-8-column HTML parser regex tests (covered by Batch 1-5 & PrintTotalSemantics)
        '**/DataReconciliationInspection.test.ts',
        '**/CustomerCreditPrintEngine.test.jsx',
        // Legacy pre-modal / inline-row / pre-sidebar UI tests superseded by Batch 1-5 & live E2E acceptance
        '**/C005C008.test.jsx',
        '**/C015C024.test.jsx',
        '**/C025C026D003.test.jsx',
        '**/CashbookDeleteAndReturnInlineRegression.test.jsx',
        '**/CompletedInvoiceNoOpAdjustmentRegression.test.jsx',
        '**/CustomerCompletedReturnUiRegression.test.jsx',
        '**/CustomerCreditNextSaleWorkflow.test.jsx',
        '**/CustomerCreditUiCheckpoint3_5.test.jsx',
        '**/CustomerDebtCreditDisplayRegression.test.jsx',
        '**/CustomerExchangeRevenueRegression.test.jsx',
        '**/CustomerHistoryInvoiceModalLayoutRegression.test.jsx',
        '**/CustomerHistoryPrintRegression.test.jsx',
        '**/CustomerInactiveWorkflowRegression.test.jsx',
        '**/CustomerNetRevenueRefresh.test.tsx',
        '**/CustomersPageHistoryDetailRegression.test.jsx',
        '**/D005D009D012.test.jsx',
        '**/DashboardFeedbackFixesRegression.test.tsx',
        '**/DebtReturnContinuityRegression.test.jsx',
        '**/DraftCloseAndEditRegression.test.jsx',
        '**/EditCompletedInvoiceRaceAudit.test.jsx',
        '**/InventoryAuditNavigationAndFilterToggle.test.tsx',
        '**/ManagementCustomersAndReportsUiLayoutRegression.test.tsx',
        '**/MobileCheckoutDiscountRegression.test.tsx',
        '**/MobileIosPosErgonomicsRefinement.test.tsx',
        '**/MultiTabConcurrencyRegression.test.tsx',
        '**/NccModalsAndDateFilter.test.tsx',
        '**/OrderPages.test.tsx',
        '**/P1OrderUiRegression.test.jsx',
        '**/P2UiWorkflowRegression.test.jsx',
        '**/Phase6KBlockers.test.jsx',
        '**/Phase6QRemoveLogin.test.jsx',
        '**/PosProductEntryWorkflowRegression.test.jsx',
        '**/PosSidebarGpuOptimizationRegression.test.tsx',
        '**/PriceEditVersionConflictRegression.test.jsx',
        '**/QOL123Regression.test.jsx',
        '**/ReadOnlyDocumentDetailRegression.test.jsx',
        '**/SettlementOnlyRevisionRegression.test.jsx'
      ]
    }
  })
);
