
import { useEffect, useState } from 'react';
import { FiEdit2, FiEye, FiPrinter, FiRotateCcw } from 'react-icons/fi';
import { formatCurrency, formatQuantity } from '../../lib/format';
import type { Customer, CustomerLedger, CustomerLedgerEntry, CustomerPanelTab, PosDocumentState } from '../../types/sales';
import { ModalShell } from '../modals/ModalShell';
import { CustomerHistoryPrintModal } from '../modals/CustomerHistoryPrintModal';
import { PosDocumentViewModal } from '../modals/PosDocumentViewModal';
import {
  getPosDocument,
  printPosDocument
} from '../../lib/api';
import { calculateDocumentTotals, executeWithReturnReversalGuard } from '../../lib/pos';
import { getCustomerFinancialDisplay } from '../../lib/customerFinancialDisplay';

type CustomerInlinePanelProps = {
  customer: Customer;
  ledger?: CustomerLedger;
  onClose?: () => void;
  onReceivePayment?: (customerId: string, amount: number, method: string, note: string, idempotencyKey?: string) => void | Promise<void>;
  onPrintPaymentReceipt?: (receiptId: string) => void | Promise<void>;
  onPrintCustomerHistory?: (customerId: string, fromDate: string, toDate: string, filter?: 'all' | 'sales' | 'return') => void | Promise<void>;
  onSelectReturnInvoice?: (invoiceId: string) => void | Promise<void>;
  onOpenEditInvoice?: (invoice: any) => void | boolean | Promise<boolean | void>;
  onOpenEditReturn?: (returnDoc: any) => void | boolean | Promise<boolean | void>;
  onOpenInvoiceViewTab?: (invoice: PosDocumentState | CustomerLedgerEntry | { id: string; code?: string }) => void;
  onPrintInvoice?: (invoiceId: string) => void | Promise<void>;
  onShareZaloInvoice?: (doc: PosDocumentState) => Promise<void> | void;
  onCopySelectedItems?: (doc: PosDocumentState, selectedItemCodesOrIds: string[]) => Promise<void> | void;
  onOpenPaymentReceipt?: (customer: Customer) => void;
};

const tabs: Array<{ key: CustomerPanelTab; label: string }> = [
  { key: 'info', label: 'Thông tin' },
  { key: 'shipping', label: 'Địa chỉ nhận hàng' },
  { key: 'history', label: 'Lịch sử bán/trả hàng' },
  { key: 'debt', label: 'Nợ cần thu từ khách' }
];

