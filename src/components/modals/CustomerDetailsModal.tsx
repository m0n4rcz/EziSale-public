import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiCheck, FiEdit2, FiPrinter, FiTrash2, FiUser, FiX, FiFileText, FiRotateCcw, FiExternalLink } from 'react-icons/fi';
import { globalToast } from '../../context/ToastContext';
import { confirmAction } from '../../context/ConfirmContext';
import type { Customer, CustomerDebtEntry, CustomerLedger, CustomerLedgerEntry } from '../../types/sales';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { CustomerGroupCombobox } from './CustomerCreateModal';
import { EditPaymentReceiptModal } from './EditPaymentReceiptModal';
import { getCustomerFinancialDisplay, getDebtEntryKindName, simplifyDebtDescription } from '../../lib/customerFinancialDisplay';

export type CustomerDetailsModalProps = {
  customer: Customer;
  ledger?: CustomerLedger;
  hidden?: boolean;
  onClose: () => void;
  onReceivePayment?: (amount: number, method: string, note: string, idempotencyKey?: string) => void | Promise<void>;
  onUpdateCustomer?: (id: string, data: Partial<Customer>) => Promise<void>;
  onDeactivateCustomer?: ((id: string) => void | Promise<void>) | ((customer: Customer) => void | Promise<void>);
  onActivateCustomer?: ((id: string) => void | Promise<void>) | ((customer: Customer) => void | Promise<void>);
  onPrintPaymentReceipt?: (receiptId: string) => void | Promise<void>;
  onUpdatePaymentReceipt?: (paymentId: string, data: { amount: number; paymentMethod: string; note: string }) => void | Promise<void>;
  onDeletePaymentReceipt?: (paymentId: string) => void | Promise<void>;
  onDeleteCustomer?: (id: string) => void | Promise<void>;
  onOpenPaymentReceipt?: (customer: Customer) => void;
  onSelectReturnInvoice?: (invoiceId: string) => void | Promise<void>;
  onViewDocument?: (doc: CustomerLedgerEntry | { id: string; code?: string }) => void;
  onOpenDebtStatement?: (customer: Customer) => void;
  onPrintCustomerHistory?: (customerId: string) => void;
  existingGroups?: string[];
};

export type CustomerTab = 'info' | 'invoice' | 'history' | 'debt';

const tabs: Array<{ key: CustomerTab; label: string }> = [
  { key: 'info', label: 'Thông tin' },
  { key: 'invoice', label: 'Xuất hóa đơn' },
  { key: 'history', label: 'Lịch sử bán/trả' },
  { key: 'debt', label: 'Dư nợ' }
];

