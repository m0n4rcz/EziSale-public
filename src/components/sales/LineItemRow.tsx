import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { FiTrash2, FiMinus, FiPlus } from 'react-icons/fi';
import type { LineDiscountType, LineItem } from '../../types/sales';
import { formatCurrency, formatMoney, formatQty, multiplyQtyPrice, roundQty, roundPercent } from '../../lib/format';
import { getLineDiscountSummary, parseQuantityInput } from '../../lib/pos';

type LineItemRowProps = {
  item: LineItem;
  onQuantityChange: (itemId: string, value: number) => void;
  onPriceChange: (itemId: string, value: number) => void;
  onUnitChange?: (itemId: string, unitId: string) => void;
  onPriceBookChange?: (itemId: string, priceBookId: string) => void;
  onPricingChange: (
    itemId: string,
    pricing: {
      basePrice?: number;
      salePrice?: number;
      discountType?: LineDiscountType;
      discountValue?: number;
    }
  ) => void;
  onNoteChange: (itemId: string, value: string) => void;
  onDuplicate: (itemId: string) => void;
  onRemove: (itemId: string) => void;
  compact?: boolean;
  isReadOnly?: boolean;
  showIndex?: boolean;
  selectedForCopy?: boolean;
  onToggleSelectForCopy?: (itemId: string, selected: boolean) => void;
};

function formatMoneyInput(value: string | number): string {
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(digits));
}

function parseMoneyInput(value: string): number {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) {
    return 0;
  }
  return Number.parseInt(digits, 10) || 0;
}

