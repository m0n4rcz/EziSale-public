import { useState, useEffect, useRef, useMemo } from 'react';
import { FiSearch, FiX } from 'react-icons/fi';
import { createWeakSearchIndex, normalizeSearchText } from '../../lib/text';
import { formatCurrency } from '../../lib/format';
import { listCustomers } from '../../lib/api';
import type { Customer } from '../../types/sales';

const getCachedSelectorCustomerSearch = createWeakSearchIndex<Customer>((c) => {
  const digits = (c.phone || '').replace(/\D/g, '');
  return `${c.name || ''} ${c.code || ''} ${c.phone || ''} ${digits}`;
});

export interface CustomerSearchSelectorProps {
  customers?: Customer[];
  selectedCustomerId?: string;
  onSelectCustomer: (customer: Customer) => void;
  onClear?: () => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  openOnFocus?: boolean;
}

export function CustomerSearchSelector({
  customers: propCustomers,
  selectedCustomerId,
  onSelectCustomer,
  onClear,
  placeholder = 'Tìm khách hàng...',
  className = '',
  disabled = false,
  size = 'sm',
  openOnFocus = false
}: CustomerSearchSelectorProps) {
  const [internalCustomers, setInternalCustomers] = useState<Customer[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Use propCustomers if available, otherwise fetch
  useEffect(() => {
    if (propCustomers && propCustomers.length > 0) {
      setInternalCustomers(propCustomers);
    } else {
      let cancelled = false;
      listCustomers()
        .then((list) => {
          if (!cancelled) {
            setInternalCustomers(list);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
  }, [propCustomers]);

  const customerList = (propCustomers && propCustomers.length > 0) ? propCustomers : internalCustomers;

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId) return null;
    return customerList.find((c) => c.id === selectedCustomerId) ?? null;
  }, [customerList, selectedCustomerId]);

  // Sync searchQuery when selectedCustomer prop changes
  useEffect(() => {
    if (selectedCustomer) {
      setSearchQuery(selectedCustomer.name);
    } else {
      setSearchQuery('');
    }
  }, [selectedCustomer]);

  // Filter customers based on search query
  const filteredCustomers = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) {
      return openOnFocus
        ? customerList.slice().sort((a, b) => (b.debt ?? 0) - (a.debt ?? 0)).slice(0, 25)
        : [];
    }

    const qDigits = searchQuery.replace(/\D/g, '');
    const results: Customer[] = [];
    for (let i = 0; i < customerList.length; i++) {
      const c = customerList[i];
      const indexed = getCachedSelectorCustomerSearch(c);
      if (indexed.includes(q) || (qDigits.length >= 3 && indexed.includes(qDigits))) {
        results.push(c);
        if (results.length >= 50) break;
      }
    }
    return results;
  }, [customerList, searchQuery, openOnFocus]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        // Revert query to selected customer name if closed without picking
        if (selectedCustomer) {
          setSearchQuery(selectedCustomer.name);
        } else {
          setSearchQuery('');
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [selectedCustomer]);

  const handleSelect = (customer: Customer) => {
    onSelectCustomer(customer);
    setSearchQuery(customer.name);
    setIsOpen(false);
    setHighlightedIndex(0);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSearchQuery('');
    setIsOpen(false);
    onClear?.();
    inputRef.current?.focus();
  };

  const hasQuery = searchQuery.trim().length > 0;
  const isSelectedActive = Boolean(selectedCustomer && !isOpen && searchQuery === selectedCustomer.name);

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <FiSearch
          className={`absolute ${size === 'md' ? 'left-3' : 'left-2.5'} top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none`}
          size={size === 'md' ? 15 : 14}
        />
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          placeholder={placeholder}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setIsOpen(e.target.value.trim().length > 0 || openOnFocus);
            setHighlightedIndex(0);
          }}
          onFocus={(e) => {
            e.target.select();
            if (openOnFocus) {
              setIsOpen(true);
            }
          }}
          onClick={(e) => {
            (e.target as HTMLInputElement).select();
            if (openOnFocus) {
              setIsOpen(true);
            }
          }}
          onKeyDown={(e) => {
            if (!isOpen) {
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (hasQuery || openOnFocus)) {
                setIsOpen(true);
                return;
              }
            }

            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (filteredCustomers.length > 0) {
                setHighlightedIndex((prev) => (prev + 1) % filteredCustomers.length);
              }
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (filteredCustomers.length > 0) {
                setHighlightedIndex((prev) => (prev - 1 + filteredCustomers.length) % filteredCustomers.length);
              }
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (isOpen && filteredCustomers[highlightedIndex]) {
                handleSelect(filteredCustomers[highlightedIndex]);
              }
            } else if (e.key === 'Escape') {
              setIsOpen(false);
              if (selectedCustomer) {
                setSearchQuery(selectedCustomer.name);
              }
            }
          }}
          className={
            size === 'md'
              ? `w-full rounded-[10px] border border-black/[0.1] bg-white pl-9 ${
                  isSelectedActive
                    ? 'pr-24 bg-blue-50/50 text-[#007AFF] border-blue-400 font-bold'
                    : 'pr-8 font-medium text-[#1C1C1E]'
                } h-10 text-[13px] placeholder-[#8E8E93] focus:border-[#007AFF] focus:outline-none transition`
              : `w-full rounded-md border border-slate-300 bg-white pl-8 ${
                  isSelectedActive
                    ? 'pr-24 bg-blue-50/40 text-blue-900 border-blue-300 font-semibold'
                    : 'pr-8 font-normal text-slate-800'
                } py-1.5 text-xs placeholder-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition`
          }
        />

        {/* Selected Customer Code Badge (inline inside input) */}
        {isSelectedActive && selectedCustomer && (
          <span
            className={`absolute ${size === 'md' ? 'right-8' : 'right-7'} top-1/2 -translate-y-1/2 rounded bg-blue-100/90 text-blue-800 px-1.5 py-0.5 text-[10px] font-bold border border-blue-200 pointer-events-none truncate max-w-[80px]`}
            title={`Mã: ${selectedCustomer.code}${selectedCustomer.phone ? ` • SĐT: ${selectedCustomer.phone}` : ''}`}
          >
            {selectedCustomer.code}
          </span>
        )}

        {/* Clear Button */}
        {hasQuery && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            className={`absolute ${size === 'md' ? 'right-2.5' : 'right-2'} top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded transition cursor-pointer`}
            title="Xóa tìm kiếm / Chọn khách khác"
          >
            <FiX size={size === 'md' ? 14 : 13} />
          </button>
        )}
      </div>

      {/* Autocomplete Suggestions Popup */}
      {isOpen && (hasQuery || openOnFocus) && (
        <div className={`absolute left-0 top-[calc(100%+4px)] z-50 min-w-[280px] w-full max-h-72 overflow-y-auto ${
          size === 'md' ? 'rounded-[14px] border border-black/10' : 'rounded-lg border border-slate-200'
        } bg-white shadow-xl custom-scrollbar`}>
          {filteredCustomers.length > 0 ? (
            <div className="py-1">
              {filteredCustomers.map((c, index) => {
                const isHighlighted = index === highlightedIndex;
                const isCurrent = c.id === selectedCustomerId;

                return (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`customer-option-${c.id}`}
                    className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left ${size === 'md' ? 'text-[13px]' : 'text-xs'} transition border-b border-slate-100 last:border-b-0 cursor-pointer ${
                      isHighlighted
                        ? 'bg-blue-50 text-blue-900'
                        : isCurrent
                        ? 'bg-slate-50 font-medium text-slate-900'
                        : 'hover:bg-slate-50 text-slate-800'
                    }`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(c);
                    }}
                    onMouseEnter={() => setHighlightedIndex(index)}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 truncate">{c.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 truncate pl-4">
                        <span className="font-semibold text-blue-600">{c.code}</span>
                        {c.phone ? ` • ${c.phone}` : ''}
                        {c.address ? ` • ${c.address}` : ''}
                      </div>
                    </div>
                    {c.debt !== undefined && c.debt > 0 ? (
                      <div className="shrink-0 text-right pl-2">
                        <span className="rounded bg-red-50 border border-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-600">
                          Nợ: {formatCurrency(c.debt)}
                        </span>
                      </div>
                    ) : (
                      <div className="shrink-0 text-right pl-2">
                        <span className="rounded bg-slate-50 border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Hết nợ
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="px-4 py-3 text-center text-xs text-slate-500 font-medium">
              Không tìm thấy khách hàng
            </div>
          )}
        </div>
      )}
    </div>
  );
}
