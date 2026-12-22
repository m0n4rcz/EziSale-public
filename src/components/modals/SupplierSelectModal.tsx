import { useState, useRef, useEffect, useMemo } from 'react';
import { FiSearch, FiX, FiPlus } from 'react-icons/fi';
import { normalizeSearchText } from '../../lib/text';
import { formatCurrency } from '../../lib/format';
import type { Supplier } from '../../types/sales';

export interface SupplierSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers: Supplier[];
  selectedSupplierId?: string;
  onSelectSupplier: (supplier: Supplier) => void;
  onOpenCreateSupplierModal?: () => void;
}

export function SupplierSelectModal({
  isOpen,
  onClose,
  suppliers,
  selectedSupplierId,
  onSelectSupplier,
  onOpenCreateSupplierModal
}: SupplierSelectModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredSuppliers = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return suppliers;
    return suppliers.filter((s) => {
      const matchName = normalizeSearchText(s.name).includes(q);
      const matchPhone = s.phone && normalizeSearchText(s.phone).includes(q);
      const matchCode = s.code && normalizeSearchText(s.code).includes(q);
      const matchTax = s.taxCode && normalizeSearchText(s.taxCode).includes(q);
      return matchName || matchPhone || matchCode || matchTax;
    });
  }, [suppliers, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modalSupplierSelectTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/45 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ipados-sheet max-w-lg w-full bg-white rounded-[24px] shadow-2xl border border-black/10 overflow-hidden flex flex-col max-h-[82vh] animate-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="h-[56px] px-5 border-b border-black/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center font-bold text-xs">
              NCC
            </span>
            <h3 id="modalSupplierSelectTitle" className="font-bold text-[16px] text-[#1C1C1E]">
              Đổi nhà cung cấp
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ios-press w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#636366] flex items-center justify-center cursor-pointer"
          >
            <FiX className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="p-4 border-b border-black/[0.06] bg-[#F9F9FB] shrink-0">
          <div className="relative">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E8E93] w-4 h-4" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Tìm theo tên, số điện thoại, mã NCC... (F4)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onClose();
                } else if (e.key === 'Enter') {
                  if (filteredSuppliers.length > 0) {
                    onSelectSupplier(filteredSuppliers[0]);
                    onClose();
                  }
                }
              }}
              className="w-full h-10 pl-10 pr-9 rounded-[12px] bg-white border border-black/[0.1] focus:border-[#007AFF] text-[14px] font-semibold text-[#1C1C1E] placeholder:text-[#8E8E93] focus:outline-none shadow-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] p-0.5 cursor-pointer"
              >
                <FiX className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Supplier List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar min-h-0">
          {filteredSuppliers.length === 0 ? (
            <div className="py-12 text-center text-[#8E8E93] text-[13px]">
              Không tìm thấy nhà cung cấp nào phù hợp
            </div>
          ) : (
            filteredSuppliers.map((s) => {
              const isSelected = selectedSupplierId === s.id;
              const initials = s.name
                ? s.name
                    .trim()
                    .split(/\s+/)
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()
                : 'NC';
              const debt = Number(s.debt ?? 0);

              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectSupplier(s);
                    onClose();
                  }}
                  className={`w-full p-3 rounded-[14px] flex items-center justify-between text-left transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#007AFF]/10 border border-[#007AFF]/20'
                      : 'hover:bg-black/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-[#007AFF]/10 text-[#007AFF] font-bold text-xs flex items-center justify-center shrink-0">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-[14.5px] text-[#1C1C1E] truncate">
                        {s.name}
                      </div>
                      <div className="text-[12px] text-[#8E8E93] flex items-center gap-2 mt-0.5 font-mono">
                        {s.code && <span className="font-bold text-[#007AFF]">{s.code}</span>}
                        {s.phone && <span>• {s.phone}</span>}
                        {s.taxCode && (
                          <span className="font-sans text-[11px] text-[#636366] bg-black/[0.05] px-1.5 py-0.5 rounded">
                            MST: {s.taxCode}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-3">
                    {debt > 0 ? (
                      <div className="num-display font-extrabold text-[13px] text-[#D70015]">
                        Nợ: {formatCurrency(debt)} ₫
                      </div>
                    ) : (
                      <div className="text-[12px] text-[#8E8E93]">Không nợ</div>
                    )}
                    {isSelected && (
                      <span className="text-[#007AFF] font-bold text-xs px-2.5 py-0.5 rounded-full bg-white shadow-sm inline-block mt-1">
                        Đang chọn
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer: Quick Add New Supplier if requested */}
        {onOpenCreateSupplierModal && (
          <div className="p-3 border-t border-black/[0.06] bg-[#F9F9FB] flex items-center justify-between shrink-0">
            <span className="text-[12px] text-[#8E8E93]">
              {filteredSuppliers.length} nhà cung cấp
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCreateSupplierModal();
              }}
              className="ios-press h-8 px-3 rounded-[9px] bg-white border border-black/[0.1] hover:bg-black/[0.02] text-[#007AFF] font-semibold text-[12px] flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <FiPlus size={14} />
              <span>Thêm mới NCC</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
