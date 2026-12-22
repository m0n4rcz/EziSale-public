import { ModalShell } from './ModalShell';

type CustomerActionModalProps = {
  currentCustomerName: string;
  newCustomerName: string;
  isExistingCustomer?: boolean;
  onClose: () => void;
  onSelectOption: (option: 'new_tab' | 'nothing' | 'replace') => void;
};

export function CustomerActionModal({ currentCustomerName, newCustomerName, isExistingCustomer = false, onClose, onSelectOption }: CustomerActionModalProps) {
  return (
    <ModalShell title="Chọn thao tác" onClose={onClose} maxWidthClassName="max-w-md">
      <div className="p-5 space-y-4">
        <p className="text-[14px] text-neutral-700 leading-relaxed">
          Hóa đơn hiện tại đang gán cho khách hàng <strong className="font-semibold text-neutral-900">{currentCustomerName}</strong>.
          Bạn muốn làm gì tiếp theo với <strong className="font-semibold text-teal-800">{newCustomerName}</strong>?
        </p>

        <div className="flex flex-col gap-2.5 mt-5">
          <button
            type="button"
            className="flex flex-col text-left p-3.5 rounded border border-neutral-300 bg-white hover:border-teal-700 hover:bg-neutral-50 transition"
            onClick={() => onSelectOption('new_tab')}
          >
            <span className="text-[14px] font-bold text-teal-800">1. Mở tab hóa đơn mới</span>
            <span className="text-[12px] text-neutral-600 mt-1">Tạo 1 tab hóa đơn mới tinh cho {newCustomerName} (giữ nguyên tab cũ của {currentCustomerName}).</span>
          </button>

          <button
            type="button"
            className="flex flex-col text-left p-3.5 rounded border border-neutral-300 bg-white hover:border-teal-700 hover:bg-neutral-50 transition"
            onClick={() => onSelectOption('replace')}
          >
            <span className="text-[14px] font-bold text-neutral-900">2. Thay vào khách hiện tại</span>
            <span className="text-[12px] text-neutral-600 mt-1">Chuyển toàn bộ hàng hóa của hóa đơn này sang cho {newCustomerName} (gỡ {currentCustomerName} ra khỏi hóa đơn).</span>
          </button>

          <button
            type="button"
            disabled={isExistingCustomer}
            className={`flex flex-col text-left p-3.5 rounded border transition ${
              isExistingCustomer
                ? 'border-neutral-200 bg-neutral-100 opacity-50 cursor-not-allowed'
                : 'border-neutral-300 bg-white hover:border-neutral-400 hover:bg-neutral-50'
            }`}
            onClick={() => onSelectOption('nothing')}
          >
            <span className="text-[14px] font-bold text-neutral-700">
              3. Chỉ thêm khách, không làm gì thêm {isExistingCustomer && '(Đã có sẵn)'}
            </span>
            <span className="text-[12px] text-neutral-500 mt-1">Lưu khách hàng vào hệ thống nhưng không tạo hóa đơn và không tác động đến hóa đơn hiện tại.</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