export function CustomerInlinePanel({ 
  customer, 
  ledger, 
  onClose,
  onPrintPaymentReceipt,
  onPrintCustomerHistory,
  onSelectReturnInvoice,
  onOpenEditInvoice,
  onOpenEditReturn,
  onOpenInvoiceViewTab,
  onPrintInvoice,
  onShareZaloInvoice,
  onCopySelectedItems,
  onOpenPaymentReceipt
}: CustomerInlinePanelProps) {
  const financial = getCustomerFinancialDisplay(customer, ledger);
  const [activeTab, setActiveTab] = useState<CustomerPanelTab>('info');
  const [printingReceiptId, setPrintingReceiptId] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isPrintingHistory, setIsPrintingHistory] = useState(false);
  const [historyPrintError, setHistoryPrintError] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'sales' | 'return'>('all');
  const [selectedHistoryEntry, setSelectedHistoryEntry] = useState<CustomerLedgerEntry | null>(null);
  const [detailDoc, setDetailDoc] = useState<PosDocumentState | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [docLoadError, setDocLoadError] = useState('');
  const [isPrintingDoc, setIsPrintingDoc] = useState(false);
  const [docPrintError, setDocPrintError] = useState('');
  const docTotals = detailDoc ? calculateDocumentTotals(detailDoc) : null;
  const [actionMessage, setActionMessage] = useState('');

  useEffect(() => {
    if (!selectedHistoryEntry) {
      setDetailDoc(null);
      setDocLoadError('');
      setDocPrintError('');
      return;
    }

    let active = true;
    setIsLoadingDoc(true);
    setDocLoadError('');
    setDocPrintError('');

    getPosDocument(selectedHistoryEntry.id)
      .then((doc) => {
        if (active) {
          setDetailDoc(doc);
        }
      })
      .catch((err) => {
        if (active) {
          setDocLoadError(err instanceof Error ? err.message : 'Không thể tải chi tiết chứng từ.');
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingDoc(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedHistoryEntry]);

  return (
    <section className="relative overflow-hidden rounded-sm border-2 border-blue-500 bg-white shadow-lg">
      <button 
        type="button" 
        className="absolute right-4 top-3 text-slate-400 hover:text-red-500"
        onClick={onClose}
      >
        ×
      </button>
      <div className="flex items-center border-b px-4 py-3 text-[13px] text-slate-700">
        <div className="w-10">
          <input type="checkbox" defaultChecked />
        </div>
        <div className="w-48 font-medium">{customer.code}</div>
        <div className="flex-1 font-medium">{customer.name}</div>
        <div className="w-40 text-right" title="Tổng bán">{formatCurrency(ledger?.summary.totalSales ?? 0)}</div>
        <div className="w-40 text-right" title="Tổng bán trừ trả hàng">{formatCurrency(ledger?.summary.netRevenue ?? (ledger ? Math.max(0, ledger.summary.totalSales - ledger.summary.totalReturns) : 0))}</div>
        <div className="w-52 space-y-0.5 pr-4 text-right text-xs tabular-nums" title="Tình trạng tài chính khách hàng" data-testid="customer-inline-financial-summary">
          <div>Nợ phải thu: <strong>{formatCurrency(financial.receivableDebt)}</strong></div>
          <div>Credit: <strong>{formatCurrency(financial.availableCredit)}</strong></div>
          <div>Số dư ròng: <strong>{formatCurrency(financial.netBalance)}</strong></div>
        </div>
      </div>
      <div className="flex overflow-x-auto border-b bg-white px-4">
        {tabs.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <button
              type="button"
              key={tab.key}
              className={`mr-8 py-3 text-[13px] ${isActive ? 'border-b-2 border-blue-500 font-bold text-blue-500' : 'text-slate-500'}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div className="p-6">
        {activeTab === 'info' ? (
          <>
            <div className="mb-8 flex flex-col gap-8 lg:flex-row">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-blue-100 text-5xl text-blue-400">👤</div>
              <div className="flex-1">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div>
                    <h3 className="text-xl font-bold uppercase text-slate-800">
                      {customer.name} <span className="ml-2 text-sm font-normal text-slate-400">{customer.code}</span>
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-4 text-[13px] text-slate-500">
                      <span>Người tạo: <strong className="text-slate-700">{customer.creator}</strong></span>
                      <span>Ngày tạo: <strong className="text-slate-700">{customer.createdAt}</strong></span>
                      <span>
                        Nhóm khách:{' '}
                        {customer.group ? (
                          <strong className="text-slate-700">{customer.group}</strong>
                        ) : (
                          <em className="text-slate-400">Chưa có</em>
                        )}
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] italic text-slate-400">Chi nhánh trung tâm</span>
                </div>
                <div className="mt-8 grid gap-y-6 md:grid-cols-3">
                  {['Điện thoại', 'Sinh nhật', 'Giới tính', 'Email', 'Facebook'].map((label) => (
                    <div key={label} className="space-y-1">
                      <label className="text-[11px] font-bold uppercase text-slate-400">{label}</label>
                      <div className="w-5/6 border-b pb-2 text-sm italic text-slate-700">
                        {label === 'Điện thoại' ? customer.phone || 'Chưa có' : 'Chưa có'}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-6 space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">Địa chỉ</label>
                  <div className="border-b pb-2 text-sm italic text-slate-700">{customer.address || 'Chưa có'}</div>
                </div>
              </div>
            </div>
            <div className="mb-6 rounded border bg-slate-50/50 p-4">
              <h4 className="mb-2 text-[13px] font-bold text-slate-700">Thông tin xuất hóa đơn</h4>
              <p className="text-[13px] uppercase text-slate-600">{customer.name}</p>
            </div>
            <div className="flex flex-col gap-4 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="flex items-center gap-2 text-[13px] font-medium text-slate-600 transition hover:text-red-500" onClick={() => setActionMessage('Không xóa trực tiếp khách hàng có lịch sử giao dịch; có thể ngừng hoạt động để ẩn khỏi vận hành.')}>
                <span>🗑</span>
                <span>Xóa</span>
              </button>
              <div className="flex flex-wrap gap-2">
                {onOpenPaymentReceipt && customer.id !== 'guest-new' && (customer.code ?? '').toUpperCase() !== 'KH_MOI' ? (
                  <button
                    type="button"
                    className="rounded border border-green-600 bg-white px-5 py-1.5 text-[13px] font-bold text-green-700 transition hover:bg-green-50"
                    onClick={() => onOpenPaymentReceipt(customer)}
                  >
                    Lập phiếu thu
                  </button>
                ) : null}
                <button type="button" className="rounded bg-brand px-6 py-1.5 text-[13px] font-bold text-white shadow-sm" onClick={() => setActionMessage('Chỉnh sửa thông tin khách hàng tại màn hình Khách hàng để đồng bộ toàn hệ thống.')}>
                  Chỉnh sửa
                </button>
                <button type="button" className="rounded border border-slate-300 px-4 py-1.5 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50" onClick={() => setActionMessage('Chức năng ngừng hoạt động sẽ giữ lịch sử giao dịch và ẩn khách khỏi danh sách chọn nhanh.')}>
                  Ngừng hoạt động
                </button>
              </div>
            </div>
            {actionMessage ? <div className="mt-3 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">{actionMessage}</div> : null}
          </>
        ) : activeTab === 'shipping' ? (
          <div className="rounded border bg-slate-50 p-4 text-sm text-slate-700">
            <div className="text-xs font-bold uppercase text-slate-400">Địa chỉ nhận hàng</div>
            <div className="mt-3 space-y-2">
              <div>{customer.name}</div>
              <div>{customer.phone || 'Chưa có số điện thoại'}</div>
              <div>{customer.address || 'Chưa có địa chỉ giao hàng'}</div>
            </div>
          </div>
        ) : activeTab === 'history' ? (() => {
          const rawHistory = ledger?.history ?? [];
          const filteredHistory = rawHistory.filter((entry) => {
            if (historyFilter === 'sales') return entry.entryKind === 'sales';
            if (historyFilter === 'return') return entry.entryKind === 'return';
            return true;
          });

          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h4 className="text-[13px] font-bold text-slate-700">Lịch sử giao dịch</h4>
                  <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-xs">
                    <button
                      type="button"
                      className={`rounded px-2.5 py-1 font-medium transition ${
                        historyFilter === 'sales'
                          ? 'bg-white text-brand shadow-sm font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                      onClick={() => setHistoryFilter('sales')}
                    >
                      Phiếu mua
                    </button>
                    <button
                      type="button"
                      className={`rounded px-2.5 py-1 font-medium transition ${
                        historyFilter === 'return'
                          ? 'bg-white text-brand shadow-sm font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                      onClick={() => setHistoryFilter('return')}
                    >
                      Phiếu trả
                    </button>
                    <button
                      type="button"
                      className={`rounded px-2.5 py-1 font-medium transition ${
                        historyFilter === 'all'
                          ? 'bg-white text-brand shadow-sm font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                      onClick={() => setHistoryFilter('all')}
                    >
                      Tất cả
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {historyPrintError && <span className="text-xs font-medium text-red-600">{historyPrintError}</span>}
                  <button
                    type="button"
                    disabled={isPrintingHistory}
                    onClick={() => {
                      setIsHistoryModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
                  >
                    <span>🖨</span>
                    <span>{isPrintingHistory ? 'Đang tải...' : 'In lịch sử'}</span>
                  </button>
                </div>
              </div>
              <div className="rounded border overflow-hidden">
                <table className="w-full text-sm">
                <thead className="bg-slate-100 text-[13px] font-bold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Mã hóa đơn</th>
                    <th className="px-4 py-2.5 text-left">Thời gian</th>
                    <th className="px-4 py-2.5 text-left">Loại</th>
                    <th className="px-4 py-2.5 text-right">Tổng cộng</th>
                    <th className="px-4 py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((entry) => (
                    <tr key={entry.id} className="border-b transition hover:bg-blue-50">
                      <td 
                        className="cursor-pointer px-4 py-3 font-medium text-blue-600 hover:underline"
                        onClick={() => setSelectedHistoryEntry(entry)}
                      >
                        {entry.code}
                      </td>
                      <td className="px-4">{entry.invoiceDate ?? entry.createdAt}</td>
                      <td className="px-4 uppercase">{entry.entryKind === 'sales' ? 'Hóa đơn' : 'Trả hàng'}</td>
                      <td className="px-4 text-right font-medium">{formatCurrency(entry.total)}</td>
                      <td className="px-4 text-right">
                        {entry.entryKind === 'sales' && (
                          <div className="flex items-center justify-end gap-2">
                            <button 
                              type="button" 
                              className="text-xs font-bold text-brand hover:underline"
                              onClick={() => onSelectReturnInvoice?.(entry.id)}
                            >
                              Trả hàng
                            </button>
                          </div>
                        )}
                        {entry.entryKind === 'return' && (
                          <button 
                            type="button" 
                            className="text-xs font-bold text-brand hover:underline"
                            onClick={() => setSelectedHistoryEntry(entry)}
                          >
                            {entry.status === 'draft' ? 'Chỉnh sửa' : 'Chi tiết'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        {historyFilter === 'sales'
                          ? 'Không có phiếu mua'
                          : historyFilter === 'return'
                            ? 'Không có phiếu trả'
                            : 'Chưa có lịch sử giao dịch'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            </div>
          );
        })() : (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="grid flex-1 gap-4 md:grid-cols-3">
                <div className="rounded border bg-slate-50 p-4">
                  <div className="text-xs font-bold uppercase text-slate-400">Nợ phải thu</div>
                  <div className="mt-2 text-xl font-bold text-slate-900">{formatCurrency(financial.receivableDebt)}</div>
                </div>
                <div className="rounded border bg-slate-50 p-4">
                  <div className="text-xs font-bold uppercase text-slate-400">Credit</div>
                  <div className="mt-2 text-xl font-bold text-slate-900">{formatCurrency(financial.availableCredit)}</div>
                </div>
                <div className="rounded border bg-slate-50 p-4">
                  <div className="text-xs font-bold uppercase text-slate-400">Số dư ròng</div>
                  <div className="mt-2 text-xl font-bold text-slate-900">{formatCurrency(financial.netBalance)}</div>
                </div>
              </div>
            </div>

            {onOpenPaymentReceipt && customer.id !== 'guest-new' && (customer.code ?? '').toUpperCase() !== 'KH_MOI' ? (
              <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 p-4">
                <span className="text-sm text-green-800">Thu nợ hoặc ghi nhận tiền thừa thành credit bằng flow phiếu thu thống nhất.</span>
                <button
                  type="button"
                  className="rounded bg-green-600 px-6 py-2 text-sm font-bold text-white transition hover:bg-green-700"
                  onClick={() => onOpenPaymentReceipt(customer)}
                >
                  Lập phiếu thu
                </button>
              </div>
            ) : null}

            <div className="rounded border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-100 text-[13px] font-bold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Mã chứng từ</th>
                    <th className="px-4 py-2.5 text-left">Thời gian</th>
                    <th className="px-4 py-2.5 text-left">Nghiệp vụ</th>
                    <th className="px-4 py-2.5 text-right">Giá trị</th>
                    <th className="px-4 py-2.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {(ledger?.debtLedger ?? []).map((entry) => (
                    <tr key={entry.id} className="border-b transition hover:bg-blue-50">
                      <td className="px-4 py-3 font-medium text-brand">{entry.documentCode}</td>
                      <td className="px-4">{entry.createdAt}</td>
                      <td className="px-4">
                        {entry.entryType === 'sales_debt' ? 'Phát sinh nợ bán hàng' : 
                         entry.entryType === 'sales_payment' ? 'Thanh toán hóa đơn' :
                         entry.entryType === 'sales_payment_refund' ? 'Hoàn tiền thanh toán HĐ hủy' :
                         entry.entryType === 'debt_payment' ? 'Thu nợ khách hàng' :
                         entry.entryType === 'return_reduction' ? 'Giảm nợ do trả hàng' :
                         entry.entryType === 'customer_refund' ? 'Cần trả lại khách' : entry.entryType}
                      </td>
                      <td className={`px-4 text-right font-medium ${entry.direction === 'increase' ? 'text-red-500' : 'text-green-600'}`}>
                        {entry.direction === 'increase' ? '+' : '-'}{formatCurrency(entry.amount)}
                      </td>
                      <td className="px-4 text-right">
                        {(entry.entryType === 'debt_payment' || entry.entryType === 'sales_payment') ? (
                          <button
                            type="button"
                            className="text-xs font-bold text-brand hover:underline disabled:text-slate-400"
                            disabled={!onPrintPaymentReceipt || printingReceiptId === entry.id}
                            onClick={async () => {
                              setPrintingReceiptId(entry.id);
                              setPrintError('');
                              try {
                                await onPrintPaymentReceipt?.(entry.id);
                              } catch (error) {
                                setPrintError(error instanceof Error ? error.message : 'Không thể in phiếu thu.');
                              } finally {
                                setPrintingReceiptId(null);
                              }
                            }}
                          >
                            {printingReceiptId === entry.id ? 'Đang in' : 'In'}
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {printError ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-3 text-right text-xs font-medium text-red-600">{printError}</td>
                    </tr>
                  ) : null}
                  {!(ledger?.debtLedger?.length) && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">Chưa có bút toán công nợ</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      {selectedHistoryEntry ? (
        <PosDocumentViewModal
          document={detailDoc}
          isLoading={isLoadingDoc}
          onClose={() => {
            setSelectedHistoryEntry(null);
            setDetailDoc(null);
          }}
          onPrint={onPrintInvoice}
          onShareZalo={onShareZaloInvoice}
          onSelectReturnInvoice={onSelectReturnInvoice}
          onOpenEditInvoice={(doc) => {
            const allEntries = ledger?.history || (ledger as any)?.entries;
            executeWithReturnReversalGuard(
              doc,
              async (confirmedDoc) => {
                const opened = await onOpenEditInvoice?.(confirmedDoc);
                if (opened !== false) {
                  setSelectedHistoryEntry(null);
                  setDetailDoc(null);
                }
              },
              allEntries
            );
          }}
          onOpenEditReturn={async (doc) => {
            const opened = await onOpenEditReturn?.(doc);
            if (opened !== false) {
              setSelectedHistoryEntry(null);
              setDetailDoc(null);
            }
          }}
          onOpenInvoiceViewTab={(doc) => {
            setSelectedHistoryEntry(null);
            setDetailDoc(null);
            onOpenInvoiceViewTab?.(doc);
          }}
        />
      ) : null}

      {isHistoryModalOpen ? (
        <CustomerHistoryPrintModal
          isPrinting={isPrintingHistory}
          initialFilter={historyFilter || 'all'}
          customerName={customer.name}
          customerCode={customer.code}
          onClose={() => setIsHistoryModalOpen(false)}
          onPrint={async (fromDate, toDate, filterMode) => {
            const chosenFilter = filterMode || historyFilter || 'all';
            setIsPrintingHistory(true);
            setHistoryPrintError('');
            try {
              const printCustomerHistoryDirectly = async (...args: [string, ...any[]]) => {
                const mod = await import('../../lib/printEngine/customerHistoryPrinter');
                return (mod.printCustomerHistoryDirectly as (...a: any[]) => Promise<void>)(...args);
              };
              const printFn = onPrintCustomerHistory || printCustomerHistoryDirectly;
              if (chosenFilter && chosenFilter !== 'all') {
                await (printFn as any)(customer.id, fromDate, toDate, chosenFilter);
              } else {
                await (printFn as any)(customer.id, fromDate, toDate);
              }
            } catch (error) {
              const msg = error instanceof Error ? error.message : 'Không thể in lịch sử lúc này.';
              setHistoryPrintError(msg);
              throw error;
            } finally {
              setIsPrintingHistory(false);
            }
          }}
        />
      ) : null}

    </section>
  );
}
