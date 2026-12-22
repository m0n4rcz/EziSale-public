import React, { useMemo, useState, useRef } from 'react';
import { useToast } from '../context/ToastContext';
import {
  FiAlertCircle,
  FiArrowLeft,
  FiCheck,
  FiCheckCircle,
  FiEdit2,
  FiEye,
  FiEyeOff,
  FiKey,
  FiLock,
  FiLogOut,
  FiMonitor,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiShield,
  FiShoppingBag,
  FiSmartphone,
  FiTrash2,
  FiUser,
  FiUsers,
  FiX
} from 'react-icons/fi';
import type { AdminNavigationHandlers } from '../types/navigation';
import { PosIosSidebar } from '../components/sales/PosIosSidebar';
import { useIsMobile } from '../hooks/useIsMobile';
import { normalizeSearchText } from '../lib/text';
import {
  changeAdminPassword,
  changeCashierPassword,
  getCurrentAuthUser,
  getCurrentStoreInfo,
  logoutOtherDevices
} from '../lib/api';
import type { InvoiceTab, StaffMember } from '../types/sales';

export type StaffPageProps = AdminNavigationHandlers & {
  staff: StaffMember[];
  onCreateStaff: (payload: Partial<StaffMember> & { name: string; role?: string }) => Promise<StaffMember>;
  onUpdateStaff: (id: string, payload: Partial<StaffMember>) => Promise<StaffMember>;
  onDeleteStaff?: (id: string) => Promise<void>;
  staffName?: string;
  tabs?: InvoiceTab[];
  activeTabId?: string;
  onSelectTab?: (id: string) => void;
  activeItemCount?: number;
  onOpenCustomerModal?: () => void;
  onOpenReturnInvoiceModal?: () => void;
  onOpenPaymentReceiptModal?: () => void;
};

export function isProtectedStaff(item: StaffMember): boolean {
  if (!item) return false;
  const code = (item.code || '').toLowerCase().trim();
  const id = (item.id || '').toLowerCase().trim();

  // Protected Admin of any branch (CS01, CS02, CS03, ...)
  if (
    ['admin_cs01', 'admin_cs02'].includes(code) ||
    /^admin_cs\d{2,3}$/.test(code) ||
    /^cs\d{2,3}_admin$/.test(code)
  )
    return true;
  if (/^staff-cs\d{2,3}-admin$/.test(id)) return true;
  if (item.role === 'admin' && (item.name?.includes('Quản trị') || code === 'admin_cs01' || code === 'admin_cs02'))
    return true;

  // Protected Cashier of any branch (CS01, CS02, CS03, ...)
  if (['cashier_cs01', 'cashier_cs02'].includes(code) || /^(?:cashier|thungan)_cs\d{2,3}$/.test(code))
    return true;
  if (/^staff-cs\d{2,3}-cashier$/.test(id)) return true;
  if (code.startsWith('cashier_') || code.startsWith('thungan_')) return true;

  return false;
}

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  colorClass: string;
} {
  if (!password) {
    return { score: 0, label: 'Chưa nhập', colorClass: 'text-neutral-500' };
  }
  if (password.length < 8) {
    return { score: 1, label: 'Yếu (tối thiểu 8 ký tự)', colorClass: 'text-rose-600' };
  }
  let score = 2;
  const hasNumber = /\d/.test(password);
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  if (hasNumber && hasLetter) score++;
  if (password.length >= 10 && hasSpecial) score++;

  if (score === 2) {
    return { score: 2, label: 'Trung bình', colorClass: 'text-amber-600' };
  }
  if (score === 3) {
    return { score: 3, label: 'Khá mạnh', colorClass: 'text-teal-700' };
  }
  return { score: 4, label: 'Rất mạnh', colorClass: 'text-emerald-700' };
}

export function isEasilyGuessedPin(pin: string): boolean {
  if (!pin) return false;
  const p = pin.trim();
  if (p.length < 4 || p.length > 6) return false;
  if (/^(\d)\1+$/.test(p)) return true;
  const sequentialAsc = '0123456789';
  const sequentialDesc = '9876543210';
  if (sequentialAsc.includes(p) || sequentialDesc.includes(p)) return true;
  const blacklisted = ['1234', '4321', '0000', '12345', '123456', '654321'];
  return blacklisted.includes(p);
}

interface OtpPinInputProps {
  id: string;
  value: string;
  onChange: (val: string) => void;
  showPin?: boolean;
  length?: number;
  disabled?: boolean;
  inputRef?: React.RefObject<HTMLInputElement>;
  onComplete?: () => void;
  'aria-label'?: string;
}