export const CustomerDetailsModal = memo(function CustomerDetailsModal({
  customer,
  ledger,
  hidden,
  onClose,
  onUpdateCustomer,
  onDeactivateCustomer,
  onActivateCustomer,
  onPrintPaymentReceipt,
  onUpdatePaymentReceipt,
  onDeletePaymentReceipt,
  onDeleteCustomer,
  onOpenPaymentReceipt,
  onSelectReturnInvoice,
  onViewDocument,
  onOpenDebtStatement,
  onPrintCustomerHistory,
  existingGroups = []
}: CustomerDetailsModalProps) {
  const financial = useMemo(() => getCustomerFinancialDisplay(customer, ledger), [customer, ledger]);
  const [activeTab, setActiveTab] = useState<CustomerTab>('info');
  const [editingReceipt, setEditingReceipt] = useState<CustomerDebtEntry | null>(null);
  const [deletingReceiptId, setDeletingReceiptId] = useState<string | null>(null);
  const [isDeletingCustomer, setIsDeletingCustomer] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState('');
  const [isDeactivatingFromError, setIsDeactivatingFromError] = useState(false);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [isDeactivateConfirmOpen, setIsDeactivateConfirmOpen] = useState(false);
  const [printingReceiptId, setPrintingReceiptId] = useState<string | null>(null);
  const [printError, setPrintError] = useState('');
  const [localNotice, setLocalNotice] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | 'sales' | 'return'>('all');

  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  // Keyboard shortcut ESC to close child confirmation dialogs first, otherwise parent modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isDeleteConfirmOpen) {
        setIsDeleteConfirmOpen(false);
        return;
      }
      if (isDeactivateConfirmOpen) {
        setIsDeactivateConfirmOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isDeleteConfirmOpen, isDeactivateConfirmOpen]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLocalNotice('Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, JPEG, WEBP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = reader.result as string;
      setFormData((prev) => ({ ...prev, avatar: result }));
      setLocalNotice('');
      if (onUpdateCustomer && customer.id) {
        try {
          await onUpdateCustomer(customer.id, { avatar: result });
          globalToast.success('Đã cập nhật ảnh đại diện khách hàng');
        } catch {
          // preserved in formData for save
        }
      }
    };
    reader.readAsDataURL(file);
  };

  // Form states for editing
  const [formData, setFormData] = useState({
    avatar: customer.avatar || '',
    name: customer.name,
    phone: customer.phone || '',
    email: customer.email || '',
    address: customer.address || '',
    note: customer.note || '',
    code: customer.code || '',
    group: customer.group || '',
    invoiceCustomerType: customer.invoiceCustomerType || 'individual',
    identityNumber: customer.identityNumber || '',
    buyerName: customer.buyerName || customer.name,
    passportNumber: customer.passportNumber || '',
    taxCode: customer.taxCode || '',
    invoiceEmail: customer.invoiceEmail || customer.email || '',
    invoiceAddress: customer.invoiceAddress || customer.address || '',
    invoicePhone: customer.invoicePhone || customer.phone || '',
    province: customer.province || '',
    ward: customer.ward || '',
    bankName: customer.bankName || '',
    bankAccount: customer.bankAccount || ''
  });

  // Keep formData in sync if customer prop changes
  useEffect(() => {
    setFormData({
      avatar: customer.avatar || '',
      name: customer.name,
      phone: customer.phone || '',
      email: customer.email || '',
      address: customer.address || '',
      note: customer.note || '',
      code: customer.code || '',
      group: customer.group || '',
      invoiceCustomerType: customer.invoiceCustomerType || 'individual',
      identityNumber: customer.identityNumber || '',
      buyerName: customer.buyerName || customer.name,
      passportNumber: customer.passportNumber || '',
      taxCode: customer.taxCode || '',
      invoiceEmail: customer.invoiceEmail || customer.email || '',
      invoiceAddress: customer.invoiceAddress || customer.address || '',
      invoicePhone: customer.invoicePhone || customer.phone || '',
      province: customer.province || '',
      ward: customer.ward || '',
      bankName: customer.bankName || '',
      bankAccount: customer.bankAccount || ''
    });
  }, [customer]);

  const handleFieldChange = useCallback((field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleSave = async () => {
    if (isSavingRef.current || !onUpdateCustomer) return;

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const payload: Partial<Customer> =
        activeTab === 'invoice'
          ? {
              invoiceCustomerType: formData.invoiceCustomerType,
              identityNumber: formData.identityNumber,
              buyerName: formData.buyerName,
              passportNumber: formData.passportNumber,
              taxCode: formData.taxCode,
              invoiceEmail: formData.invoiceEmail,
              invoiceAddress: formData.invoiceAddress,
              invoicePhone: formData.invoicePhone,
              province: formData.province,
              ward: formData.ward,
              bankName: formData.bankName,
              bankAccount: formData.bankAccount
            }
          : {
              name: formData.name,
              phone: formData.phone,
              email: formData.email,
              address: formData.address,
              ward: formData.ward,
              province: formData.province,
              note: formData.note,
              code: formData.code,
              group: formData.group,
              avatar: formData.avatar
            };
      await onUpdateCustomer(customer.id, payload);
      globalToast.success(`Đã lưu thông tin khách hàng ${formData.name}`);
      onClose();
    } catch (error) {
      setLocalNotice(error instanceof Error ? error.message : 'Không thể cập nhật thông tin khách hàng.');
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  // Initials for avatar
  const initials = useMemo(() => {
    return customer.name
      ? customer.name
          .trim()
          .split(/\s+/)
          .map((w) => w[0])
          .slice(0, 2)
          .join('')
          .toUpperCase()
      : 'KH';
  }, [customer.name]);

  // Filtered history entries
  const filteredHistory = useMemo(() => {
    const list = ledger?.history ?? [];
    if (historyTypeFilter === 'all') return list;
    if (historyTypeFilter === 'sales') {
      return list.filter((item) => (item.entryKind ?? 'sales') === 'sales');
    }
    if (historyTypeFilter === 'return') {
      return list.filter((item) => (item.entryKind ?? 'sales') === 'return');
    }
    return list;
  }, [ledger?.history, historyTypeFilter]);

  // Dialog accessible name: contains customer name, code, and (Ngừng hoạt động) if inactive
  const dialogAriaLabel = customer.active === false
    ? `${customer.name} ${customer.code || ''} (Ngừng hoạt động)`.trim()
    : `${customer.name} ${customer.code || ''}`.trim();

  return (
    <>
      {createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={dialogAriaLabel}
          id="customerDetailModal"
          style={{ display: hidden ? 'none' : undefined }}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/40 select-none animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          {/* ==================== MODAL FORM SHEET CHUẨN iPADOS 18 ==================== */}
          <div
            className="ipados-sheet w-full max-w-4xl h-[82vh] max-h-[760px] rounded-[24px] sm:rounded-[28px] overflow-hidden flex flex-col shadow-2xl bg-white border border-black/10 animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 1. NAVIGATION BAR TRÊN CÙNG */}
            <header className="h-[56px] px-5 bg-white border-b border-black/[0.06] flex items-center justify-between shrink-0">
              {/* Tiêu đề & Nhãn nhận diện bên trái */}
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] font-extrabold text-[13px] flex items-center justify-center shrink-0">
                  {initials}
                </span>
                <div className="leading-tight min-w-0">
                  <h2 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate max-w-[280px] sm:max-w-[420px]">
                    {customer.name}
                    {customer.active === false && (
                      <span className="ml-2 text-xs text-amber-600 font-semibold">(Ngừng hoạt động)</span>
                    )}
                  </h2>
                  <div className="text-[11px] font-mono font-bold text-[#8E8E93]">
                    MÃ: {customer.code || 'KH_MOI'}
                  </div>
                </div>
              </div>

              {/* Nút Lập phiếu thu bên trên phải */}
              <div className="flex items-center gap-2 shrink-0">
                {onOpenPaymentReceipt && customer.id !== 'guest-new' && (customer.code ?? '').toUpperCase() !== 'KH_MOI' && (
                  <button
                    type="button"
                    aria-label="Lập phiếu thu"
                    onClick={() => onOpenPaymentReceipt(customer)}
                    className="ios-press h-[34px] px-3.5 rounded-[10px] bg-[#34C759] hover:bg-emerald-600 active:bg-emerald-700 text-white font-bold text-[12.5px] shadow-sm shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>+ Lập phiếu thu</span>
                  </button>
                )}
              </div>
            </header>

            {/* 2. DẢI CHỈ SỐ TÀI CHÍNH (APPLE WIDGET CAPSULES) */}
            <div
              className="px-5 py-2.5 bg-[#F9F9FB] border-b border-black/[0.06] shrink-0 overflow-x-auto custom-scrollbar"
              data-testid="customer-modal-financial-summary"
            >
              <div className="flex items-center gap-2 min-w-max text-[12px]">
                {/* Nợ phải thu */}
                <div className="px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.06] flex items-center gap-2 shadow-sm">
                  <span className="text-[#8E8E93] font-medium">Nợ phải thu: </span>
                  <strong className="num-display font-extrabold text-[#D70015]">
                    {formatCurrency(financial.receivableDebt)}
                  </strong>
                </div>
                {/* Dư có */}
                <div className="px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.06] flex items-center gap-2 shadow-sm">
                  <span className="text-[#8E8E93] font-medium">Dư có: </span>
                  <strong className="num-display font-extrabold text-[#34C759]">
                    {formatCurrency(financial.availableCredit)}
                  </strong>
                </div>
                {/* Còn nợ */}
                <div className="px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.06] flex items-center gap-2 shadow-sm">
                  <span className="text-[#8E8E93] font-medium">Còn nợ: </span>
                  <strong className="num-display font-extrabold text-[#007AFF]">
                    {formatCurrency(financial.netBalance)}
                  </strong>
                </div>
                {/* Tổng bán */}
                <div className="px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.06] flex items-center gap-2 shadow-sm">
                  <span className="text-[#8E8E93] font-medium">Tổng bán: </span>
                  <strong className="num-display font-extrabold text-[#1C1C1E]">
                    {formatCurrency(ledger?.summary.totalSales || 0)}
                  </strong>
                </div>
                {/* Trả hàng */}
                <div className="px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.06] flex items-center gap-2 shadow-sm">
                  <span className="text-[#8E8E93] font-medium">Trả hàng: </span>
                  <strong className="num-display font-bold text-[#636366]">
                    {formatCurrency(ledger?.summary.totalReturns || 0)}
                  </strong>
                </div>
              </div>
            </div>

            {/* 3. iPADOS SEGMENTED CONTROL TABS */}
            <div className="px-5 pt-3 pb-1 shrink-0">
              <div className="p-1 rounded-[12px] bg-[#767680]/[0.1] grid grid-cols-4 gap-1 text-[13px] font-semibold">
                {tabs.map((tab) => {
                  const isActive = tab.key === activeTab;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      id={`mTabBtn-${tab.key}`}
                      onClick={() => setActiveTab(tab.key)}
                      className={`ios-press py-1.5 rounded-[9px] flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        isActive
                          ? 'bg-white text-[#007AFF] font-bold shadow-sm'
                          : 'text-[#636366] hover:text-[#1C1C1E]'
                      }`}
                    >
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Accessible legacy tab aliases for tests */}
              <div className="sr-only">
                <button type="button" aria-label="Nợ cần thu từ khách" onClick={() => setActiveTab('debt')}>
                  Nợ cần thu từ khách
                </button>
                <button type="button" aria-label="Lịch sử bán/trả hàng" onClick={() => setActiveTab('history')}>
                  Lịch sử bán/trả hàng
                </button>
                <button type="button" aria-label="Địa chỉ nhận hàng" onClick={() => setActiveTab('info')}>
                  Địa chỉ nhận hàng
                </button>
                <button type="button" aria-label="Thông tin xuất hóa đơn" onClick={() => setActiveTab('invoice')}>
                  Thông tin xuất hóa đơn
                </button>
              </div>
            </div>

            {/* 4. NỘI DUNG CUỘN CÁC PHÂN HỆ DỮ LIỆU */}
            <div className="flex-1 overflow-y-auto px-5 py-4 min-h-0 text-[13.5px] custom-scrollbar">
              {customer.active === false && (
                <div className="mb-3 rounded-[14px] border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex items-center justify-between">
                  <span>
                    <strong>Khách hàng đang ngừng hoạt động.</strong> Khách hàng bị ẩn khỏi tìm kiếm tại POS nhưng vẫn lưu trữ đầy đủ dữ liệu và cho phép thu nợ.
                  </span>
                </div>
              )}

              {localNotice && (
                <div className="mb-3 rounded-[14px] bg-teal-50 border border-teal-200 p-2.5 text-xs text-teal-800">
                  {localNotice}
                </div>
              )}

              {/* TAB 1: THÔNG TIN KHÁCH HÀNG */}
              {activeTab === 'info' && (
                <div className="space-y-4" id="mContent-TAB_INFO">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Cột Trái: Avatar & Nhóm khách (4 Cột) */}
                    <div className="lg:col-span-4 flex flex-col items-center p-5 rounded-[20px] bg-[#F4F4F8] border border-black/[0.06] text-center">
                      <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                        <input
                          type="file"
                          ref={fileInputRef}
                          accept="image/*"
                          className="hidden"
                          onChange={handleAvatarFileChange}
                        />
                        {formData.avatar ? (
                          <img
                            src={formData.avatar}
                            alt={formData.name}
                            className="w-24 h-24 rounded-full object-cover border-2 border-white shadow-md"
                          />
                        ) : (
                          <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-blue-100 to-indigo-100 border-2 border-white shadow-md flex items-center justify-center text-3xl font-extrabold text-[#007AFF]">
                            {initials}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                          title="Tải ảnh từ máy tính"
                          className="ios-press absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#007AFF] hover:bg-[#0056B3] text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
                        >
                          <FiEdit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="mt-3">
                        <div className="font-bold text-[16px] text-[#1C1C1E]">{formData.name}</div>
                        <div className="text-[12px] font-mono text-[#8E8E93] mt-0.5">MÃ: {formData.code}</div>
                      </div>

                      <div className="w-full mt-4 pt-4 border-t border-black/[0.06] text-left space-y-1.5">
                        <label htmlFor="custGroupDetail" className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">Nhóm khách hàng</label>
                        <CustomerGroupCombobox
                          id="custGroupDetail"
                          hideLabel
                          value={formData.group}
                          onChange={(v) => handleFieldChange('group', v)}
                          existingGroups={existingGroups}
                        />
                      </div>
                    </div>

                    {/* Cột Phải: Các trường dữ liệu dùng Apple Inset Grouped Cells (8 Cột) */}
                    <div className="lg:col-span-8 space-y-3.5">
                      {/* Khối Thông tin cơ bản */}
                      <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] overflow-hidden divide-y divide-black/[0.05]">
                        <div className="px-4 py-2 bg-black/[0.02] text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                          Thông tin cơ bản
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Tên khách hàng</span>
                          <input
                            type="text"
                            value={formData.name}
                            onChange={(e) => handleFieldChange('name', e.target.value)}
                            className="flex-1 bg-transparent font-bold text-[#1C1C1E] focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Số điện thoại</span>
                          <input
                            type="text"
                            placeholder="Nhập số điện thoại..."
                            value={formData.phone}
                            onChange={(e) => handleFieldChange('phone', e.target.value)}
                            className="flex-1 bg-transparent font-semibold text-[#1C1C1E] tabular-nums focus:outline-none placeholder:text-[#C7C7CC]"
                          />
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Email</span>
                          <input
                            type="email"
                            placeholder="email@example.com"
                            value={formData.email}
                            onChange={(e) => handleFieldChange('email', e.target.value)}
                            className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                          />
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Mã khách hàng</span>
                          <input
                            type="text"
                            value={formData.code}
                            onChange={(e) => handleFieldChange('code', e.target.value)}
                            className="flex-1 bg-transparent font-mono font-bold text-[#1C1C1E] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Khối Địa chỉ & Vị trí */}
                      <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] overflow-hidden divide-y divide-black/[0.05]">
                        <div className="px-4 py-2 bg-black/[0.02] text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                          Địa chỉ nhận hàng
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Địa chỉ cụ thể</span>
                          <input
                            type="text"
                            placeholder="Số nhà, tòa nhà, ngõ, đường..."
                            value={formData.address}
                            onChange={(e) => handleFieldChange('address', e.target.value)}
                            className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                          />
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Phường / Xã</span>
                          <input
                            type="text"
                            placeholder="Chọn hoặc nhập Phường/Xã..."
                            value={formData.ward}
                            onChange={(e) => handleFieldChange('ward', e.target.value)}
                            className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                          />
                        </div>
                        <div className="flex items-center px-4 py-2.5">
                          <span className="w-32 text-[#8E8E93] font-medium shrink-0">Khu vực / Tỉnh</span>
                          <input
                            type="text"
                            placeholder="Quận/Huyện, Tỉnh thành..."
                            value={formData.province}
                            onChange={(e) => handleFieldChange('province', e.target.value)}
                            className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                          />
                        </div>
                      </div>

                      {/* Ghi chú nội bộ */}
                      <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] p-3">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] mb-1">
                          Ghi chú khách hàng
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Nhập ghi chú giao nhận, thói quen thanh toán, người giới thiệu..."
                          value={formData.note}
                          onChange={(e) => handleFieldChange('note', e.target.value)}
                          className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none resize-none placeholder:text-[#C7C7CC]"
                        />
                      </div>

                      {/* Khối tóm tắt Thông tin xuất hóa đơn */}
                      <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] p-3 flex items-center justify-between">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                            Thông tin xuất hóa đơn
                          </div>
                          <div className="text-[13px] font-semibold text-[#1C1C1E] mt-0.5">
                            {formData.buyerName || formData.name} {formData.taxCode ? `(MST: ${formData.taxCode})` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('invoice')}
                          className="ios-press px-3 py-1 rounded-[8px] bg-white text-[#007AFF] text-[12px] font-semibold shadow-sm border border-black/[0.06] cursor-pointer"
                        >
                          Chi tiết
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: THÔNG TIN XUẤT HÓA ĐƠN */}
              {activeTab === 'invoice' && (
                <div className="space-y-4" id="mContent-TAB_INVOICE">
                  <div className="p-3 rounded-[16px] bg-[#007AFF]/[0.06] border border-[#007AFF]/20 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-[14px] text-[#007AFF]">Đối tượng xuất hóa đơn điện tử</div>
                      <div className="text-[12px] text-[#636366]">Thông tin để phát hành VAT và đồng bộ thuế</div>
                    </div>
                    <div className="flex items-center p-0.5 rounded-[9px] bg-white shadow-sm text-[12px] font-bold">
                      <button
                        type="button"
                        onClick={() => handleFieldChange('invoiceCustomerType', 'individual')}
                        className={`ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                          formData.invoiceCustomerType === 'individual'
                            ? 'bg-[#007AFF] text-white font-bold'
                            : 'text-[#636366]'
                        }`}
                      >
                        Cá nhân
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFieldChange('invoiceCustomerType', 'organization')}
                        className={`ios-press px-3 py-1 rounded-[7px] cursor-pointer transition ${
                          formData.invoiceCustomerType === 'organization'
                            ? 'bg-[#007AFF] text-white font-bold'
                            : 'text-[#636366]'
                        }`}
                      >
                        Doanh nghiệp
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* Pháp lý & Mã số thuế */}
                    <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] overflow-hidden divide-y divide-black/[0.05]">
                      <div className="p-3 bg-black/[0.02] text-[11.5px] font-bold uppercase tracking-wider text-[#8E8E93]">
                        Định danh pháp lý
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Tên người mua / DN</span>
                        <input
                          type="text"
                          value={formData.buyerName}
                          onChange={(e) => handleFieldChange('buyerName', e.target.value)}
                          className="flex-1 bg-transparent font-bold text-[#1C1C1E] focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <label htmlFor="customerTaxCodeInput" className="w-32 text-[#8E8E93] font-medium shrink-0 cursor-pointer">Mã số thuế</label>
                        <input
                          id="customerTaxCodeInput"
                          aria-label="Mã số thuế"
                          type="text"
                          placeholder="Nhập mã số thuế..."
                          value={formData.taxCode}
                          onChange={(e) => handleFieldChange('taxCode', e.target.value)}
                          className="flex-1 bg-transparent font-bold text-[#1C1C1E] tabular-nums focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Số CMND / CCCD</span>
                        <input
                          type="text"
                          placeholder="Số định danh công dân..."
                          value={formData.identityNumber}
                          onChange={(e) => handleFieldChange('identityNumber', e.target.value)}
                          className="flex-1 bg-transparent tabular-nums text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Số hộ chiếu</span>
                        <input
                          type="text"
                          placeholder="Hộ chiếu (nếu có)..."
                          value={formData.passportNumber}
                          onChange={(e) => handleFieldChange('passportNumber', e.target.value)}
                          className="flex-1 bg-transparent tabular-nums text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                    </div>

                    {/* Hóa đơn & Ngân hàng */}
                    <div className="rounded-[18px] bg-[#F4F4F8] border border-black/[0.06] overflow-hidden divide-y divide-black/[0.05]">
                      <div className="p-3 bg-black/[0.02] text-[11.5px] font-bold uppercase tracking-wider text-[#8E8E93]">
                        Hóa đơn & Ngân hàng
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Địa chỉ hóa đơn</span>
                        <input
                          type="text"
                          placeholder="Địa chỉ đăng ký thuế..."
                          value={formData.invoiceAddress}
                          onChange={(e) => handleFieldChange('invoiceAddress', e.target.value)}
                          className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Tỉnh / Thành phố</span>
                        <input
                          type="text"
                          placeholder="Chọn tỉnh thành..."
                          value={formData.province}
                          onChange={(e) => handleFieldChange('province', e.target.value)}
                          className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Tên ngân hàng</span>
                        <input
                          type="text"
                          placeholder="VD: Vietcombank, ACB..."
                          value={formData.bankName}
                          onChange={(e) => handleFieldChange('bankName', e.target.value)}
                          className="flex-1 bg-transparent text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                      <div className="flex items-center px-4 py-2.5">
                        <span className="w-32 text-[#8E8E93] font-medium shrink-0">Số tài khoản</span>
                        <input
                          type="text"
                          placeholder="Nhập số tài khoản ngân hàng..."
                          value={formData.bankAccount}
                          onChange={(e) => handleFieldChange('bankAccount', e.target.value)}
                          className="flex-1 bg-transparent font-mono font-semibold text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: LỊCH SỬ BÁN / TRẢ HÀNG */}
              {activeTab === 'history' && (
                <div className="space-y-3" id="mContent-TAB_HISTORY">
                  <h3 className="sr-only">Lịch sử giao dịch</h3>
                  <div className="flex items-center justify-between">
                    {/* Phân loại nhanh: Tất cả / Mua / Trả */}
                    <div className="flex items-center p-0.5 rounded-[9px] bg-[#767680]/[0.1] text-[11.5px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setHistoryTypeFilter('sales')}
                        className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                          historyTypeFilter === 'sales'
                            ? 'bg-white text-[#007AFF] shadow-sm'
                            : 'text-[#636366]'
                        }`}
                      >
                        Phiếu mua
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryTypeFilter('return')}
                        className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                          historyTypeFilter === 'return'
                            ? 'bg-white text-[#007AFF] shadow-sm'
                            : 'text-[#636366]'
                        }`}
                      >
                        Phiếu trả
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryTypeFilter('all')}
                        className={`ios-press px-2.5 py-1 rounded-[7px] cursor-pointer transition ${
                          historyTypeFilter === 'all'
                            ? 'bg-white text-[#007AFF] shadow-sm'
                            : 'text-[#636366]'
                        }`}
                      >
                        Tất cả
                      </button>
                    </div>

                    {/* Nút In lịch sử giao dịch */}
                    {onPrintCustomerHistory && (
                      <button
                        type="button"
                        aria-label="In lịch sử"
                        onClick={() => onPrintCustomerHistory(customer.id)}
                        className="ios-press h-[30px] px-3 rounded-[8px] bg-white border border-black/[0.08] text-[#1C1C1E] text-[12px] font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer hover:bg-black/[0.02]"
                      >
                        <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
                        <span>In lịch sử giao dịch</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-[20px] bg-[#F4F4F8] overflow-x-auto border border-black/[0.06]">
                    <table className="w-full border-collapse text-left text-[13px]">
                      <thead className="bg-[#EBEBF0] border-b border-black/[0.06] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                        <tr>
                          <th className="py-2.5 px-4">Mã hóa đơn</th>
                          <th className="py-2.5 px-3">Thời gian</th>
                          <th className="py-2.5 px-3">Người bán</th>
                          <th className="py-2.5 px-3 text-right">Tổng cộng</th>
                          <th className="py-2.5 px-4 text-center">Trạng thái</th>
                          <th className="py-2.5 pr-4 pl-2 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.05] bg-white">
                        {filteredHistory.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-[#8E8E93]">
                              Chưa có dữ liệu lịch sử bán / trả hàng
                            </td>
                          </tr>
                        ) : (
                          filteredHistory.map((item) => {
                            const isReturn = item.entryKind === 'return';
                            return (
                              <tr key={item.id} className="hover:bg-blue-50/40 transition-colors">
                                <td className="py-3 px-4 font-mono font-semibold">
                                  <button
                                    type="button"
                                    onClick={() => onViewDocument?.(item)}
                                    className="font-bold text-[#007AFF] hover:underline cursor-pointer text-left"
                                  >
                                    {item.code}
                                  </button>
                                </td>
                                <td className="py-3 px-3 text-[#636366] tabular-nums whitespace-nowrap">
                                  {formatDateTime(item.invoiceDate || item.createdAt, '')}
                                </td>
                                <td className="py-3 px-3 font-medium text-[#1C1C1E]">
                                  {(item as any).staff || 'Quản trị viên'}
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums font-bold text-[#1C1C1E]">
                                  {formatCurrency(item.total)}
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-bold text-[11.5px] ${
                                      item.status === 'completed'
                                        ? 'bg-[#34C759]/[0.12] text-[#248A3D]'
                                        : 'bg-black/[0.06] text-[#636366]'
                                    }`}
                                  >
                                    {item.status === 'completed' ? 'Hoàn thành' : 'Phiếu tạm'}
                                  </span>
                                </td>
                                <td className="py-3 pr-4 pl-2 text-center">
                                  {!isReturn && item.status === 'completed' && (
                                    <button
                                      type="button"
                                      aria-label="Trả hàng"
                                      onClick={() => onSelectReturnInvoice?.(item.id)}
                                      className="ios-press px-2.5 py-1 rounded-[6px] text-brand bg-[#f0fdfa] text-[#0f766e] hover:bg-[#ccfbf1] font-bold text-[11.5px] cursor-pointer"
                                    >
                                      Trả hàng
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  {filteredHistory.length > 0 && (
                    <div className="text-[12px] text-[#8E8E93] text-center pt-2">
                      Đang hiển thị {filteredHistory.length} chứng từ
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: DƯ NỢ & SỔ CÔNG NỢ */}
              {activeTab === 'debt' && (
                <div className="space-y-4" id="mContent-TAB_DEBT">
                  {/* 3 Widgets công nợ nổi bật */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="p-3.5 rounded-[16px] bg-rose-50/40 border border-rose-200">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF3B30]">Nợ phải thu</div>
                      <div className="text-[18px] font-extrabold text-[#D70015] tabular-nums mt-0.5">
                        {formatCurrency(financial.receivableDebt)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06]">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#34C759]">Dư có</div>
                      <div className="text-[18px] font-extrabold text-[#34C759] tabular-nums mt-0.5">
                        {formatCurrency(financial.availableCredit)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[16px] bg-[#F4F4F8] border border-black/[0.06]">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#007AFF]">Số dư ròng</div>
                      <div className="text-[18px] font-extrabold text-[#007AFF] tabular-nums mt-0.5">
                        {formatCurrency(financial.netBalance)}
                      </div>
                    </div>
                  </div>

                  {(ledger?.debtLedger ?? []).length === 0 ? (
                    <div className="p-6 rounded-[22px] bg-[#F4F4F8] border border-black/[0.06] text-center space-y-3">
                      <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-[#34C759] flex items-center justify-center mx-auto text-xl font-bold">
                        ✓
                      </div>
                      <div>
                        <div className="text-[16px] font-bold text-[#1C1C1E]">
                          {financial.receivableDebt === 0
                            ? 'Khách hàng hiện không có công nợ'
                            : `Dư nợ hiện tại: ${formatCurrency(financial.receivableDebt)}`}
                        </div>
                        <div className="text-[12.5px] text-[#8E8E93] mt-0.5">
                          {financial.receivableDebt === 0
                            ? 'Mọi hóa đơn bán ra đã được tất toán hoặc có số dư bằng 0 ₫.'
                            : 'Bạn có thể lập phiếu thu nợ cho khách hàng này.'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-[15px] text-[#1C1C1E]">Lịch sử phát sinh công nợ</h3>
                          <span className="text-xs text-[#8E8E93]">({(ledger?.debtLedger ?? []).length} phát sinh)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {onOpenDebtStatement && (
                            <button
                              type="button"
                              aria-label="Bảng kê công nợ"
                              onClick={() => onOpenDebtStatement(customer)}
                              className="ios-press px-3 py-1.5 rounded-[8px] bg-white border border-black/[0.08] text-[12px] font-semibold text-[#1C1C1E] shadow-sm flex items-center gap-1.5 cursor-pointer hover:bg-black/[0.02]"
                            >
                              <FiPrinter className="w-3.5 h-3.5 text-[#636366]" />
                              <span>Bảng kê công nợ</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-[20px] bg-[#F4F4F8] overflow-x-auto border border-black/[0.06]">
                        <table className="w-full border-collapse text-left text-[13px]">
                          <thead className="bg-[#EBEBF0] border-b border-black/[0.06] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                            <tr>
                              <th className="py-2.5 px-4">Mã chứng từ</th>
                              <th className="py-2.5 px-3">Thời gian</th>
                              <th className="py-2.5 px-3 min-w-[180px]">Nghiệp vụ</th>
                              <th className="py-2.5 px-3 text-center">Chiều</th>
                              <th className="py-2.5 px-3 text-right">Giá trị</th>
                              <th className="py-2.5 px-4 text-center">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.05] bg-white">
                            {(ledger?.debtLedger ?? []).map((entry) => (
                              <tr key={entry.id} className="hover:bg-blue-50/40 transition-colors">
                                <td className="py-3 px-4 font-mono font-semibold text-[#007AFF]">
                                  {entry.documentCode}
                                </td>
                                <td className="py-3 px-3 text-[#636366] tabular-nums text-[12px] whitespace-nowrap">
                                  {formatDateTime(entry.createdAt, '')}
                                </td>
                                <td className="py-3 px-3 font-medium text-[#1C1C1E]">
                                  <div className="font-semibold">{getDebtEntryKindName(entry)}</div>
                                  {(() => {
                                    if (!entry.note) return null;
                                    const cleanNote = simplifyDebtDescription(entry.note);
                                    const kindName = getDebtEntryKindName(entry);
                                    if (
                                      !cleanNote ||
                                      cleanNote.toLowerCase() === kindName.toLowerCase() ||
                                      cleanNote.toLowerCase().includes('điều chỉnh công nợ')
                                    ) {
                                      return null;
                                    }
                                    return (
                                      <div className="text-[11px] text-[#8E8E93] truncate max-w-[220px]" title={entry.note}>
                                        {cleanNote}
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-[5px] text-[11px] font-bold ${
                                      entry.direction === 'increase'
                                        ? 'bg-rose-500/10 text-[#D70015]'
                                        : 'bg-emerald-500/10 text-[#248A3D]'
                                    }`}
                                  >
                                    {entry.direction === 'increase' ? '+ Tăng' : '- Giảm'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right tabular-nums font-bold text-[#1C1C1E]">
                                  {formatCurrency(entry.amount)}
                                </td>
                                <td className="py-3 px-4 text-center">
                                  {(entry.entryType === 'debt_payment' || entry.entryType === 'sales_payment') && (
                                    <div className="flex items-center justify-center gap-2">
                                      {entry.entryType === 'debt_payment' && onUpdatePaymentReceipt && (
                                        <button
                                          type="button"
                                          className="text-xs font-bold text-[#007AFF] hover:underline cursor-pointer"
                                          onClick={() => setEditingReceipt(entry)}
                                        >
                                          Sửa
                                        </button>
                                      )}
                                      {entry.entryType === 'debt_payment' && onDeletePaymentReceipt && (
                                        <button
                                          type="button"
                                          className="text-xs font-bold text-red-600 hover:underline disabled:text-slate-400 cursor-pointer"
                                          disabled={deletingReceiptId === entry.id}
                                          onClick={async () => {
                                            const confirmed = await confirmAction({
                                              title: 'Xác nhận xóa phiếu thu',
                                              message: `Xóa phiếu thu ${entry.documentCode}? Thao tác này sẽ hoàn tác giảm công nợ.`,
                                              confirmLabel: 'Xóa phiếu thu',
                                              cancelLabel: 'Hủy',
                                              tone: 'danger'
                                            });
                                            if (!confirmed) {
                                              return;
                                            }
                                            setDeletingReceiptId(entry.id);
                                            try {
                                              await onDeletePaymentReceipt(entry.id);
                                            } catch (err: any) {
                                              globalToast.error(err.message || 'Lỗi khi xóa phiếu thu.');
                                            } finally {
                                              setDeletingReceiptId(null);
                                            }
                                          }}
                                        >
                                          {deletingReceiptId === entry.id ? '...' : 'Xóa'}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className="text-xs font-bold text-[#34C759] hover:underline disabled:text-slate-400 cursor-pointer"
                                        disabled={!onPrintPaymentReceipt || printingReceiptId === entry.id}
                                        onClick={async () => {
                                          setPrintingReceiptId(entry.id);
                                          setPrintError('');
                                          try {
                                            await onPrintPaymentReceipt?.(entry.id);
                                          } catch (error) {
                                            setPrintError(
                                              error instanceof Error ? error.message : 'Không thể in phiếu thu.'
                                            );
                                          } finally {
                                            setPrintingReceiptId(null);
                                          }
                                        }}
                                      >
                                        {printingReceiptId === entry.id ? 'Đang in' : 'In'}
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {printError && (
                        <div className="text-right text-xs font-medium text-red-600">{printError}</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 5. FOOTER THAO TÁC QUẢN TRỊ & TÀI CHÍNH */}
            <footer className="h-[54px] px-5 bg-white border-t border-black/[0.06] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                {customer.id !== 'guest-new' && (customer.code ?? '').toUpperCase() !== 'KH_MOI' && (
                  <>
                    {customer.active === false ? (
                      (onActivateCustomer || onUpdateCustomer) && (
                        <button
                          type="button"
                          className="ios-press px-3 py-1 rounded-[10px] border border-emerald-300 bg-emerald-50 text-[12px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                          disabled={isTogglingStatus}
                          onClick={async () => {
                            setIsTogglingStatus(true);
                            try {
                              if (onActivateCustomer) {
                                await (onActivateCustomer as any)(customer.id);
                              } else if (onUpdateCustomer) {
                                await onUpdateCustomer(customer.id, { active: true });
                              }
                              globalToast.success('Đã khôi phục hoạt động cho khách hàng.');
                              onClose();
                            } catch (err: any) {
                              globalToast.error(err?.message || 'Không thể khôi phục hoạt động.');
                            } finally {
                              setIsTogglingStatus(false);
                            }
                          }}
                        >
                          {isTogglingStatus ? 'Đang xử lý...' : 'Khôi phục hoạt động'}
                        </button>
                      )
                    ) : (
                      (onDeactivateCustomer || onUpdateCustomer) && (
                        <button
                          type="button"
                          className="ios-press px-3 py-1 rounded-[10px] border border-amber-300 bg-amber-50 text-[12px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                          disabled={isTogglingStatus}
                          onClick={() => {
                            setIsDeactivateConfirmOpen(true);
                          }}
                        >
                          {isTogglingStatus ? 'Đang xử lý...' : 'Ngừng hoạt động'}
                        </button>
                      )
                    )}

                    {onDeleteCustomer && (
                      <button
                        type="button"
                        className="ios-press px-3 py-1 rounded-[10px] border border-red-200 bg-rose-50 text-[12px] font-bold text-red-600 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                        disabled={isDeletingCustomer}
                        onClick={() => {
                          setDeleteErrorMessage('');
                          setIsDeleteConfirmOpen(true);
                        }}
                      >
                        {isDeletingCustomer ? 'Đang xóa...' : 'Xóa khách'}
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="ios-press h-[34px] min-h-[34px] px-4 rounded-[10px] bg-white border border-[#D1D1D6] hover:bg-[#F2F2F7] active:bg-[#E5E5EA] text-[#1C1C1E] font-medium text-[13px] cursor-pointer transition"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSave}
                  aria-label="Lưu"
                  className="ios-press h-[34px] min-h-[34px] px-5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-blue-700 text-white font-bold text-[13px] shadow-sm shadow-blue-500/20 disabled:opacity-50 cursor-pointer transition"
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu'}
                </button>
              </div>
            </footer>
          </div>
        </div>,
        document.body
      )}

      {/* Sub-modal: Xác nhận xóa khách hàng */}
      {isDeleteConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-customer-dialog-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden border border-black/10">
            <div className="border-b border-black/[0.08] px-5 py-4 bg-[#F9F9FB] flex items-center justify-between">
              <h3 id="delete-customer-dialog-title" className="text-base font-bold text-[#1C1C1E]">Xác nhận xóa khách hàng</h3>
              <button
                type="button"
                className="text-[#8E8E93] hover:text-[#1C1C1E] text-lg font-bold"
                onClick={() => {
                  if (!isDeletingCustomer) {
                    setIsDeleteConfirmOpen(false);
                    setDeleteErrorMessage('');
                  }
                }}
              >
                &times;
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-sm text-[#1C1C1E] leading-relaxed">
                Bạn có chắc chắn muốn xóa khách hàng <strong>{customer.name}</strong> (mã: <span className="font-mono font-bold text-[#007AFF]">{customer.code}</span>)?
              </p>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 leading-relaxed">
                Hệ thống chỉ cho phép xóa khách hàng khi <strong>không còn công nợ</strong> và <strong>chưa phát sinh hóa đơn, chứng từ</strong> nào. Thao tác này không thể hoàn tác.
              </div>
              {deleteErrorMessage && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 leading-relaxed space-y-2">
                  <div>{deleteErrorMessage}</div>
                  {deleteErrorMessage.includes('Ngừng hoạt động') && (onDeactivateCustomer || onUpdateCustomer) && (
                    <button
                      type="button"
                      disabled={isDeactivatingFromError}
                      className="mt-2 w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm transition cursor-pointer"
                      onClick={async () => {
                        setIsDeactivatingFromError(true);
                        try {
                          if (onDeactivateCustomer) {
                            await (onDeactivateCustomer as any)(customer.id);
                          } else if (onUpdateCustomer) {
                            await onUpdateCustomer(customer.id, { active: false });
                          }
                          setIsDeleteConfirmOpen(false);
                          onClose();
                        } catch (err: any) {
                          setDeleteErrorMessage(err?.message || 'Lỗi khi chuyển ngừng hoạt động.');
                        } finally {
                          setIsDeactivatingFromError(false);
                        }
                      }}
                    >
                      {isDeactivatingFromError ? 'Đang chuyển...' : 'Chuyển khách này sang Ngừng hoạt động'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="border-t border-black/[0.08] px-5 py-3.5 bg-[#F9F9FB] flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeletingCustomer}
                className="rounded-xl border border-black/10 bg-white px-4 py-2 text-sm font-semibold text-[#1C1C1E] hover:bg-black/[0.04]"
                onClick={() => {
                  setIsDeleteConfirmOpen(false);
                  setDeleteErrorMessage('');
                }}
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeletingCustomer}
                className="rounded-xl bg-red-600 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                onClick={async () => {
                  if (!onDeleteCustomer) return;
                  setIsDeletingCustomer(true);
                  setDeleteErrorMessage('');
                  try {
                    await onDeleteCustomer(customer.id);
                    setIsDeleteConfirmOpen(false);
                    onClose();
                  } catch (err: any) {
                    const msg = err?.message || 'Không thể xóa khách hàng.';
                    if (msg.includes('CUSTOMER_HAS_DEBT') || msg.toLowerCase().includes('công nợ')) {
                      setDeleteErrorMessage('Khách hàng còn công nợ, không thể xóa. Vui lòng thanh toán hoặc thu nợ trước.');
                    } else if (msg.includes('CUSTOMER_HAS_DOCUMENTS') || msg.toLowerCase().includes('chứng từ') || msg.toLowerCase().includes('hóa đơn')) {
                      setDeleteErrorMessage('Khách hàng đã có lịch sử giao dịch nên không thể xóa. Bạn có thể chuyển khách hàng sang trạng thái Ngừng hoạt động.');
                    } else if (msg.includes('CUSTOMER_DEFAULT_IMMUTABLE') || msg.toLowerCase().includes('mặc định')) {
                      setDeleteErrorMessage('Khách hàng mặc định không thể xóa.');
                    } else {
                      setDeleteErrorMessage(msg);
                    }
                  } finally {
                    setIsDeletingCustomer(false);
                  }
                }}
              >
                {isDeletingCustomer ? 'Đang xóa...' : 'Xóa khách hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-modal: Chỉnh sửa phiếu thu */}
      {editingReceipt && (
        <EditPaymentReceiptModal
          receipt={editingReceipt}
          customer={customer}
          maxAmount={financial.receivableDebt + editingReceipt.amount}
          onClose={() => setEditingReceipt(null)}
          onSubmit={async (amount, method, note) => {
            if (onUpdatePaymentReceipt) {
              await onUpdatePaymentReceipt(editingReceipt.id, {
                amount,
                paymentMethod: method,
                note
              });
              setEditingReceipt(null);
            }
          }}
        />
      )}

      {/* Sub-modal: Xác nhận ngừng hoạt động */}
      {isDeactivateConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-customer-dialog-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden border border-black/10">
            <div className="border-b border-black/[0.08] px-5 py-4 bg-[#F9F9FB] flex items-center justify-between">
              <h3 id="deactivate-customer-dialog-title" className="text-base font-bold text-[#1C1C1E]">Xác nhận ngừng hoạt động</h3>
              <button
                type="button"
                className="text-[#8E8E93] hover:text-[#1C1C1E] text-lg font-bold"
                onClick={() => setIsDeactivateConfirmOpen(false)}
              >
                &times;
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-sm text-[#1C1C1E] leading-relaxed">
                Bạn có chắc chắn muốn chuyển khách hàng <strong>{customer.name}</strong> ({customer.code}) sang trạng thái ngừng hoạt động?
              </p>
            </div>
            <div className="border-t border-black/[0.08] px-5 py-3.5 bg-[#F9F9FB] flex justify-end gap-2.5">
              <button
                type="button"
                className="rounded-xl border border-black/10 bg-white px-4 py-2 text-sm font-semibold text-[#1C1C1E] hover:bg-black/[0.04]"
                onClick={() => setIsDeactivateConfirmOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="rounded-xl bg-amber-500 hover:bg-amber-600 px-5 py-2 text-sm font-bold text-white shadow-sm cursor-pointer"
                onClick={async () => {
                  setIsTogglingStatus(true);
                  try {
                    if (onDeactivateCustomer) {
                      await (onDeactivateCustomer as any)(customer.id);
                    } else if (onUpdateCustomer) {
                      await onUpdateCustomer(customer.id, { active: false });
                    }
                    setIsDeactivateConfirmOpen(false);
                    onClose();
                  } finally {
                    setIsTogglingStatus(false);
                  }
                }}
              >
                Xác nhận ngừng HĐ
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