export function LineItemRow({
  item,
  onQuantityChange,
  onPriceChange,
  onUnitChange,
  onPriceBookChange,
  onPricingChange,
  onNoteChange,
  onDuplicate,
  onRemove,
  isReadOnly = false,
  showIndex = true,
  selectedForCopy = false,
  onToggleSelectForCopy
}: LineItemRowProps) {
  const [isNoteFocused, setIsNoteFocused] = useState(false);
  const [isPricingOpen, setPricingOpen] = useState(false);
  const isNoteExpanded = isNoteFocused || Boolean(item.note);
  const [basePriceDraft, setBasePriceDraft] = useState(formatMoneyInput(item.basePrice ?? item.price));
  const [discountTypeDraft, setDiscountTypeDraft] = useState<LineDiscountType>(item.discountType ?? 'amount');
  const [discountValueDraft, setDiscountValueDraft] = useState(
    item.discountType === 'percent' ? String(roundPercent(item.discountValue ?? 0)) : formatMoneyInput(item.discountValue ?? 0)
  );
  const [salePriceDraft, setSalePriceDraft] = useState(formatMoneyInput(item.price));
  const [quantityDraft, setQuantityDraft] = useState(item.quantity > 0 ? String(item.quantity) : '');
  const pricingRef = useRef<HTMLDivElement | null>(null);


  useEffect(() => {
    setBasePriceDraft(formatMoneyInput(item.basePrice ?? item.price));
    setDiscountTypeDraft(item.discountType ?? 'amount');
    setDiscountValueDraft(
      item.discountType === 'percent' ? String(roundPercent(item.discountValue ?? 0)) : formatMoneyInput(item.discountValue ?? 0)
    );
    setSalePriceDraft(formatMoneyInput(item.price));
    if (parseQuantityInput(quantityDraft) !== item.quantity) {
      setQuantityDraft(item.quantity > 0 ? formatQty(item.quantity) : '');
    }
  }, [item.basePrice, item.discountType, item.discountValue, item.price, item.quantity]);

  useEffect(() => {
    if (!isPricingOpen) {
      return;
    }

    const handleOutsideClick = (event: MouseEvent) => {
      if (pricingRef.current && !pricingRef.current.contains(event.target as Node)) {
        setPricingOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isPricingOpen]);

  const handleQuantityChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const sanitized = raw.replace(/[^\d.,]/g, '');
    setQuantityDraft(sanitized);
    const value = parseQuantityInput(sanitized);
    onQuantityChange(item.id, value);
  };

  const discountSummary = getLineDiscountSummary(item);
  const basePriceValue = parseMoneyInput(basePriceDraft);
  const discountValueNumber =
    discountTypeDraft === 'percent'
      ? Number(discountValueDraft.replace(',', '.')) || 0
      : parseMoneyInput(discountValueDraft);
  const salePricePreview = useMemo(() => {
    if (discountTypeDraft === 'percent') {
      return Math.max(0, Math.round(basePriceValue * (1 - Math.min(100, Math.max(0, discountValueNumber)) / 100)));
    }
    return Math.max(0, basePriceValue - Math.max(0, discountValueNumber));
  }, [basePriceValue, discountTypeDraft, discountValueNumber]);

  return (
    <div
      className="bg-white group relative flex flex-col justify-center py-2.5 px-3.5 sm:px-4 border-b border-neutral-200/80 last:border-b-0 hover:bg-neutral-50/70 transition-colors"
    >
      <div className="flex items-center justify-between gap-2.5 w-full">
        {/* Col 1: Selection, Index & Product Details */}
        <div className="flex min-w-0 flex-1 items-start gap-2 pr-2">
        {onToggleSelectForCopy && (
          <input
            type="checkbox"
            checked={selectedForCopy}
            onChange={(e) => onToggleSelectForCopy(item.id, e.target.checked)}
            aria-label={`Chọn dòng ${item.name}`}
            className="mt-1 h-3.5 w-3.5 cursor-pointer rounded border-neutral-300 text-teal-800 focus:ring-teal-700 accent-teal-800"
            title="Chọn dòng để sao chép"
          />
        )}

        <span className="w-4 shrink-0 text-center font-mono text-[13px] text-neutral-400 pt-0.5">
          {showIndex ? item.index : ''}
        </span>

        <div className="min-w-0 flex-1">
          {/* Product Name & Return/Exchange badge */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="line-clamp-2 break-words font-semibold text-neutral-900 text-[14.5px] sm:text-[15px] leading-snug tracking-[-0.01em]"
              title={item.name}
            >
              {item.name}
            </span>
            {item.lineKind && (
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                  item.lineKind === 'exchange'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300/80'
                    : 'bg-rose-50 text-rose-700 border border-rose-300/80'
                }`}
              >
                {item.lineKind === 'exchange' ? 'Hàng đổi' : 'Hàng trả'}
              </span>
            )}
          </div>

          {/* Secondary Metadata: Code • Unit • Stock • Price Book • Note Trigger */}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
            <span className="font-mono text-neutral-700 bg-neutral-100 font-medium px-1.5 py-0.5 rounded border border-neutral-200/70 shrink-0">
              {item.code}
            </span>

            {/* Packaging Unit Selector if multiple units exist */}
            {item.unitOptions && item.unitOptions.length > 1 && !isReadOnly ? (
              <div className="inline-flex items-center gap-1 shrink-0">
                <span className="text-neutral-300 select-none">•</span>
                <select
                  className="h-6 inline-flex items-center rounded border border-teal-300/80 bg-teal-50/70 px-1.5 text-xs font-bold text-teal-900 outline-none hover:border-teal-500 focus:border-teal-700 transition cursor-pointer"
                  value={item.unitId ?? item.unitOptions[0].id}
                  onChange={(e) => onUnitChange?.(item.id, e.target.value)}
                  title="Chọn đơn vị tính"
                >
                  {item.unitOptions.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : item.unit ? (
              <div className="inline-flex items-center gap-1 shrink-0">
                <span className="text-neutral-300 select-none">•</span>
                <span className="text-neutral-700 font-medium">{item.unit}</span>
              </div>
            ) : null}

            {/* Stock on Hand */}
            {item.stockOnHand !== undefined && (
              <div className="inline-flex items-center gap-1 shrink-0">
                <span className="text-neutral-300 select-none">•</span>
                <span className="text-neutral-500">Tồn: <strong className="font-semibold text-neutral-800 font-mono tabular-nums">{item.stockOnHand}</strong></span>
              </div>
            )}

            {/* Price Book Selector if available */}
            {item.priceBookOptions && item.priceBookOptions.length > 1 && !isReadOnly && (
              <div className="inline-flex items-center gap-1 shrink-0">
                <span className="text-neutral-300 select-none">•</span>
                <select
                  className="h-6 inline-flex items-center rounded border border-neutral-300 bg-neutral-50 px-1.5 text-xs font-medium text-neutral-800 outline-none hover:border-neutral-400 focus:border-teal-700 transition cursor-pointer"
                  value={item.priceBookId ?? item.priceBookOptions[0].id}
                  onChange={(e) => onPriceBookChange?.(item.id, e.target.value)}
                  title="Bảng giá"
                >
                  {item.priceBookOptions.map((pb) => (
                    <option key={pb.id} value={pb.id}>
                      {pb.name} ({formatCurrency(pb.price)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Line Note Trigger */}
            {!isReadOnly && !isNoteExpanded && (
              <button
                type="button"
                onClick={() => setIsNoteFocused(true)}
                className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-neutral-400 hover:text-teal-700 hover:underline transition shrink-0 cursor-pointer ml-0.5"
                title={`Thêm ghi chú cho ${item.name}`}
              >
                <span>+ Ghi chú</span>
              </button>
            )}
          </div>

          {/* Subtitle if available */}
          {item.subtitle && (
            <div className="mt-0.5 text-[12px] italic text-neutral-400">{item.subtitle}</div>
          )}
        </div>
      </div>

      {/* Right-aligned columns: Unit price, Stepper, Total, Delete */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3 text-right whitespace-nowrap">
        {/* Unit Price & Line Discount Popover */}
        <div
          className={`relative w-26 sm:w-30 min-w-[95px] sm:min-w-[110px] shrink-0 text-right whitespace-nowrap ${
            !isReadOnly ? 'cursor-pointer hover:bg-neutral-100 rounded px-1 -mx-1' : ''
          }`}
          ref={pricingRef}
          onClick={!isReadOnly ? () => setPricingOpen((current) => !current) : undefined}
        >
          {isReadOnly ? (
            <div className="font-mono tabular-nums text-[14px] sm:text-[14.5px] font-semibold text-neutral-800 text-right whitespace-nowrap">
              {formatMoney(item.price)} ₫
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPricingOpen((current) => !current);
              }}
              className="w-full min-h-[30px] flex items-center justify-end font-mono tabular-nums text-[15px] sm:text-[16px] font-semibold text-neutral-800 hover:text-teal-800 hover:underline cursor-pointer outline-none transition text-right whitespace-nowrap"
              title="Chỉnh sửa đơn giá / giảm giá dòng"
              aria-label={`Mở giá bán ${item.name}`}
            >
              {formatMoney(item.price)} ₫
            </button>
          )}

          {discountSummary && (
            <div
              className={`font-semibold text-rose-600 truncate mt-0.5 ${
                discountSummary.length > 8 ? 'text-[11.5px] tracking-tight' : 'text-[13px]'
              }`}
              title={discountSummary}
            >
              {discountSummary}
            </div>
          )}

          {/* Pricing Popover (Reusing existing LineItemRow logic) */}
          {!isReadOnly && isPricingOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-neutral-300 bg-white p-4 shadow-2xl text-left font-sans whitespace-normal"
            >
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor={`base-price-${item.id}`} className="block text-[13px] font-semibold text-neutral-800">
                    Đơn giá
                  </label>
                  <input
                    id={`base-price-${item.id}`}
                    type="text"
                    inputMode="numeric"
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base font-bold text-neutral-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700 tabular-nums"
                    value={basePriceDraft}
                    onFocus={(e) => e.target.select()}
                    onChange={(event) => {
                      const rawValue = event.target.value;
                      setBasePriceDraft(formatMoneyInput(rawValue));
                      onPricingChange(item.id, {
                        basePrice: parseMoneyInput(rawValue),
                        discountType: discountTypeDraft,
                        discountValue: discountValueNumber
                      });
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`discount-value-${item.id}`} className="text-[13px] font-semibold text-neutral-800">
                      Giảm giá
                    </label>
                    <div className="inline-flex overflow-hidden rounded-md border border-neutral-300">
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-bold transition cursor-pointer ${discountTypeDraft === 'amount' ? 'bg-teal-800 text-white' : 'bg-white text-neutral-700 hover:bg-neutral-50'}`}
                        onClick={() => {
                          setDiscountTypeDraft('amount');
                          onPricingChange(item.id, {
                            basePrice: basePriceValue,
                            discountType: 'amount',
                            discountValue: parseMoneyInput(discountValueDraft)
                          });
                        }}
                      >
                        VNĐ
                      </button>
                      <button
                        type="button"
                        className={`px-3 py-1.5 text-xs font-bold transition cursor-pointer ${discountTypeDraft === 'percent' ? 'bg-teal-800 text-white' : 'bg-white text-neutral-700 hover:bg-neutral-50'}`}
                        onClick={() => {
                          setDiscountTypeDraft('percent');
                          onPricingChange(item.id, {
                            basePrice: basePriceValue,
                            discountType: 'percent',
                            salePrice: parseMoneyInput(salePriceDraft)
                          });
                        }}
                      >
                        %
                      </button>
                    </div>
                  </div>
                  <input
                    id={`discount-value-${item.id}`}
                    type="text"
                    inputMode="decimal"
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700 tabular-nums"
                    value={discountValueDraft}
                    onFocus={(e) => e.target.select()}
                    onChange={(event) => {
                      const rawValue = event.target.value;
                      setDiscountValueDraft(discountTypeDraft === 'percent' ? rawValue : formatMoneyInput(rawValue));
                      onPricingChange(item.id, {
                        basePrice: basePriceValue,
                        discountType: discountTypeDraft,
                        discountValue: discountTypeDraft === 'percent' ? Number(rawValue.replace(',', '.')) || 0 : parseMoneyInput(rawValue)
                      });
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`sale-price-${item.id}`} className="block text-[13px] font-semibold text-neutral-800">
                    Giá bán
                  </label>
                  <input
                    id={`sale-price-${item.id}`}
                    type="text"
                    inputMode="numeric"
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-base font-bold text-neutral-900 outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700 tabular-nums"
                    value={salePriceDraft}
                    onFocus={(e) => e.target.select()}
                    onChange={(event) => {
                      const rawValue = event.target.value;
                      setSalePriceDraft(formatMoneyInput(rawValue));
                      onPricingChange(item.id, {
                        basePrice: basePriceValue,
                        discountType: discountTypeDraft,
                        salePrice: parseMoneyInput(rawValue)
                      });
                    }}
                  />
                </div>

                <div className="rounded-lg bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-700 border border-neutral-200">
                  Giá bán sau giảm: <span className="font-bold text-teal-900 tabular-nums text-base">{formatCurrency(salePricePreview)}</span>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-200">
                  <button
                    type="button"
                    onClick={() => setPricingOpen(false)}
                    className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPricingChange(item.id, {
                        basePrice: basePriceValue,
                        discountType: discountTypeDraft,
                        discountValue: discountValueNumber
                      });
                      setPricingOpen(false);
                    }}
                    className="rounded-lg bg-teal-800 px-5 py-2 text-sm font-bold text-white hover:bg-teal-900 transition cursor-pointer shadow-sm"
                  >
                    Áp dụng
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Compact, Ergonomic Stepper with Editable Decimal Input */}
        <div className="flex flex-col w-24 sm:w-26 items-center justify-center shrink-0">
          <div
            className={`inline-flex items-center rounded-lg border transition ${
              isReadOnly
                ? 'border-neutral-200 bg-neutral-100/70 shadow-none'
                : 'border-neutral-300 bg-white shadow-sm hover:border-neutral-400 focus-within:border-teal-700 focus-within:ring-1 focus-within:ring-teal-700/20'
            }`}
          >
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                const current = parseQuantityInput(quantityDraft);
                const next = roundQty(Math.max(1, current - 1));
                setQuantityDraft(formatQty(next));
                onQuantityChange(item.id, next);
              }}
              className={`flex h-[30px] w-7 items-center justify-center transition cursor-pointer ${
                isReadOnly
                  ? 'text-neutral-300 cursor-not-allowed'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 active:bg-neutral-200'
              }`}
              title={isReadOnly ? 'Hóa đơn chỉ xem' : 'Giảm số lượng'}
            >
              <FiMinus size={13} />
            </button>
            <input
              type="text"
              inputMode="decimal"
              readOnly={isReadOnly}
              disabled={isReadOnly}
              value={quantityDraft}
              onFocus={(e) => e.target.select()}
              onChange={handleQuantityChange}
              onBlur={() => {
                if (item.quantity > 0) {
                  setQuantityDraft(formatQty(item.quantity));
                } else {
                  setQuantityDraft('');
                }
              }}
              className={`w-10 sm:w-11 px-0.5 text-center text-[13.5px] sm:text-[14px] font-bold font-mono tabular-nums outline-none bg-transparent ${
                isReadOnly
                  ? 'text-neutral-500 cursor-not-allowed'
                  : 'text-neutral-900'
              }`}
              title={isReadOnly ? 'Hóa đơn chỉ xem' : 'Nhập số lượng'}
            />
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                const current = parseQuantityInput(quantityDraft);
                const next = roundQty(current + 1);
                setQuantityDraft(formatQty(next));
                onQuantityChange(item.id, next);
              }}
              className={`flex h-[30px] w-7 items-center justify-center transition cursor-pointer ${
                isReadOnly
                  ? 'text-neutral-300 cursor-not-allowed'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 active:bg-neutral-200'
              }`}
              title={isReadOnly ? 'Hóa đơn chỉ xem' : 'Tăng số lượng'}
            >
              <FiPlus size={13} />
            </button>
          </div>
          {(item.originQuantity !== undefined || item.quantityHint) && (
            <div
              className="text-[11.5px] font-mono font-bold text-neutral-500 mt-0.5 tabular-nums select-none tracking-tight"
              title={`Số lượng khách đã mua: ${item.originQuantity ?? item.quantityHint}`}
              data-testid="return-purchased-quantity"
            >
              /{item.originQuantity !== undefined ? item.originQuantity : (item.quantityHint ? item.quantityHint.trim().replace(/^\/+\s*/, '') : '')}
            </div>
          )}
        </div>

        {/* Total Price */}
        <div className="w-28 sm:w-32 shrink-0 font-mono tabular-nums text-[14.5px] sm:text-[15px] font-bold text-neutral-950 text-right whitespace-nowrap">
          {formatMoney(item.total != null ? item.total : multiplyQtyPrice(item.price, item.quantity))} ₫
        </div>

        {/* Actions: Add/Duplicate line (+) & Delete line (trash) */}
        <div className="shrink-0 flex items-center justify-center w-16 sm:w-20">
          {isReadOnly ? (
            <button
              type="button"
              disabled
              title="Hóa đơn đã hoàn thành (không thể xóa dòng)"
              aria-label={`Xóa ${item.name} (chỉ xem)`}
              className="flex h-[30px] w-7.5 items-center justify-center rounded-lg text-neutral-300 cursor-not-allowed"
            >
              <FiTrash2 size={15} />
            </button>
          ) : (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onDuplicate(item.id)}
                title={`Thêm dòng ${item.name}`}
                aria-label={`Nhân bản ${item.name}`}
                className="flex h-[30px] w-7.5 items-center justify-center rounded-md border border-neutral-200/90 bg-white text-neutral-600 hover:border-teal-500 hover:text-teal-700 hover:bg-neutral-50 active:bg-neutral-100 transition-all cursor-pointer shadow-sm"
              >
                <FiPlus size={15} className="stroke-[2.5]" />
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                title={`Xóa ${item.name}`}
                aria-label={`Xóa ${item.name}`}
                className="flex h-[30px] w-7.5 items-center justify-center rounded-md border border-transparent text-neutral-400 hover:border-neutral-200 hover:bg-neutral-50 hover:text-rose-600 active:bg-neutral-100 transition-all cursor-pointer"
              >
                <FiTrash2 size={15} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>

      {/* Expanded Line Note Row: cleanly aligned under product details */}
      <div className={`pl-8 sm:pl-9 pr-2 w-full transition-all duration-150 ${isNoteExpanded ? 'mt-1.5 opacity-100' : 'h-0 overflow-hidden opacity-0 pointer-events-none m-0 p-0'}`}>
        <label className="flex items-center gap-1.5 text-[12.5px] text-neutral-500 w-full group/note">
          <span className="shrink-0 italic font-medium text-neutral-500">Ghi chú:</span>
          <input
            type="text"
            value={item.note || ''}
            disabled={isReadOnly}
            onChange={(event) => onNoteChange(item.id, event.target.value)}
            onFocus={() => setIsNoteFocused(true)}
            onBlur={() => setIsNoteFocused(false)}
            className="flex-1 min-w-0 rounded border border-neutral-200/90 hover:border-neutral-300 focus:border-teal-600 focus:bg-white bg-neutral-50/50 px-2 py-0.5 text-[12.5px] sm:text-[13px] font-medium text-neutral-800 leading-normal outline-none placeholder:text-neutral-400 placeholder:italic transition shadow-none focus:ring-1 focus:ring-teal-600/20"
            placeholder="Nhập ghi chú cho dòng hàng"
            title={item.note || 'Ghi chú dòng hàng'}
          />
        </label>
      </div>
    </div>
  );
}