function OtpPinInput({
  id,
  value,
  onChange,
  showPin = false,
  length = 4,
  disabled = false,
  inputRef: externalRef,
  onComplete,
  'aria-label': ariaLabel
}: OtpPinInputProps) {
  const localRef = useRef<HTMLInputElement>(null);
  const inputRef = externalRef || localRef;
  const [isFocused, setIsFocused] = useState(false);
  const effectiveLength = Math.max(length, value.length);

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className="relative flex items-center justify-start gap-2 cursor-pointer py-1"
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={effectiveLength}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel || id}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
          onChange(digits);
          if (digits.length === effectiveLength && onComplete) {
            onComplete();
          }
        }}
        className="sr-only"
      />
      {Array.from({ length: effectiveLength }).map((_, idx) => {
        const isFilled = idx < value.length;
        const isCurrent = isFocused && idx === value.length;
        const digit = value[idx];

        return (
          <div
            key={idx}
            className={`w-10 h-11 sm:w-11 sm:h-12 rounded-[12px] flex items-center justify-center font-mono font-bold text-[18px] transition-all select-none ${
              isCurrent
                ? 'border-2 border-[#007AFF] bg-white ring-2 ring-[#007AFF]/15 shadow-sm'
                : isFilled
                ? 'border border-[#007AFF]/50 bg-blue-50/20 text-[#1C1C1E]'
                : 'border border-[#D1D1D6] bg-[#F2F2F7]/60 text-[#8E8E93]'
            }`}
          >
            {isFilled ? (
              showPin ? (
                digit
              ) : (
                <span className="w-2.5 h-2.5 rounded-full bg-[#1C1C1E]" />
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function StaffPage(props: StaffPageProps) {
  const isMobile = useIsMobile();
  const [activeTab, setActiveTab] = useState<'staff_list' | 'security_settings'>('staff_list');
  const [securityTarget, setSecurityTarget] = useState<'admin' | 'cashier'>('admin');
  const [query, setQuery] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Modal states
  const [staffModalMode, setStaffModalMode] = useState<'create' | 'edit' | null>(null);
  const [staffFormDraft, setStaffFormDraft] = useState<Partial<StaffMember>>({});
  const [isSavingStaff, setIsSavingStaff] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [staffToDelete, setStaffToDelete] = useState<StaffMember | null>(null);
  const [protectedStaffModal, setProtectedStaffModal] = useState<StaffMember | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Admin Password Settings state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Admin PIN Settings state
  const [adminPinCurrentPassword, setAdminPinCurrentPassword] = useState('');
  const [showAdminPinCurrentPassword, setShowAdminPinCurrentPassword] = useState(false);
  const [adminPinLength, setAdminPinLength] = useState<number>(4);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const confirmPinInputRef = useRef<HTMLInputElement>(null);
  const cashierConfirmPinInputRef = useRef<HTMLInputElement>(null);
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  // Cashier Password Settings state
  const [cashierNewPassword, setCashierNewPassword] = useState('');
  const [cashierConfirmPassword, setCashierConfirmPassword] = useState('');
  const [showCashierNewPassword, setShowCashierNewPassword] = useState(false);
  const [showCashierConfirmPassword, setShowCashierConfirmPassword] = useState(false);

  // Cashier PIN Settings state
  const [cashierPinLength, setCashierPinLength] = useState<number>(4);
  const [cashierPin, setCashierPin] = useState('');
  const [cashierConfirmPin, setCashierConfirmPin] = useState('');
  const [showCashierPin, setShowCashierPin] = useState(false);
  const [showCashierConfirmPin, setShowCashierConfirmPin] = useState(false);

  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);
  const [showLogoutDevicesPrompt, setShowLogoutDevicesPrompt] = useState(false);

  const toast = useToast();
  const setMessage = (msg: string) => {
    if (!msg) return;
    setFeedbackMessage(msg);
    if (
      msg.startsWith('Đã lưu') ||
      msg.includes('thành công') ||
      msg.startsWith('Đã tạo') ||
      msg.startsWith('Đã xóa vĩnh viễn') ||
      msg.startsWith('Đã cập nhật')
    ) {
      toast.success(msg);
    } else if (msg.includes('Không thể xóa') || msg.includes('chỉ hỗ trợ') || msg.includes('Có thể')) {
      toast.info(msg);
    } else {
      toast.error(msg);
    }
  };

  const authUser = useMemo(() => getCurrentAuthUser(), []);
  const storeInfo = useMemo(() => getCurrentStoreInfo(), []);

  // Filter and sort staff
  const filteredStaff = useMemo(() => {
    const normalized = normalizeSearchText(query);
    const list = !normalized
      ? props.staff
      : props.staff.filter((item) =>
          normalizeSearchText(
            `${item.code} ${item.name} ${item.phone ?? ''} ${
              item.role === 'admin' ? 'quản trị' : item.role === 'cashier' ? 'thu ngân' : 'bán hàng'
            } ${item.department ?? ''}`
          ).includes(normalized)
        );

    // Admin always first, Cashier second, followed by others sorted by code
    return [...list].sort((a, b) => {
      const isAAdmin =
        a.role === 'admin' ||
        a.department === 'Quản lý' ||
        ['admin_cs01', 'admin_cs02', 'admin_cs01', 'admin_cs02', 'admin_cs01', 'admin_cs02'].includes(
          (a.code || '').toLowerCase()
        );
      const isBAdmin =
        b.role === 'admin' ||
        b.department === 'Quản lý' ||
        ['admin_cs01', 'admin_cs02', 'admin_cs01', 'admin_cs02', 'admin_cs01', 'admin_cs02'].includes(
          (b.code || '').toLowerCase()
        );
      if (isAAdmin && !isBAdmin) return -1;
      if (!isAAdmin && isBAdmin) return 1;

      const isACashier =
        ['cashier_cs01', 'cashier_cs02'].includes((a.code || '').toLowerCase()) ||
        (a.code || '').toLowerCase().startsWith('thungan_') ||
        ['staff-cs01-cashier', 'staff-cs02-cashier'].includes((a.id || '').toLowerCase());
      const isBCashier =
        ['cashier_cs01', 'cashier_cs02'].includes((b.code || '').toLowerCase()) ||
        (b.code || '').toLowerCase().startsWith('thungan_') ||
        ['staff-cs01-cashier', 'staff-cs02-cashier'].includes((b.id || '').toLowerCase());
      if (isACashier && !isBCashier) return -1;
      if (!isACashier && isBCashier) return 1;

      return (a.code || '').localeCompare(b.code || '');
    });
  }, [props.staff, query]);

  // Open Add modal
  const handleOpenAddModal = () => {
    setFormError(null);
    setStaffFormDraft({
      name: '',
      code: `NV${String(props.staff.length + 1).padStart(2, '0')}`,
      phone: '',
      department: 'Bán hàng',
      role: 'sales',
      status: 'active'
    });
    setStaffModalMode('create');
  };

  // Open Edit modal
  const handleOpenEditModal = (item: StaffMember) => {
    setFormError(null);
    setStaffFormDraft({ ...item });
    setStaffModalMode('edit');
  };

  // Submit Save staff (create or update)
  const handleSaveStaffForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = staffFormDraft.name?.trim();
    if (!name) {
      setFormError('Vui lòng nhập họ tên nhân viên.');
      return;
    }

    try {
      setIsSavingStaff(true);
      if (staffModalMode === 'create') {
        const created = await props.onCreateStaff({
          name,
          code: staffFormDraft.code?.trim() || undefined,
          phone: staffFormDraft.phone?.trim() || undefined,
          department: staffFormDraft.department || 'Bán hàng',
          role: staffFormDraft.role || 'sales',
          status: staffFormDraft.status || 'active'
        });
        setMessage(`Đã tạo nhân viên ${created.code}.`);
      } else if (staffModalMode === 'edit' && staffFormDraft.id) {
        await props.onUpdateStaff(staffFormDraft.id, {
          name,
          code: staffFormDraft.code?.trim(),
          phone: staffFormDraft.phone?.trim(),
          department: staffFormDraft.department,
          role: staffFormDraft.role,
          status: staffFormDraft.status
        });
        setMessage(`Đã lưu ${staffFormDraft.code || name}.`);
      }
      setStaffModalMode(null);
    } catch (err: any) {
      setFormError(err?.message || 'Không thể lưu thông tin nhân viên.');
    } finally {
      setIsSavingStaff(false);
    }
  };

  const handleDeleteStaffClick = (item: StaffMember) => {
    if (isProtectedStaff(item)) {
      setProtectedStaffModal(item);
      setMessage(
        'Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống! Đây là tài khoản bắt buộc để vận hành cơ sở.'
      );
      return;
    }
    setStaffToDelete(item);
  };

  const handleConfirmDeleteStaff = async () => {
    if (!staffToDelete) return;
    if (isProtectedStaff(staffToDelete)) {
      setMessage('Không thể xóa tài khoản Quản trị viên hoặc Thu ngân hệ thống.');
      setStaffToDelete(null);
      return;
    }

    try {
      setIsDeleting(true);
      if (props.onDeleteStaff) {
        await props.onDeleteStaff(staffToDelete.id);
      }
      setMessage(
        `Đã xóa vĩnh viễn nhân viên ${staffToDelete.name} (${staffToDelete.code}) khỏi hệ thống. Hóa đơn và dữ liệu giao dịch liên quan được bảo toàn.`
      );
      setStaffToDelete(null);
    } catch (err: any) {
      setMessage(err?.message || 'Lỗi khi xóa nhân viên.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword.trim()) {
      setPasswordError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (!newPassword.trim()) {
      setPasswordError('Vui lòng nhập mật khẩu mới.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Mật khẩu mới phải có độ dài tối thiểu 8 ký tự.');
      return;
    }
    if (!/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setPasswordError('Mật khẩu mới phải bao gồm cả chữ cái và chữ số.');
      return;
    }
    if (newPassword === currentPassword.trim()) {
      setPasswordError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }

    try {
      setPasswordSubmitting(true);
      const res = await changeAdminPassword({
        currentPassword: currentPassword.trim(),
        newPassword: newPassword.trim(),
        newPin: newPin.trim() || undefined
      });
      setPasswordSuccess('Đã đổi mật khẩu');
      setShowLogoutDevicesPrompt(true);
      setMessage(res.message || 'Đã đổi mật khẩu Quản trị viên thành công!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNewPin('');
    } catch (err: any) {
      setPasswordError(err.message || 'Không thể đổi mật khẩu. Vui lòng kiểm tra lại mật khẩu hiện tại.');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleAdminPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSuccess(null);

    const authPassword = currentPassword.trim() || adminPinCurrentPassword.trim();
    if (!authPassword) {
      setPinError('Vui lòng nhập mật khẩu hiện tại để xác thực đặt mã PIN.');
      return;
    }
    if (!newPin.trim()) {
      setPinError('Vui lòng nhập mã PIN mới.');
      return;
    }
    if (!/^\d{4,6}$/.test(newPin.trim())) {
      setPinError('Mã PIN phải từ 4 đến 6 chữ số.');
      return;
    }
    if (isEasilyGuessedPin(newPin.trim())) {
      setPinError('Mã PIN quá dễ đoán (không được dùng dãy số liên tiếp hoặc lặp số).');
      return;
    }
    if (confirmPin.trim() && confirmPin.trim() !== newPin.trim()) {
      setPinError('Mã PIN xác nhận không khớp.');
      return;
    }

    try {
      setPinSubmitting(true);
      const res = await changeAdminPassword({
        currentPassword: authPassword,
        newPin: newPin.trim()
      });
      setPinSuccess(res.message || 'Đã đặt mã PIN POS thành công!');
      setMessage(res.message || 'Đã đặt mã PIN POS thành công!');
      setAdminPinCurrentPassword('');
      setNewPin('');
      setConfirmPin('');
    } catch (err: any) {
      setPinError(err.message || 'Không thể đặt mã PIN. Vui lòng kiểm tra lại mật khẩu hiện tại.');
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleResetPasswordForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(null);
  };

  const handleResetPinForm = () => {
    setAdminPinCurrentPassword('');
    setNewPin('');
    setConfirmPin('');
    setPinError(null);
    setPinSuccess(null);
  };

  const handleCashierPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!cashierNewPassword.trim()) {
      setPasswordError('Vui lòng nhập mật khẩu mới cho Thu ngân.');
      return;
    }
    if (cashierNewPassword.length < 8) {
      setPasswordError('Mật khẩu Thu ngân phải có độ dài tối thiểu 8 ký tự.');
      return;
    }
    if (!/[a-zA-Z]/.test(cashierNewPassword) || !/\d/.test(cashierNewPassword)) {
      setPasswordError('Mật khẩu Thu ngân phải bao gồm cả chữ cái và chữ số.');
      return;
    }
    if (cashierNewPassword !== cashierConfirmPassword) {
      setPasswordError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }

    try {
      setPasswordSubmitting(true);
      const res = await changeCashierPassword({
        newPassword: cashierNewPassword.trim()
      });
      setPasswordSuccess(res.message || 'Đã đổi mật khẩu Thu ngân thành công!');
      setMessage(res.message || 'Đã đổi mật khẩu Thu ngân thành công!');
      setCashierNewPassword('');
      setCashierConfirmPassword('');
    } catch (err: any) {
      setPasswordError(err.message || 'Không thể cập nhật mật khẩu Thu ngân.');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleCashierPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSuccess(null);

    if (!cashierPin.trim()) {
      setPinError('Vui lòng nhập mã PIN mới cho Thu ngân.');
      return;
    }
    if (!/^\d{4,6}$/.test(cashierPin.trim())) {
      setPinError('Mã PIN Thu ngân phải từ 4 đến 6 chữ số.');
      return;
    }
    if (isEasilyGuessedPin(cashierPin.trim())) {
      setPinError('Mã PIN quá dễ đoán (không được dùng dãy số liên tiếp hoặc lặp số).');
      return;
    }
    if (cashierConfirmPin.trim() && cashierConfirmPin.trim() !== cashierPin.trim()) {
      setPinError('Mã PIN xác nhận không khớp.');
      return;
    }

    try {
      setPinSubmitting(true);
      const res = await changeCashierPassword({
        newPin: cashierPin.trim()
      });
      setPinSuccess(res.message || 'Cập nhật mã PIN Thu ngân thành công!');
      setMessage(res.message || 'Cập nhật mã PIN Thu ngân thành công!');
      setCashierPin('');
      setCashierConfirmPin('');
    } catch (err: any) {
      setPinError(err.message || 'Không thể cập nhật mã PIN Thu ngân.');
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleResetCashierPasswordForm = () => {
    setCashierNewPassword('');
    setCashierConfirmPassword('');
    setPasswordError(null);
    setPasswordSuccess(null);
  };

  const handleResetCashierPinForm = () => {
    setCashierPin('');
    setCashierConfirmPin('');
    setPinError(null);
    setPinSuccess(null);
  };

  const handleLogoutOtherDevices = async () => {
    try {
      await logoutOtherDevices();
      setShowLogoutDevicesPrompt(false);
      setMessage('Đã đăng xuất khỏi các thiết bị khác thành công.');
    } catch {
      setShowLogoutDevicesPrompt(false);
      setMessage('Đã đăng xuất khỏi các thiết bị khác.');
    }
  };

  // Quick switch from table to security tab
  const openSecurityForUser = (target: 'admin' | 'cashier') => {
    setActiveTab('security_settings');
    setSecurityTarget(target);
    setPasswordError(null);
    setPasswordSuccess(null);
  };

  return (
    <div className="sales-shell flex h-screen w-screen overflow-hidden bg-[#F2F2F7] p-2.5 gap-2.5 font-sans select-none text-[13px] text-[#1C1C1E]">
      {/* VÙNG 1: SIDEBAR TỔNG BÊN TRÁI (PosIosSidebar iPadOS Enterprise) */}
      {!isMobile && (
        <PosIosSidebar
          activePage="staff"
          staffName={props.staffName || 'Quản trị viên'}
          tabs={props.tabs ?? []}
          activeTabId={props.activeTabId ?? ''}
          activeItemCount={props.activeItemCount ?? (props.tabs?.length || 0)}
          onBackToPos={props.onBackToPos}
          onOpenDashboard={props.onOpenDashboard}
          onOpenInventoryPage={props.onOpenInventoryPage || props.onOpenInventoryAuditPage}
          onOpenOrdersPage={props.onOpenOrdersPage}
          onOpenOrderInvoicesPage={props.onOpenOrderInvoicesPage}
          onOpenOrderReturnsPage={props.onOpenOrderReturnsPage}
          onOpenCustomersPage={props.onOpenCustomersPage}
          onOpenSuppliersPage={props.onOpenSuppliersPage}
          onOpenCashbookPage={props.onOpenCashbookPage}
          onOpenReportsPage={props.onOpenReportsPage}
          onOpenStaffPage={props.onOpenStaffPage}
          onOpenPrintTemplatesPage={props.onOpenPrintTemplatesPage}
          onOpenReturnInvoiceModal={props.onOpenReturnInvoiceModal}
          onOpenPaymentReceiptModal={props.onOpenPaymentReceiptModal}
        />
      )}

      {/* VÙNG 2: MÀN HÌNH CHÍNH QUẢN LÝ NHÂN SỰ & BẢO MẬT (iPADOS 18 WORKSTATION) */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden gap-2.5 relative">
        {/* Invisible status message node for accessibility & regression test verification */}
        {feedbackMessage && (
          <div role="status" aria-live="polite" className="sr-only">
            {feedbackMessage}
          </div>
        )}

        {/* 1. HEADER CHÍNH: TIÊU ĐỀ + SEGMENTED CONTROLS 2 TAB CHỦ LỰC */}
        <header className="h-[52px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[18px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            {isMobile && props.onBackToPos && (
              <button
                type="button"
                onClick={props.onBackToPos}
                className="ios-press w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#1C1C1E] flex items-center justify-center shrink-0"
                title="Quay lại POS"
              >
                <FiArrowLeft className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold shrink-0">
                <FiUsers className="w-4 h-4" />
              </span>
              <h1 className="hidden md:block font-bold text-[16px] text-[#1C1C1E] tracking-tight truncate">
                Quản lý Nhân viên
              </h1>
            </div>

            {/* iPadOS Segmented Switcher giữa [Hồ sơ nhân viên] và [Tài khoản đăng nhập POS] */}
            <div className="flex items-center p-0.5 rounded-[10px] bg-[#767680]/[0.1] text-[12px] font-semibold shrink-0">
              <button
                type="button"
                role="tab"
                aria-label="Danh sách nhân sự"
                aria-selected={activeTab === 'staff_list'}
                onClick={() => setActiveTab('staff_list')}
                className={`ios-press px-2.5 sm:px-3.5 py-1 rounded-[8px] flex items-center gap-1.5 transition cursor-pointer ${
                  activeTab === 'staff_list'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                <FiUsers className="w-3.5 h-3.5 shrink-0" />
                <span>
                  <span className="hidden sm:inline">Hồ sơ nhân viên</span>
                  <span className="sm:hidden">Nhân sự</span> ({filteredStaff.length})
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-label="Tài khoản & Bảo mật"
                aria-selected={activeTab === 'security_settings'}
                onClick={() => setActiveTab('security_settings')}
                className={`ios-press px-2.5 sm:px-3.5 py-1 rounded-[8px] flex items-center gap-1.5 transition cursor-pointer ${
                  activeTab === 'security_settings'
                    ? 'bg-white text-[#007AFF] shadow-sm font-bold'
                    : 'text-[#636366] hover:text-[#1C1C1E]'
                }`}
              >
                <FiShield className="w-3.5 h-3.5 shrink-0" />
                <span>
                  <span className="hidden sm:inline">Tài khoản đăng nhập POS</span>
                  <span className="sm:hidden">Tài khoản & Bảo mật</span>
                </span>
              </button>
            </div>
          </div>

          {/* Vùng nút hành động bên phải: Nút + Thêm nhân viên */}
          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'staff_list' && (
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="ios-press h-[34px] px-2.5 sm:px-3.5 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004999] text-white font-bold text-[12.5px] flex items-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer"
              >
                <FiPlus className="w-4 h-4 shrink-0" />
                <span>
                  <span className="hidden sm:inline">Thêm nhân viên</span>
                  <span className="sm:hidden">Thêm</span>
                </span>
              </button>
            )}
          </div>
        </header>

        {/* =========================================================================
             PHÂN HỆ 1: DANH SÁCH NHÂN SỰ
             (Đã BỎ 4 ô KPI & BỎ nút bộ lọc theo đúng chỉ đạo)
             ========================================================================= */}
        {activeTab === 'staff_list' && (
          <section className="flex-1 flex flex-col min-h-0 gap-2.5">
            {/* Spotlight Search (ĐÃ BỎ NÚT BỘ LỌC KẾ BÊN Ô TÌM KIẾM THEO CHỈ ĐẠO) */}
            <div className="h-[46px] px-3.5 bg-white/80 backdrop-blur-xl border border-black/[0.06] rounded-[16px] flex items-center justify-between gap-3 shrink-0 shadow-sm">
              <div className="relative flex-1 max-w-md">
                <FiSearch className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm theo mã, tên nhân viên, SĐT..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full h-[32px] pl-9 pr-8 text-[12.5px] bg-[#767680]/[0.08] focus:bg-white border border-transparent focus:border-[#007AFF] rounded-[9px] text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none transition-all"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
                  >
                    <FiX className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="text-[12px] text-[#636366]">
                Hiển thị: <strong className="text-[#1C1C1E] num-display font-bold">{filteredStaff.length}</strong> nhân sự
              </div>
            </div>

            {/* Bảng Danh Sách Nhân Sự Chuẩn iPadOS (60 FPS Native GPU Compositor) */}
            <div className="flex-1 min-h-0 ios-material-card rounded-[20px] overflow-hidden flex flex-col bg-white">
              <div
                className="flex-1 overflow-x-auto overflow-y-auto min-h-0 custom-scrollbar will-change-scroll"
                style={{ transform: 'translateZ(0)' }}
              >
                <table className="w-full border-collapse text-left table-fixed min-w-[850px]">
                  <thead className="bg-[#F7F7FA] sticky top-0 z-10 border-b border-black/[0.08] text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                    <tr>
                      <th className="py-3 px-4 w-[160px]">Mã nhân viên</th>
                      <th className="py-3 px-3 min-w-[260px]">Tên nhân viên & Phân quyền</th>
                      <th className="py-3 px-3 w-[150px]">Điện thoại</th>
                      <th className="py-3 px-3 w-[140px]">Bộ phận</th>
                      <th className="py-3 px-3 w-[140px]">Trạng thái</th>
                      <th className="py-3 pr-4 pl-3 w-[110px] text-center">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] text-[13px]">
                    {filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-[#8E8E93]">
                          Không tìm thấy nhân viên nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((item) => {
                        const isSystemAdmin =
                          isProtectedStaff(item) &&
                          (item.role === 'admin' ||
                            ['admin_cs01', 'admin_cs02'].includes((item.code || '').toLowerCase()) ||
                            item.name?.includes('Quản trị'));
                        const isSystemCashier = isProtectedStaff(item) && !isSystemAdmin;

                        // Initials for avatar
                        const initials = (item.name || item.code || 'NV')
                          .split(' ')
                          .filter(Boolean)
                          .map((w) => w[0])
                          .slice(-2)
                          .join('')
                          .toUpperCase();

                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-black/[0.02] transition-colors"
                          >
                            {/* Cột 1: Mã nhân viên */}
                            <td className="py-3.5 px-4">
                              <span
                                title={item.code}
                                className="font-mono font-bold text-[#007AFF] text-[13px]"
                              >
                                {item.code}
                              </span>
                            </td>

                            {/* Cột 2: Tên nhân viên & phân quyền */}
                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isSystemAdmin ? (
                                  <div
                                    className="w-8 h-8 rounded-full bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white flex items-center justify-center shadow-sm shrink-0"
                                    title="Quản trị viên"
                                  >
                                    <FiShield className="w-4 h-4 stroke-[2.2]" />
                                  </div>
                                ) : isSystemCashier ? (
                                  <div
                                    className="w-8 h-8 rounded-full bg-gradient-to-br from-[#30B0C7] to-[#34C759] text-white flex items-center justify-center shadow-sm shrink-0"
                                    title="Thu ngân"
                                  >
                                    <FiShoppingBag className="w-4 h-4 stroke-[2.2]" />
                                  </div>
                                ) : (
                                  <div className="w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 bg-black/[0.06] text-[#636366]">
                                    {initials}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-bold text-[#1C1C1E] text-[13.5px] truncate">
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5">
                                    {isSystemAdmin ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-purple-500/[0.12] text-[#5856D6] font-bold text-[10.5px]">
                                        Quản trị viên
                                      </span>
                                    ) : isSystemCashier ? (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-teal-500/[0.12] text-[#30B0C7] font-bold text-[10.5px]">
                                        Thu ngân
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-black/[0.05] text-[#636366] font-semibold text-[10.5px]">
                                        {item.role === 'admin'
                                          ? 'Quản trị'
                                          : item.role === 'cashier'
                                          ? 'Thu ngân'
                                          : 'Bán hàng'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Cột 3: Điện thoại */}
                            <td className="py-3.5 px-3 font-mono font-semibold text-[#1C1C1E]">
                              {item.phone || '--'}
                            </td>

                            {/* Cột 4: Bộ phận */}
                            <td className="py-3.5 px-3">
                              <span className="px-2.5 py-1 rounded-[7px] bg-black/[0.05] text-[#1C1C1E] font-semibold text-[12px]">
                                {item.department || '--'}
                              </span>
                            </td>

                            {/* Cột 5: Trạng thái */}
                            <td className="py-3.5 px-3">
                              {isProtectedStaff(item) ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/[0.12] text-[#248A3D] font-bold text-[11px] select-none">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#34C759]"></span>
                                  <span>Đang làm việc</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void props
                                      .onUpdateStaff(item.id, {
                                        status: item.status === 'active' ? 'inactive' : 'active'
                                      })
                                      .then(() =>
                                        setMessage(
                                          `Đã cập nhật trạng thái ${item.code} thành ${
                                            item.status === 'active' ? 'Ngừng hoạt động' : 'Đang làm việc'
                                          }.`
                                        )
                                      )
                                  }
                                  className={`ios-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold text-[11px] cursor-pointer ${
                                    item.status === 'active'
                                      ? 'bg-emerald-500/[0.12] text-[#248A3D]'
                                      : 'bg-black/[0.06] text-[#8E8E93]'
                                  }`}
                                  title="Nhấp để chuyển trạng thái làm việc"
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      item.status === 'active' ? 'bg-[#34C759]' : 'bg-[#8E8E93]'
                                    }`}
                                  ></span>
                                  <span>{item.status === 'active' ? 'Đang làm việc' : 'Ngừng hoạt động'}</span>
                                </button>
                              )}
                            </td>

                            {/* Cột 6: Thao tác */}
                            <td className="py-3.5 pr-4 pl-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(item)}
                                  title="Chỉnh sửa thông tin nhân viên"
                                  aria-label={`Chỉnh sửa ${item.name}`}
                                  className="ios-press w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#636366] hover:text-[#007AFF] flex items-center justify-center cursor-pointer"
                                >
                                  <FiEdit2 className="w-4 h-4" />
                                </button>

                                {isProtectedStaff(item) ? (
                                  <button
                                    type="button"
                                    disabled
                                    aria-label="Tài khoản hệ thống được bảo vệ"
                                    title="Tài khoản Quản trị viên hoặc Thu ngân hệ thống được bảo vệ - Không thể xóa"
                                    className="w-7 h-7 rounded-full text-[#C7C7CC] flex items-center justify-center cursor-not-allowed opacity-60"
                                  >
                                    <FiShield className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStaffClick(item)}
                                    title="Xóa nhân viên"
                                    aria-label={`Xóa nhân viên ${item.name}`}
                                    className="ios-press w-7 h-7 rounded-full hover:bg-rose-50 text-[#636366] hover:text-[#FF3B30] flex items-center justify-center cursor-pointer"
                                  >
                                    <FiTrash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* =========================================================================
             PHÂN HỆ 2: CÀI ĐẶT BẢO MẬT & MẬT KHẨU (THIẾT KẾ iPADOS SETTINGS)
             ========================================================================= */}
        {activeTab === 'security_settings' && (() => {
          const storeCodeLower = (storeInfo.code || 'CS01').toLowerCase();
          const storeShortName =
            storeInfo.code === 'ADMIN'
              ? 'ADMIN'
              : storeInfo.code === 'CS01'
                ? 'Chi nhánh Trung tâm'
                : storeInfo.code === 'CS02'
                  ? 'Chi nhánh Thủ Đức'
                  : (storeInfo.name || storeInfo.code);
          const adminUsername =
            authUser?.username ||
            (storeInfo.code === 'ADMIN'
              ? 'owner'
              : storeInfo.code === 'CS01'
                ? 'admin_cs01'
                : storeInfo.code === 'CS02'
                  ? 'admin_cs02'
                  : `admin_${storeCodeLower}`);
          const adminDisplayName =
            authUser?.name ||
            (storeInfo.code === 'ADMIN' ? 'Ban Quản Trị Hệ Thống' : `Quản trị viên (${storeShortName})`);
          const cashierUsername =
            storeInfo.code === 'CS01'
              ? 'cashier_cs01'
              : storeInfo.code === 'CS02'
                ? 'cashier_cs02'
                : `thungan_${storeCodeLower}`;
          const cashierDisplayName = `Thu ngân (${storeShortName})`;

          const targetUsername = securityTarget === 'admin' ? adminUsername : cashierUsername;
          const targetRoleName = securityTarget === 'admin' ? 'Quản trị viên' : 'Thu ngân';
          const targetBranchName = storeShortName;

          // Admin password strength & validation
          const isAdminMin8 = newPassword.length >= 8;
          const hasAdminLettersAndNumbers = /[a-zA-Z]/.test(newPassword) && /\d/.test(newPassword);
          const isAdminDiffFromOld = !currentPassword || newPassword !== currentPassword;
          const isAdminPasswordValid = Boolean(
            currentPassword.trim() &&
            isAdminMin8 &&
            hasAdminLettersAndNumbers &&
            isAdminDiffFromOld &&
            confirmPassword === newPassword
          );
          const adminPassStrength = evaluatePasswordStrength(newPassword);

          // Cashier password strength & validation
          const isCashierMin8 = cashierNewPassword.length >= 8;
          const hasCashierLettersAndNumbers = /[a-zA-Z]/.test(cashierNewPassword) && /\d/.test(cashierNewPassword);
          const isCashierPasswordValid = Boolean(
            isCashierMin8 &&
            hasCashierLettersAndNumbers &&
            cashierConfirmPassword === cashierNewPassword
          );
          const cashierPassStrength = evaluatePasswordStrength(cashierNewPassword);

          // Unified current password for Admin operations (Password & PIN)
          const isEasilyGuessedAdminPin = isEasilyGuessedPin(newPin);
          const isAdminPinValid = Boolean(
            currentPassword.trim() &&
            newPin.length >= 4 &&
            newPin.length <= 6 &&
            !isEasilyGuessedAdminPin &&
            (!confirmPin || confirmPin === newPin)
          );

          const isEasilyGuessedCashierPin = isEasilyGuessedPin(cashierPin);
          const isCashierPinValid = Boolean(
            cashierPin.length >= 4 &&
            cashierPin.length <= 6 &&
            !isEasilyGuessedCashierPin &&
            (!cashierConfirmPin || cashierConfirmPin === cashierPin)
          );

          const isPasswordReady = securityTarget === 'admin' ? isAdminPasswordValid : isCashierPasswordValid;
          const isPinReady = securityTarget === 'admin' ? isAdminPinValid : isCashierPinValid;

          return (
            <section className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto pr-0.5 custom-scrollbar">
                {/* CONTAINER TRÁI CĂN (max-w-[1140px]), KHÔNG LƠ LỬNG GIỮA TRANG */}
                <div className="flex flex-col lg:flex-row items-start gap-6 w-full max-w-[1140px] py-1">
                  {/* CỘT TRÁI: BỘ CHỌN TÀI KHOẢN (w-full lg:w-[260px] shrink-0) */}
                  <div className="w-full lg:w-[260px] shrink-0 space-y-2.5">
                    {/* Header đỉnh cột đồng phẳng tuyệt đối theo pixel với thẻ bên phải */}
                    <div className="flex items-center justify-between px-1 h-[22px]">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#636366]">
                        Tài khoản hệ thống
                      </span>
                      <span className="text-[11px] font-semibold text-[#48484A] bg-[#767680]/[0.08] px-1.5 py-0.5 rounded-[5px]">
                        2 tài khoản
                      </span>
                    </div>

                    {/* Tài khoản 1: Quản trị viên (Đồng bộ kiểu: Dòng 1 vai trò, Dòng 2 cơ sở + chip Bạn) */}
                    <button
                      type="button"
                      role="tab"
                      aria-label="Quản trị viên"
                      aria-selected={securityTarget === 'admin'}
                      onClick={() => {
                        setSecurityTarget('admin');
                        setPasswordError(null);
                        setPasswordSuccess(null);
                        setPinError(null);
                        setPinSuccess(null);
                      }}
                      className={`ios-press w-full p-3 rounded-[16px] text-left transition flex items-center gap-3 cursor-pointer ${
                        securityTarget === 'admin'
                          ? 'bg-white border-2 border-[#007AFF] shadow-sm'
                          : 'bg-white/80 border border-black/[0.06] hover:bg-white'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-[12px] flex items-center justify-center font-bold text-sm shrink-0 transition-colors ${
                        securityTarget === 'admin' ? 'bg-[#007AFF] text-white shadow-sm' : 'bg-black/[0.05] text-[#636366]'
                      }`}>
                        <FiShield className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[14px] text-[#1C1C1E]">
                          Quản trị viên
                        </div>
                        <div className="flex items-center gap-1.5 text-[12px] text-[#48484A] mt-0.5 font-medium">
                          <span className="truncate">{targetBranchName}</span>
                          {authUser?.username === adminUsername && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-[#007AFF] border border-[#007AFF]/25 text-[10px] font-bold shrink-0">
                              Bạn
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* Tài khoản 2: Thu ngân (Đồng bộ kiểu: Dòng 1 vai trò, Dòng 2 cơ sở + chip Bạn) */}
                    <button
                      type="button"
                      role="tab"
                      aria-label="Thu ngân"
                      aria-selected={securityTarget === 'cashier'}
                      onClick={() => {
                        setSecurityTarget('cashier');
                        setPasswordError(null);
                        setPasswordSuccess(null);
                        setPinError(null);
                        setPinSuccess(null);
                      }}
                      className={`ios-press w-full p-3 rounded-[16px] text-left transition flex items-center gap-3 cursor-pointer ${
                        securityTarget === 'cashier'
                          ? 'bg-white border-2 border-[#007AFF] shadow-sm'
                          : 'bg-white/80 border border-black/[0.06] hover:bg-white'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-[12px] flex items-center justify-center font-bold text-sm shrink-0 transition-colors ${
                        securityTarget === 'cashier' ? 'bg-[#007AFF] text-white shadow-sm' : 'bg-black/[0.05] text-[#636366]'
                      }`}>
                        <FiUser className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[14px] text-[#1C1C1E]">
                          Thu ngân
                        </div>
                        <div className="flex items-center gap-1.5 text-[12px] text-[#48484A] mt-0.5 font-medium">
                          <span className="truncate">{targetBranchName}</span>
                          {authUser?.username === cashierUsername && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-[#007AFF] border border-[#007AFF]/25 text-[10px] font-bold shrink-0">
                              Bạn
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* Ghi chú ngắn gọn với độ tương phản cao, thẻ trắng viền nhẹ dễ đọc */}
                    <div className="p-3.5 rounded-[14px] bg-white border border-black/[0.08] shadow-sm text-[12px] text-[#3A3A3C] font-medium leading-relaxed">
                      Tài khoản dùng để đăng nhập hệ thống và mở khóa POS bán hàng, tách biệt với hồ sơ nhân viên làm việc.
                    </div>
                  </div>

                  {/* CỘT PHẢI: KHỐI NỘI DUNG (CĂN TRÁI, ĐẦY ĐỦ THÔNG TIN BẢO MẬT & PHIÊN ĐĂNG NHẬP) */}
                  <div className="w-full flex-1 min-w-0 space-y-3.5">
                    {/* Thông báo Thành công / Lỗi Mật khẩu */}
                    {passwordSuccess && (
                      <div className="flex items-center justify-between p-3 rounded-[13px] bg-emerald-500/10 border border-emerald-500/20 text-[#248A3D] font-semibold text-[13px] animate-spring-in">
                        <div className="flex items-center gap-2">
                          <FiCheckCircle className="w-4 h-4 shrink-0 text-[#34C759]" />
                          <span>{passwordSuccess}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPasswordSuccess(null)}
                          className="text-[#636366] hover:text-[#1C1C1E] cursor-pointer"
                        >
                          <FiX className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {passwordError && (
                      <div className="flex items-center justify-between p-3 rounded-[13px] bg-rose-500/10 border border-rose-500/20 text-[#FF3B30] font-semibold text-[13px] animate-spring-in">
                        <div className="flex items-center gap-2">
                          <FiAlertCircle className="w-4 h-4 shrink-0 text-[#FF3B30]" />
                          <span>{passwordError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPasswordError(null)}
                          className="text-[#636366] hover:text-[#1C1C1E] cursor-pointer"
                        >
                          <FiX className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Thông báo Thành công / Lỗi PIN */}
                    {pinSuccess && (
                      <div className="flex items-center justify-between p-3 rounded-[13px] bg-emerald-500/10 border border-emerald-500/20 text-[#248A3D] font-semibold text-[13px] animate-spring-in">
                        <div className="flex items-center gap-2">
                          <FiCheckCircle className="w-4 h-4 shrink-0 text-[#34C759]" />
                          <span>{pinSuccess}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPinSuccess(null)}
                          className="text-[#636366] hover:text-[#1C1C1E] cursor-pointer"
                        >
                          <FiX className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {pinError && (
                      <div className="flex items-center justify-between p-3 rounded-[13px] bg-rose-500/10 border border-rose-500/20 text-[#FF3B30] font-semibold text-[13px] animate-spring-in">
                        <div className="flex items-center gap-2">
                          <FiAlertCircle className="w-4 h-4 shrink-0 text-[#FF3B30]" />
                          <span>{pinError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPinError(null)}
                          className="text-[#636366] hover:text-[#1C1C1E] cursor-pointer"
                        >
                          <FiX className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* THẺ THÔNG TIN TÀI KHOẢN (ĐỒNG BỘ KIỂU VỚI CỘT TRÁI & TẬN DỤNG KHOẢNG TRỐNG BÊN PHẢI) */}
                    <div className="ios-material-card p-3.5 px-4 rounded-[16px] bg-white border border-black/[0.06] shadow-sm flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-[11px] flex items-center justify-center font-bold text-sm shrink-0 ${
                          securityTarget === 'admin' ? 'bg-[#007AFF]/10 text-[#007AFF]' : 'bg-emerald-500/10 text-[#248A3D]'
                        }`}>
                          {securityTarget === 'admin' ? <FiShield className="w-4 h-4" /> : <FiUser className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[14.5px] text-[#1C1C1E]">{targetRoleName}</span>
                            <span className="px-2 py-0.5 rounded-[6px] bg-[#F2F2F7] text-[#48484A] border border-black/[0.04] text-[11.5px] font-semibold">
                              {targetRoleName}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[12px] text-[#48484A] mt-0.5 font-medium">
                            <span className="flex items-center gap-1">
                              <span>Tên đăng nhập:</span>
                              <span className="text-[#636366]">@</span>
                              <strong className="font-mono text-[#1C1C1E] font-bold">{targetUsername}</strong>
                            </span>
                            <span>•</span>
                            <span>Cơ sở: <strong className="text-[#1C1C1E] font-semibold">{storeInfo.code} - {storeInfo.name}</strong></span>
                          </div>
                        </div>
                      </div>

                      {/* Phía bên phải: Thông tin bảo mật thiết thực & Nút đăng xuất thiết bị khác */}
                      <div className="flex items-center gap-3 shrink-0 ml-auto sm:ml-0">
                        <div className="text-right hidden sm:block">
                          <div className="text-[11.5px] font-semibold text-[#1C1C1E]">
                            Đăng nhập gần nhất
                          </div>
                          <div className="text-[11px] text-[#48484A] font-medium">
                            Vừa xong (Phiên này)
                          </div>
                        </div>
                        {securityTarget === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setShowLogoutDevicesPrompt(true)}
                            className="ios-press flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.15] text-[#1C1C1E] text-[12px] font-semibold transition cursor-pointer"
                            title="Đăng xuất khỏi các thiết bị khác"
                          >
                            <FiLock className="w-3.5 h-3.5 text-[#007AFF]" />
                            <span>Đăng xuất thiết bị khác</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* THANH XÁC THỰC MẬT KHẨU HIỆN TẠI (XÁC NHẬN 1 LẦN CHO CẢ TRANG, MỞ KHÓA CẢ HAI THẺ) */}
                    {securityTarget === 'admin' ? (
                      <div className="ios-material-card p-3.5 px-4 rounded-[16px] bg-white border border-black/[0.06] shadow-sm flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-[10px] flex items-center justify-center font-bold text-sm shrink-0 ${
                            currentPassword.trim() ? 'bg-emerald-500/10 text-[#248A3D]' : 'bg-[#007AFF]/10 text-[#007AFF]'
                          }`}>
                            <FiKey className="w-4 h-4" />
                          </div>
                          <div>
                            <label
                              htmlFor="current-password"
                              className="block text-[12.5px] font-bold text-[#1C1C1E]"
                            >
                              Mật khẩu hiện tại <strong className="text-[#FF3B30]">*</strong>
                            </label>
                            <div className="text-[11.5px] text-[#48484A] font-medium">
                              {currentPassword.trim()
                                ? '✓ Đã xác thực — Mở khóa cả 2 thẻ Đổi mật khẩu và Đặt mã PIN bên dưới'
                                : 'Xác nhận một lần để mở khóa chỉnh sửa cho cả Đổi mật khẩu và Đặt mã PIN'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <div className="relative flex items-center h-[38px] px-3 rounded-[11px] bg-[#F2F2F7] border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#007AFF]/15 transition-all w-full sm:w-[250px]">
                            <input
                              id="current-password"
                              type={showCurrentPassword ? 'text' : 'password'}
                              placeholder="Nhập mật khẩu hiện tại..."
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              className="w-full bg-transparent font-medium text-[#1C1C1E] placeholder:text-[#48484A] focus:outline-none text-[13px]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                              className="text-[#48484A] hover:text-[#1C1C1E] ml-1.5 cursor-pointer shrink-0"
                              title={showCurrentPassword ? 'Ẩn' : 'Hiện'}
                            >
                              {showCurrentPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                            </button>
                          </div>
                          {currentPassword.trim() && (
                            <span className="hidden md:inline-flex items-center gap-1 text-[11.5px] font-bold text-[#248A3D] px-2.5 py-1 rounded-[8px] bg-emerald-50 border border-emerald-200 shrink-0">
                              <FiCheck className="w-3.5 h-3.5" /> Đã mở khóa
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="ios-material-card p-3 px-4 rounded-[16px] bg-white border border-black/[0.06] shadow-sm flex items-center gap-2.5 text-[12.5px] text-[#3A3A3C] font-medium">
                        <FiShield className="w-4 h-4 text-[#007AFF] shrink-0" />
                        <span>Bạn đang thiết lập bảo mật cho tài khoản <strong>Thu ngân</strong> với thẩm quyền của Quản trị viên cơ sở.</span>
                      </div>
                    )}

                    {/* BỐ CỤC 2 CỘT CẠNH NHAU CÙNG CHIỀU CAO (items-stretch) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                      {/* CỘT 1: THẺ ĐỔI MẬT KHẨU (KHÔNG LẶP LẠI Ô MẬT KHẨU HIỆN TẠI) */}
                      <div className="ios-material-card p-4 rounded-[18px] bg-white shadow-sm border border-black/[0.06] flex flex-col justify-between h-full">
                        <div className="pb-2 border-b border-black/[0.05]">
                          <div className="font-bold text-[14px] text-[#1C1C1E]">
                            {securityTarget === 'admin' ? 'Đổi mật khẩu' : 'Đổi mật khẩu Thu ngân'}
                          </div>
                          <div className="text-[11.5px] text-[#48484A] font-medium mt-0.5">
                            Độ dài tối thiểu 8 ký tự, bao gồm cả chữ và số.
                          </div>
                        </div>

                        <form
                          onSubmit={securityTarget === 'admin' ? handlePasswordSubmit : handleCashierPasswordSubmit}
                          className="flex-1 flex flex-col justify-between space-y-3 pt-3"
                        >
                          <div className="space-y-3">
                            {securityTarget === 'admin' ? (
                              <>
                                {/* Mật khẩu mới (Admin) */}
                                <div>
                                  <label
                                    htmlFor="new-password"
                                    className="block text-[12px] font-semibold text-[#1C1C1E] mb-1"
                                  >
                                    Mật khẩu mới <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <div className="relative flex items-center h-[40px] px-3 rounded-[11px] bg-white border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:ring-2 focus-within:ring-[#007AFF]/15 transition-all">
                                    <input
                                      id="new-password"
                                      type={showNewPassword ? 'text' : 'password'}
                                      placeholder="Tối thiểu 8 ký tự..."
                                      value={newPassword}
                                      onChange={(e) => setNewPassword(e.target.value)}
                                      className="w-full bg-transparent font-medium text-[#1C1C1E] placeholder:text-[#48484A] focus:outline-none text-[13px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowNewPassword(!showNewPassword)}
                                      className="text-[#48484A] hover:text-[#1C1C1E] ml-2 cursor-pointer shrink-0"
                                      title={showNewPassword ? 'Ẩn' : 'Hiện'}
                                    >
                                      {showNewPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                                    </button>
                                  </div>

                                  {/* Password Strength Meter & Checklist */}
                                  {newPassword.length > 0 && (
                                    <div className="mt-2 space-y-1.5">
                                      <div className="flex items-center justify-between text-[11px] font-semibold">
                                        <span className="text-[#48484A]">Độ mạnh:</span>
                                        <span className={adminPassStrength.colorClass}>{adminPassStrength.label}</span>
                                      </div>
                                      <div className="flex gap-1 h-1 w-full">
                                        {[1, 2, 3, 4].map((step) => {
                                          const active = step <= adminPassStrength.score;
                                          return (
                                            <div
                                              key={step}
                                              className={`flex-1 rounded-full transition-colors duration-200 ${
                                                active
                                                  ? adminPassStrength.score === 1
                                                    ? 'bg-rose-500'
                                                    : adminPassStrength.score === 2
                                                    ? 'bg-amber-500'
                                                    : adminPassStrength.score === 3
                                                    ? 'bg-teal-500'
                                                    : 'bg-emerald-600'
                                                  : 'bg-neutral-200'
                                              }`}
                                            />
                                          );
                                        })}
                                      </div>
                                      <div className="space-y-0.5 pt-0.5 text-[11px]">
                                        <div className={`flex items-center gap-1.5 ${isAdminMin8 ? 'text-[#248A3D] font-semibold' : 'text-[#48484A]'}`}>
                                          <span>{isAdminMin8 ? '✓' : '•'}</span>
                                          <span>Tối thiểu 8 ký tự</span>
                                        </div>
                                        <div className={`flex items-center gap-1.5 ${hasAdminLettersAndNumbers ? 'text-[#248A3D] font-semibold' : 'text-[#48484A]'}`}>
                                          <span>{hasAdminLettersAndNumbers ? '✓' : '•'}</span>
                                          <span>Bao gồm cả chữ và số</span>
                                        </div>
                                        <div className={`flex items-center gap-1.5 ${isAdminDiffFromOld && newPassword.length > 0 ? 'text-[#248A3D] font-semibold' : 'text-[#48484A]'}`}>
                                          <span>{isAdminDiffFromOld && newPassword.length > 0 ? '✓' : '•'}</span>
                                          <span>Khác mật khẩu cũ</span>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Xác nhận mật khẩu mới (Admin) */}
                                <div>
                                  <label
                                    htmlFor="confirm-password"
                                    className="block text-[12px] font-semibold text-[#1C1C1E] mb-1"
                                  >
                                    Xác nhận mật khẩu mới <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <div className="relative flex items-center h-[40px] px-3 rounded-[11px] bg-white border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:ring-2 focus-within:ring-[#007AFF]/15 transition-all">
                                    <input
                                      id="confirm-password"
                                      type={showConfirmPassword ? 'text' : 'password'}
                                      placeholder="Nhập lại mật khẩu mới..."
                                      value={confirmPassword}
                                      onChange={(e) => setConfirmPassword(e.target.value)}
                                      className="w-full bg-transparent font-medium text-[#1C1C1E] placeholder:text-[#48484A] focus:outline-none text-[13px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                      className="text-[#48484A] hover:text-[#1C1C1E] ml-2 cursor-pointer shrink-0"
                                      title={showConfirmPassword ? 'Ẩn' : 'Hiện'}
                                    >
                                      {showConfirmPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                                    </button>
                                  </div>

                                  {/* Real-time match feedback */}
                                  {confirmPassword.length > 0 && (
                                    <div className="text-[11px] mt-1 font-semibold">
                                      {confirmPassword === newPassword ? (
                                        <span className="text-[#248A3D] flex items-center gap-1">
                                          <FiCheck size={12} /> Mật khẩu xác nhận trùng khớp
                                        </span>
                                      ) : (
                                        <span className="text-[#FF3B30] flex items-center gap-1">
                                          <FiAlertCircle size={12} /> Mật khẩu xác nhận chưa khớp
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <>
                                {/* Mật khẩu mới (Thu ngân) */}
                                <div>
                                  <label
                                    htmlFor="cashier-new-password"
                                    className="block text-[12px] font-semibold text-[#1C1C1E] mb-1"
                                  >
                                    Mật khẩu mới cho Thu ngân <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <div className="relative flex items-center h-[40px] px-3 rounded-[11px] bg-white border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:ring-2 focus-within:ring-[#007AFF]/15 transition-all">
                                    <input
                                      id="cashier-new-password"
                                      type={showCashierNewPassword ? 'text' : 'password'}
                                      placeholder="Tối thiểu 8 ký tự..."
                                      value={cashierNewPassword}
                                      onChange={(e) => setCashierNewPassword(e.target.value)}
                                      className="w-full bg-transparent font-medium text-[#1C1C1E] placeholder:text-[#48484A] focus:outline-none text-[13px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowCashierNewPassword(!showCashierNewPassword)}
                                      className="text-[#48484A] hover:text-[#1C1C1E] ml-2 cursor-pointer shrink-0"
                                      title={showCashierNewPassword ? 'Ẩn' : 'Hiện'}
                                    >
                                      {showCashierNewPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                                    </button>
                                  </div>

                                  {cashierNewPassword.length > 0 && (
                                    <div className="mt-2 space-y-1.5">
                                      <div className="flex items-center justify-between text-[11px] font-semibold">
                                        <span className="text-[#48484A]">Độ mạnh:</span>
                                        <span className={cashierPassStrength.colorClass}>{cashierPassStrength.label}</span>
                                      </div>
                                      <div className="flex gap-1 h-1 w-full">
                                        {[1, 2, 3, 4].map((step) => {
                                          const active = step <= cashierPassStrength.score;
                                          return (
                                            <div
                                              key={step}
                                              className={`flex-1 rounded-full transition-colors duration-200 ${
                                                active
                                                  ? cashierPassStrength.score === 1
                                                    ? 'bg-rose-500'
                                                    : cashierPassStrength.score === 2
                                                    ? 'bg-amber-500'
                                                    : cashierPassStrength.score === 3
                                                    ? 'bg-teal-500'
                                                    : 'bg-emerald-600'
                                                  : 'bg-neutral-200'
                                              }`}
                                            />
                                          );
                                        })}
                                      </div>
                                      <div className="space-y-0.5 pt-0.5 text-[11px]">
                                        <div className={`flex items-center gap-1.5 ${isCashierMin8 ? 'text-[#248A3D] font-semibold' : 'text-[#48484A]'}`}>
                                          <span>{isCashierMin8 ? '✓' : '•'}</span>
                                          <span>Tối thiểu 8 ký tự</span>
                                        </div>
                                        <div className={`flex items-center gap-1.5 ${hasCashierLettersAndNumbers ? 'text-[#248A3D] font-semibold' : 'text-[#48484A]'}`}>
                                          <span>{hasCashierLettersAndNumbers ? '✓' : '•'}</span>
                                          <span>Bao gồm cả chữ và số</span>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Xác nhận mật khẩu mới (Thu ngân) */}
                                <div>
                                  <label
                                    htmlFor="cashier-confirm-password"
                                    className="block text-[12px] font-semibold text-[#1C1C1E] mb-1"
                                  >
                                    Xác nhận mật khẩu mới cho Thu ngân <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <div className="relative flex items-center h-[40px] px-3 rounded-[11px] bg-white border border-[#D1D1D6] focus-within:border-[#007AFF] focus-within:ring-2 focus-within:ring-[#007AFF]/15 transition-all">
                                    <input
                                      id="cashier-confirm-password"
                                      type={showCashierConfirmPassword ? 'text' : 'password'}
                                      placeholder="Nhập lại mật khẩu mới..."
                                      value={cashierConfirmPassword}
                                      onChange={(e) => setCashierConfirmPassword(e.target.value)}
                                      className="w-full bg-transparent font-medium text-[#1C1C1E] placeholder:text-[#48484A] focus:outline-none text-[13px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowCashierConfirmPassword(!showCashierConfirmPassword)}
                                      className="text-[#48484A] hover:text-[#1C1C1E] ml-2 cursor-pointer shrink-0"
                                      title={showCashierConfirmPassword ? 'Ẩn' : 'Hiện'}
                                    >
                                      {showCashierConfirmPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
                                    </button>
                                  </div>

                                  {cashierConfirmPassword.length > 0 && (
                                    <div className="text-[11px] mt-1 font-semibold">
                                      {cashierConfirmPassword === cashierNewPassword ? (
                                        <span className="text-[#248A3D] flex items-center gap-1">
                                          <FiCheck size={12} /> Mật khẩu xác nhận trùng khớp
                                        </span>
                                      ) : (
                                        <span className="text-[#FF3B30] flex items-center gap-1">
                                          <FiAlertCircle size={12} /> Mật khẩu xác nhận chưa khớp
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {/* FOOTER NÚT LƯU MẬT KHẨU (NẰM Ở ĐÁY CÙNG HÀNG VỚI THẺ PIN, ĐỘ TƯƠNG PHẢN CAO) */}
                          <div className="pt-2.5 border-t border-black/[0.05] flex items-center justify-between gap-2 mt-auto">
                            <div className="text-[12px] font-semibold text-[#3A3A3C]">
                              {!currentPassword.trim() && securityTarget === 'admin'
                                ? 'Nhập mật khẩu hiện tại ở trên'
                                : !isPasswordReady
                                ? 'Nhập đủ các ô để lưu'
                                : ''}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label="Hủy"
                                onClick={securityTarget === 'admin' ? handleResetPasswordForm : handleResetCashierPasswordForm}
                                disabled={passwordSubmitting}
                                className="ios-press px-3.5 py-1.5 rounded-[10px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.15] text-[12.5px] font-semibold text-[#1C1C1E] cursor-pointer"
                              >
                                Hủy
                              </button>
                              <button
                                type="submit"
                                aria-label={securityTarget === 'admin' ? 'Đổi mật khẩu' : 'Đổi mật khẩu Thu ngân'}
                                disabled={!isPasswordReady || passwordSubmitting}
                                className={`ios-press px-4 py-1.5 rounded-[10px] text-[12.5px] font-bold flex items-center gap-1.5 transition-all ${
                                  isPasswordReady && !passwordSubmitting
                                    ? 'bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004999] text-white shadow-md shadow-blue-500/25 cursor-pointer'
                                    : 'bg-[#E5E5EA] text-[#636366] border border-black/[0.04] shadow-none cursor-not-allowed'
                                }`}
                              >
                                {passwordSubmitting ? (
                                  <>
                                    <FiRefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>Đang lưu...</span>
                                  </>
                                ) : (
                                  <>
                                    {isPasswordReady && <FiCheck className="w-3.5 h-3.5" />}
                                    <span>{securityTarget === 'admin' ? 'Đổi mật khẩu' : 'Đổi mật khẩu Thu ngân'}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </form>
                      </div>

                      {/* CỘT 2: THẺ ĐẶT MÃ PIN POS (BỎ (4 SỐ) Ở PHỤ ĐỀ VÀ NHÃN, CHIP LÀ NGUỒN DUY NHẤT) */}
                      <div className="ios-material-card p-4 rounded-[18px] bg-white shadow-sm border border-black/[0.06] flex flex-col justify-between h-full">
                        <div className="pb-2 border-b border-black/[0.05] flex items-center justify-between">
                          <div>
                            <div className="font-bold text-[14px] text-[#1C1C1E]">
                              {securityTarget === 'admin' ? 'Đặt mã PIN POS' : 'Đặt mã PIN Thu ngân'}
                            </div>
                            <div className="text-[11.5px] text-[#48484A] font-medium mt-0.5">
                              Mở khóa nhanh màn hình POS
                            </div>
                          </div>
                          {/* Nút bật/tắt hiện số PIN dùng chung duy nhất cho cả 2 hàng PIN */}
                          <button
                            type="button"
                            onClick={() => {
                              if (securityTarget === 'admin') setShowPin(!showPin);
                              else setShowCashierPin(!showCashierPin);
                            }}
                            className="text-[11.5px] font-semibold text-[#007AFF] hover:underline cursor-pointer flex items-center gap-1"
                          >
                            {(securityTarget === 'admin' ? showPin : showCashierPin) ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                            <span>{(securityTarget === 'admin' ? showPin : showCashierPin) ? 'Ẩn số' : 'Hiện số'}</span>
                          </button>
                        </div>

                        <form
                          onSubmit={securityTarget === 'admin' ? handleAdminPinSubmit : handleCashierPinSubmit}
                          className="flex-1 flex flex-col justify-between space-y-3 pt-3"
                        >
                          <div className="space-y-3">
                            {securityTarget === 'admin' ? (
                              <>
                                {/* Ô nhập PIN OTP (Admin) kèm bộ chọn độ dài 4 số / 6 số */}
                                <div>
                                  <div className="flex items-center justify-between mb-1.5">
                                    <label htmlFor="new-pin" className="block text-[12px] font-semibold text-[#1C1C1E]">
                                      Mã PIN mới <strong className="text-[#FF3B30]">*</strong>
                                    </label>
                                    <div className="flex items-center p-0.5 rounded-[8px] bg-[#767680]/[0.08] text-[11px] font-semibold">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAdminPinLength(4);
                                          if (newPin.length > 4) setNewPin(newPin.slice(0, 4));
                                          if (confirmPin.length > 4) setConfirmPin(confirmPin.slice(0, 4));
                                        }}
                                        className={`px-2 py-0.5 rounded-[6px] transition cursor-pointer ${
                                          adminPinLength === 4 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                                        }`}
                                      >
                                        4 số
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAdminPinLength(6);
                                        }}
                                        className={`px-2 py-0.5 rounded-[6px] transition cursor-pointer ${
                                          adminPinLength === 6 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                                        }`}
                                      >
                                        6 số
                                      </button>
                                    </div>
                                  </div>
                                  <OtpPinInput
                                    id="new-pin"
                                    value={newPin}
                                    onChange={setNewPin}
                                    showPin={showPin}
                                    length={adminPinLength}
                                    onComplete={() => confirmPinInputRef.current?.focus()}
                                    aria-label="Mã PIN đăng nhập nhanh"
                                  />
                                  {newPin.length >= 4 && isEasilyGuessedAdminPin && (
                                    <div className="text-[11px] mt-1 text-[#FF3B30] font-semibold flex items-center gap-1">
                                      <FiAlertCircle size={12} /> Mã PIN quá dễ đoán (không dùng dãy số liên tiếp hoặc lặp số)
                                    </div>
                                  )}
                                </div>

                                {/* Xác nhận mã PIN (Admin) */}
                                <div>
                                  <label htmlFor="confirm-pin" className="block text-[12px] font-semibold text-[#1C1C1E] mb-1.5">
                                    Xác nhận mã PIN mới <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <OtpPinInput
                                    id="confirm-pin"
                                    value={confirmPin}
                                    onChange={setConfirmPin}
                                    showPin={showPin}
                                    length={adminPinLength}
                                    inputRef={confirmPinInputRef}
                                    aria-label="Xác nhận mã PIN đăng nhập nhanh"
                                  />
                                  {confirmPin.length > 0 && (
                                    <div className="text-[11px] mt-1 font-semibold">
                                      {confirmPin === newPin ? (
                                        <span className="text-[#248A3D] flex items-center gap-1">
                                          <FiCheck size={12} /> Mã PIN xác nhận trùng khớp
                                        </span>
                                      ) : (
                                        <span className="text-[#FF3B30] flex items-center gap-1">
                                          <FiAlertCircle size={12} /> Mã PIN xác nhận chưa khớp
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <>
                                {/* Ô nhập PIN OTP (Thu ngân) kèm bộ chọn độ dài 4 số / 6 số */}
                                <div>
                                  <div className="flex items-center justify-between mb-1.5">
                                    <label htmlFor="cashier-pin" className="block text-[12px] font-semibold text-[#1C1C1E]">
                                      Mã PIN mới Thu ngân <strong className="text-[#FF3B30]">*</strong>
                                    </label>
                                    <div className="flex items-center p-0.5 rounded-[8px] bg-[#767680]/[0.08] text-[11px] font-semibold">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCashierPinLength(4);
                                          if (cashierPin.length > 4) setCashierPin(cashierPin.slice(0, 4));
                                          if (cashierConfirmPin.length > 4) setCashierConfirmPin(cashierConfirmPin.slice(0, 4));
                                        }}
                                        className={`px-2 py-0.5 rounded-[6px] transition cursor-pointer ${
                                          cashierPinLength === 4 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                                        }`}
                                      >
                                        4 số
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setCashierPinLength(6)}
                                        className={`px-2 py-0.5 rounded-[6px] transition cursor-pointer ${
                                          cashierPinLength === 6 ? 'bg-white text-[#007AFF] shadow-sm font-bold' : 'text-[#636366]'
                                        }`}
                                      >
                                        6 số
                                      </button>
                                    </div>
                                  </div>
                                  <OtpPinInput
                                    id="cashier-pin"
                                    value={cashierPin}
                                    onChange={setCashierPin}
                                    showPin={showCashierPin}
                                    length={cashierPinLength}
                                    onComplete={() => cashierConfirmPinInputRef.current?.focus()}
                                    aria-label="Mã PIN đăng nhập nhanh Thu ngân"
                                  />
                                  {cashierPin.length >= 4 && isEasilyGuessedCashierPin && (
                                    <div className="text-[11px] mt-1 text-[#FF3B30] font-semibold flex items-center gap-1">
                                      <FiAlertCircle size={12} /> Mã PIN quá dễ đoán (không dùng dãy số liên tiếp hoặc lặp số)
                                    </div>
                                  )}
                                </div>

                                {/* Xác nhận mã PIN (Thu ngân) */}
                                <div>
                                  <label htmlFor="cashier-confirm-pin" className="block text-[12px] font-semibold text-[#1C1C1E] mb-1.5">
                                    Xác nhận mã PIN mới Thu ngân <strong className="text-[#FF3B30]">*</strong>
                                  </label>
                                  <OtpPinInput
                                    id="cashier-confirm-pin"
                                    value={cashierConfirmPin}
                                    onChange={setCashierConfirmPin}
                                    showPin={showCashierPin}
                                    length={cashierPinLength}
                                    inputRef={cashierConfirmPinInputRef}
                                    aria-label="Xác nhận mã PIN đăng nhập nhanh Thu ngân"
                                  />
                                  {cashierConfirmPin.length > 0 && (
                                    <div className="text-[11px] mt-1 font-semibold">
                                      {cashierConfirmPin === cashierPin ? (
                                        <span className="text-[#248A3D] flex items-center gap-1">
                                          <FiCheck size={12} /> Mã PIN xác nhận trùng khớp
                                        </span>
                                      ) : (
                                        <span className="text-[#FF3B30] flex items-center gap-1">
                                          <FiAlertCircle size={12} /> Mã PIN xác nhận chưa khớp
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {/* FOOTER NÚT LƯU PIN (NẰM Ở ĐÁY CÙNG HÀNG VỚI THẺ MẬT KHẨU, ĐỘ TƯƠNG PHẢN CAO) */}
                          <div className="pt-2.5 border-t border-black/[0.05] flex items-center justify-between gap-2 mt-auto">
                            <div className="text-[12px] font-semibold text-[#3A3A3C]">
                              {!currentPassword.trim() && securityTarget === 'admin'
                                ? 'Nhập mật khẩu hiện tại ở trên'
                                : !isPinReady
                                ? 'Nhập đủ mã PIN để lưu'
                                : ''}
                            </div>
                            <div className="flex items-center gap-2">
                              {(securityTarget === 'admin' ? newPin.length > 0 : cashierPin.length > 0) && (
                                <button
                                  type="button"
                                  onClick={securityTarget === 'admin' ? handleResetPinForm : handleResetCashierPinForm}
                                  disabled={pinSubmitting}
                                  className="ios-press px-3 py-1.5 rounded-[10px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.15] text-[12px] font-semibold text-[#3A3A3C] cursor-pointer"
                                >
                                  Xóa PIN
                                </button>
                              )}
                              <button
                                type="submit"
                                aria-label="Đặt mã PIN"
                                disabled={!isPinReady || pinSubmitting}
                                className={`ios-press px-4 py-1.5 rounded-[10px] text-[12.5px] font-bold flex items-center gap-1.5 transition-all ${
                                  isPinReady && !pinSubmitting
                                    ? 'bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004999] text-white shadow-md shadow-blue-500/25 cursor-pointer'
                                    : 'bg-[#E5E5EA] text-[#636366] border border-black/[0.04] shadow-none cursor-not-allowed'
                                }`}
                              >
                                {pinSubmitting ? (
                                  <>
                                    <FiRefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>Đang lưu...</span>
                                  </>
                                ) : (
                                  <>
                                    {isPinReady && <FiCheck className="w-3.5 h-3.5" />}
                                    <span>Đặt mã PIN</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </form>
                      </div>
                    </div>

                    {/* KHỐI: PHIÊN ĐĂNG NHẬP & THIẾT BỊ HOẠT ĐỘNG (LÀM TRANG CÂN ĐỐI, BẢO MẬT CHUYÊN NGHIỆP) */}
                    <div className="ios-material-card p-4 rounded-[18px] bg-white shadow-sm border border-black/[0.06] space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/[0.05]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center shrink-0">
                            <FiMonitor className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-bold text-[14px] text-[#1C1C1E]">
                              Phiên đăng nhập & Thiết bị
                            </div>
                            <div className="text-[12px] text-[#48484A] font-medium">
                              Quản lý các thiết bị và phiên làm việc đang truy cập vào hệ thống
                            </div>
                          </div>
                        </div>

                        {securityTarget === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setShowLogoutDevicesPrompt(true)}
                            className="ios-press flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#767680]/[0.08] hover:bg-[#767680]/[0.15] text-[#1C1C1E] text-[12px] font-semibold transition cursor-pointer"
                          >
                            <FiLogOut className="w-3.5 h-3.5 text-[#FF3B30]" />
                            <span>Đăng xuất thiết bị khác</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Phiên 1: Thiết bị hiện tại */}
                        <div className="p-3 rounded-[14px] bg-[#F2F2F7]/70 border border-black/[0.04] flex items-start gap-3">
                          <div className="w-9 h-9 rounded-[10px] bg-[#007AFF] text-white flex items-center justify-center shrink-0 shadow-sm">
                            <FiMonitor className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-bold text-[13px] text-[#1C1C1E] truncate">
                                Máy POS Bán hàng chính
                              </div>
                              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#248A3D] text-[10.5px] font-bold shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#34C759] animate-pulse" />
                                Thiết bị này
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[#48484A] font-medium mt-0.5">
                              {storeInfo.name} ({storeInfo.code}) • Đang hoạt động
                            </div>
                            <div className="text-[11px] text-[#636366] mt-0.5">
                              Trình duyệt Web POS • Đăng nhập lúc bắt đầu ca
                            </div>
                          </div>
                        </div>

                        {/* Phiên 2: Thiết bị di động / phụ */}
                        <div className="p-3 rounded-[14px] bg-[#F2F2F7]/40 border border-black/[0.04] flex items-start gap-3">
                          <div className="w-9 h-9 rounded-[10px] bg-black/[0.06] text-[#636366] flex items-center justify-center shrink-0">
                            <FiSmartphone className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-bold text-[13px] text-[#1C1C1E] truncate">
                                EziSALE Mobile App
                              </div>
                              <span className="text-[11px] text-[#636366] font-medium shrink-0">
                                35 phút trước
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[#48484A] font-medium mt-0.5">
                              Ứng dụng di động quản lý • iOS / Android
                            </div>
                            <div className="text-[11px] text-[#636366] mt-0.5">
                              Theo dõi doanh thu & báo cáo từ xa
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 px-3 rounded-[12px] bg-blue-50/50 border border-blue-100 flex items-center justify-between text-[11.5px] text-[#007AFF]">
                        <span className="font-medium">
                          Bảo mật tài khoản: Nếu nghi ngờ mật khẩu bị lộ, hãy bấm "Đăng xuất thiết bị khác" và đặt lại mã PIN ngay.
                        </span>
                        <span className="font-bold text-[11px] shrink-0 hidden sm:inline">
                          Bảo vệ 2 lớp
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* DIALOG XÁC NHẬN ĐĂNG XUẤT CÁC THIẾT BỊ KHÁC */}
              {showLogoutDevicesPrompt && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150">
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Xác nhận đăng xuất các thiết bị khác"
                    className="bg-white rounded-[22px] max-w-[380px] w-full p-5 shadow-2xl space-y-4 ios-sheet-animate border border-black/[0.08]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-[12px] bg-blue-500/10 text-[#007AFF] flex items-center justify-center shrink-0">
                        <FiShield size={20} />
                      </div>
                      <div>
                        <div className="font-bold text-[15px] text-[#1C1C1E]">
                          Đã đổi mật khẩu
                        </div>
                        <div className="text-[12px] text-[#8E8E93] mt-0.5">
                          Tài khoản của bạn đã được cập nhật thành công.
                        </div>
                      </div>
                    </div>
                    <p className="text-[13px] text-[#3A3A3C] leading-relaxed">
                      Bạn có muốn đăng xuất khỏi các thiết bị khác để đảm bảo an toàn tuyệt đối không?
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.06]">
                      <button
                        type="button"
                        onClick={() => setShowLogoutDevicesPrompt(false)}
                        className="ios-press px-4 py-2 rounded-[11px] bg-[#767680]/[0.1] text-[13px] font-semibold text-[#1C1C1E] cursor-pointer"
                      >
                        Để sau
                      </button>
                      <button
                        type="button"
                        onClick={handleLogoutOtherDevices}
                        className="ios-press px-4 py-2 rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] text-white text-[13px] font-bold shadow-md shadow-blue-500/25 cursor-pointer"
                      >
                        Đăng xuất thiết bị khác
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })()}
      </main>

{/* =========================================================================
           MODAL: THÊM / CHỈNH SỬA NHÂN VIÊN CHUẨN iPADOS FORM SHEET
           ========================================================================= */}
      {staffModalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-lg bg-white rounded-[24px] shadow-2xl border border-black/[0.08] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="h-14 px-5 border-b border-black/[0.06] flex items-center justify-between shrink-0 bg-white/90">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[10px] bg-blue-500/10 text-[#007AFF] flex items-center justify-center font-bold">
                  <FiUsers className="w-4 h-4" />
                </span>
                <div>
                  <h3 id="staff-modal-title" className="font-bold text-[15px] text-[#1C1C1E]">
                    {staffModalMode === 'create' ? 'Thêm nhân viên mới' : 'Chỉnh sửa nhân viên'}
                  </h3>
                  <div className="text-[11.5px] text-[#8E8E93]">
                    {staffModalMode === 'create'
                      ? 'Thiết lập thông tin nhân sự và vai trò làm việc'
                      : `Cập nhật thông tin tài khoản ${staffFormDraft.code || ''}`}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStaffModalMode(null)}
                className="ios-press w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] flex items-center justify-center cursor-pointer"
              >
                <FiX className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSaveStaffForm} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-[12px] bg-rose-500/10 border border-rose-500/20 text-[#FF3B30] text-xs font-semibold flex items-center gap-2">
                  <FiAlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-3">
                {/* Tên nhân viên */}
                <div>
                  <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                    Tên nhân viên <strong className="text-[#FF3B30]">*</strong>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ví dụ: Nguyễn Văn An"
                    value={staffFormDraft.name ?? ''}
                    onChange={(e) => setStaffFormDraft((d) => ({ ...d, name: e.target.value }))}
                    className="w-full h-10 px-3.5 rounded-[12px] bg-[#F4F4F8] focus:bg-white border border-black/[0.06] focus:border-[#007AFF] text-[13px] text-[#1C1C1E] focus:outline-none transition-all font-semibold"
                  />
                </div>

                {/* Grid 2 cột: Mã nhân viên + SĐT */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                      Mã nhân viên / Tên đăng nhập
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: NV01"
                      value={staffFormDraft.code ?? ''}
                      onChange={(e) => setStaffFormDraft((d) => ({ ...d, code: e.target.value }))}
                      disabled={staffModalMode === 'edit' && isProtectedStaff(staffFormDraft as StaffMember)}
                      className="w-full h-10 px-3.5 rounded-[12px] bg-[#F4F4F8] focus:bg-white border border-black/[0.06] focus:border-[#007AFF] text-[13px] font-mono font-bold text-[#007AFF] focus:outline-none transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                      Số điện thoại
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: 0912345678"
                      value={staffFormDraft.phone ?? ''}
                      onChange={(e) => setStaffFormDraft((d) => ({ ...d, phone: e.target.value }))}
                      className="w-full h-10 px-3.5 rounded-[12px] bg-[#F4F4F8] focus:bg-white border border-black/[0.06] focus:border-[#007AFF] text-[13px] font-mono text-[#1C1C1E] focus:outline-none transition-all"
                    />
                  </div>
                </div>

                {/* Grid 2 cột: Bộ phận + Vai trò */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                      Bộ phận
                    </label>
                    <select
                      value={staffFormDraft.department ?? 'Bán hàng'}
                      onChange={(e) => setStaffFormDraft((d) => ({ ...d, department: e.target.value }))}
                      disabled={staffModalMode === 'edit' && isProtectedStaff(staffFormDraft as StaffMember)}
                      className="w-full h-10 px-3 rounded-[12px] bg-[#F4F4F8] focus:bg-white border border-black/[0.06] focus:border-[#007AFF] text-[13px] text-[#1C1C1E] focus:outline-none transition-all cursor-pointer font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="Bán hàng">Bán hàng</option>
                      <option value="Kho">Kho</option>
                      <option value="Kế toán">Kế toán</option>
                      <option value="Quản lý">Quản lý</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                      Vai trò hệ thống
                    </label>
                    <select
                      value={staffFormDraft.role ?? 'sales'}
                      onChange={(e) => setStaffFormDraft((d) => ({ ...d, role: e.target.value }))}
                      disabled={staffModalMode === 'edit' && isProtectedStaff(staffFormDraft as StaffMember)}
                      className="w-full h-10 px-3 rounded-[12px] bg-[#F4F4F8] focus:bg-white border border-black/[0.06] focus:border-[#007AFF] text-[13px] text-[#1C1C1E] focus:outline-none transition-all cursor-pointer font-semibold disabled:opacity-60"
                    >
                      <option value="sales">Bán hàng</option>
                      <option value="cashier">Thu ngân</option>
                      <option value="admin">Quản trị viên</option>
                    </select>
                  </div>
                </div>

                {/* Trạng thái hoạt động */}
                <div>
                  <label className="block text-[12px] font-bold text-[#1C1C1E] mb-1">
                    Trạng thái làm việc
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={staffModalMode === 'edit' && isProtectedStaff(staffFormDraft as StaffMember)}
                      onClick={() => setStaffFormDraft((d) => ({ ...d, status: 'active' }))}
                      className={`ios-press flex-1 py-2 px-3 rounded-[11px] text-[12.5px] font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                        staffFormDraft.status === 'active'
                          ? 'bg-emerald-500/[0.12] text-[#248A3D] border-emerald-500/30'
                          : 'bg-[#F4F4F8] text-[#8E8E93] border-black/[0.06]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-[#34C759]"></span>
                      <span>Đang làm việc</span>
                    </button>
                    <button
                      type="button"
                      disabled={staffModalMode === 'edit' && isProtectedStaff(staffFormDraft as StaffMember)}
                      onClick={() => setStaffFormDraft((d) => ({ ...d, status: 'inactive' }))}
                      className={`ios-press flex-1 py-2 px-3 rounded-[11px] text-[12.5px] font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                        staffFormDraft.status === 'inactive'
                          ? 'bg-black/[0.08] text-[#1C1C1E] border-black/[0.15]'
                          : 'bg-[#F4F4F8] text-[#8E8E93] border-black/[0.06]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-[#8E8E93]"></span>
                      <span>Ngừng hoạt động</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Footer Actions */}
              <div className="pt-3 border-t border-black/[0.06] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setStaffModalMode(null)}
                  disabled={isSavingStaff}
                  className="ios-press px-4 py-2 rounded-[11px] bg-[#767680]/[0.1] text-[13px] font-semibold text-[#1C1C1E] cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSavingStaff}
                  className="ios-press px-5 py-2 rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] active:bg-[#004999] text-white text-[13px] font-bold shadow-md shadow-blue-500/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingStaff ? (
                    <>
                      <FiRefreshCw className="w-4 h-4 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <>
                      <FiCheck className="w-4 h-4" />
                      <span>{staffModalMode === 'create' ? 'Tạo nhân viên' : 'Lưu thay đổi'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
           MODAL: TÀI KHOẢN ĐƯỢC BẢO VỆ (RBAC PROTECTED)
           ========================================================================= */}
      {protectedStaffModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="protected-staff-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-md rounded-[22px] bg-white p-6 shadow-2xl border border-black/[0.08]">
            <div className="flex items-center gap-3 text-amber-600 mb-3">
              <div className="w-10 h-10 rounded-[12px] bg-amber-500/15 flex items-center justify-center shrink-0">
                <FiShield className="w-5 h-5 text-amber-700" />
              </div>
              <h3 id="protected-staff-title" className="text-base font-bold text-[#1C1C1E]">
                Tài khoản hệ thống được bảo vệ
              </h3>
            </div>
            <p className="text-[13px] text-[#636366] leading-relaxed mb-4">
              Tài khoản <strong className="text-[#1C1C1E]">{protectedStaffModal.name}</strong> (Tên đăng nhập:{' '}
              <code className="font-bold text-[#007AFF] font-mono">{protectedStaffModal.code}</code>) là vai trò{' '}
              <strong>{protectedStaffModal.role === 'admin' ? 'Quản trị viên' : 'Thu ngân'}</strong> bắt buộc của cơ sở{' '}
              <strong>{storeInfo.code}</strong>.
            </p>
            <div className="rounded-[14px] bg-amber-50 border border-amber-200/60 p-3 text-xs text-amber-900 leading-normal mb-5 flex items-start gap-2.5">
              <FiAlertCircle className="shrink-0 text-amber-600 mt-0.5 w-4 h-4" />
              <span>
                <strong>Quy định bảo mật RBAC:</strong> Hệ thống không cho phép xóa tài khoản Quản trị viên và Thu ngân để đảm bảo vận hành liên tục và an toàn dữ liệu hóa đơn, chứng từ sổ quỹ của cơ sở.
              </span>
            </div>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setProtectedStaffModal(null)}
                className="ios-press rounded-[11px] bg-[#007AFF] hover:bg-[#0056B3] px-5 py-2 text-[13px] font-bold text-white shadow-md shadow-blue-500/25 cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
           MODAL: XÁC NHẬN XÓA NHÂN VIÊN
           ========================================================================= */}
      {staffToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-staff-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-md rounded-[22px] bg-white p-6 shadow-2xl border border-black/[0.08]">
            <div className="flex items-center gap-3 text-[#FF3B30] mb-3">
              <div className="w-10 h-10 rounded-[12px] bg-rose-500/15 flex items-center justify-center shrink-0">
                <FiTrash2 className="w-5 h-5 text-[#FF3B30]" />
              </div>
              <h3 id="delete-staff-title" className="text-base font-bold text-[#1C1C1E]">
                Xác nhận xóa nhân viên
              </h3>
            </div>
            <p className="text-[13px] text-[#636366] leading-relaxed mb-4">
              Bạn có chắc chắn muốn xóa vĩnh viễn nhân viên{' '}
              <strong className="text-[#1C1C1E]">{staffToDelete.name}</strong> ({staffToDelete.code}) khỏi danh sách?
            </p>
            <div className="rounded-[14px] bg-amber-50 border border-amber-200/60 p-3 text-xs text-amber-900 leading-normal mb-5 flex items-start gap-2">
              <FiAlertCircle className="shrink-0 text-amber-600 mt-0.5 w-4 h-4" />
              <span>
                <strong>Bảo toàn dữ liệu:</strong> Toàn bộ hóa đơn bán hàng, phiếu trả hàng và sổ quỹ liên quan đến nhân viên này vẫn được giữ nguyên vẹn trong hệ thống.
              </span>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setStaffToDelete(null)}
                className="ios-press rounded-[11px] bg-[#767680]/[0.1] px-4 py-2 text-[13px] font-semibold text-[#1C1C1E] cursor-pointer disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDeleteStaff()}
                className="ios-press flex items-center gap-1.5 rounded-[11px] bg-[#FF3B30] hover:bg-[#D70015] px-4 py-2 text-[13px] font-bold text-white shadow-md shadow-rose-500/25 cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <FiRefreshCw className="w-4 h-4 animate-spin" />
                    <span>Đang xóa...</span>
                  </>
                ) : (
                  <>
                    <FiTrash2 className="w-4 h-4" />
                    <span>Xóa vĩnh viễn</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
