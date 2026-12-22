import React, { useState, useEffect } from 'react';
import { FiMinus, FiPlus, FiTrash2, FiEdit3, FiDollarSign, FiX, FiCheck, FiCopy } from 'react-icons/fi';
import type { LineDiscountType, LineItem } from '../../types/sales';
import { parseQuantityInput } from '../../lib/pos';
import { formatMoney, formatQty, multiplyQtyPrice, roundQty, roundPercent } from '../../lib/format';
import { MobileSwipeableRow } from './MobileSwipeableRow';

type MobileLineItemCardProps = {
  item: LineItem;
  onQuantityChange: (itemId: string, value: number) => void;
  onPriceChange: (itemId: string, value: number) => void;
  onPricingChange?: (
    itemId: string,
    pricing: {
      basePrice?: number;
      salePrice?: number;
      discountType?: LineDiscountType;
      discountValue?: number;
    }
  ) => void;
  onNoteChange: (itemId: string, value: string) => void;
  onRemove: (itemId: string) => void;
  onDuplicate?: (itemId: string) => void;
  onUnitChange?: (itemId: string, unitId: string) => void;
  isReadOnly?: boolean;
};

export function MobileLineItemCard({
  item,
  onQuantityChange,
  onPriceChange,
  onPricingChange,
  onUnitChange,
  onNoteChange,
  onRemove,
  onDuplicate,
  isReadOnly = false
}: MobileLineItemCardProps) {
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [isEditingPrice, setIsEditingPrice] = useState(false);

  const initialBasePrice = item.basePrice ?? item.price ?? 0;
  const [priceDraft, setPriceDraft] = useState(initialBasePrice > 0 ? initialBasePrice.toLocaleString('vi-VN') : '');
  const [discountTypeDraft, setDiscountTypeDraft] = useState<LineDiscountType>(item.discountType ?? 'amount');
  const [discountValueDraft, setDiscountValueDraft] = useState(
    item.discountValue && item.discountValue > 0
      ? item.discountType === 'percent'
        ? String(roundPercent(item.discountValue))
        : item.discountValue.toLocaleString('vi-VN')
      : ''
  );

  useEffect(() => {
    const currentBase = item.basePrice ?? item.price ?? 0;
    setPriceDraft(currentBase > 0 ? currentBase.toLocaleString('vi-VN') : '');
    setDiscountTypeDraft(item.discountType ?? 'amount');
    setDiscountValueDraft(
      item.discountValue && item.discountValue > 0
        ? item.discountType === 'percent'
          ? String(roundPercent(item.discountValue))
          : item.discountValue.toLocaleString('vi-VN')
        : ''
    );
  }, [item.basePrice, item.price, item.discountType, item.discountValue]);

  const lineTotal = item.total != null ? item.total : multiplyQtyPrice(item.price ?? 0, item.quantity ?? 1);

  const handleDecrease = () => {
    if (isReadOnly) return;
    if (item.quantity <= 1) {
      onRemove(item.id);
    } else {
      onQuantityChange(item.id, roundQty(Math.max(1, item.quantity - 1)));
    }
  };

  const handleIncrease = () => {
    if (isReadOnly) return;
    onQuantityChange(item.id, roundQty(item.quantity + 1));
  };

  const handleSavePricing = () => {
    const basePriceNum = Number(priceDraft.replace(/[^\d]/g, '')) || 0;
    const discountNum = discountTypeDraft === 'percent'
      ? parseFloat(discountValueDraft) || 0
      : Number(discountValueDraft.replace(/[^\d]/g, '')) || 0;

    if (onPricingChange) {
      onPricingChange(item.id, {
        basePrice: basePriceNum,
        discountType: discountTypeDraft,
        discountValue: discountNum
      });
    } else if (onPriceChange) {
      const netPrice = discountTypeDraft === 'percent'
        ? Math.max(0, Math.round(basePriceNum * (1 - discountNum / 100)))
        : Math.max(0, basePriceNum - discountNum);
      onPriceChange(item.id, netPrice);
    }
    setIsEditingPrice(false);
  };

  return (
    <MobileSwipeableRow
      id={item.id}
      disabled={isReadOnly}
      onEdit={() => setIsEditingPrice(true)}
      onDelete={() => onRemove(item.id)}
    >
      <div className="ios-mobile-card relative px-3.5 py-2.5 transition">
      {/* Top Row: Name and Total */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-[#1C1C1E] text-[14.5px] leading-[1.35] line-clamp-2">
              {item.name}
            </span>
            {item.unit && (
              <span className="rounded-md bg-[#F2F2F7] px-1.5 py-0.5 text-[11.5px] font-medium text-[#6E6E73] shrink-0">
                {item.unit}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-[#6E6E73] flex-wrap">
            {item.code && <span className="font-mono text-[11.5px] font-medium text-[#6E6E73]">{item.code} •</span>}
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => !isReadOnly && setIsEditingPrice(!isEditingPrice)}
              className="inline-flex items-center gap-1 font-semibold text-[#1C1C1E] num-display active:text-[#007AFF] cursor-pointer disabled:cursor-default"
              title="Bấm để chỉnh sửa đơn giá / giảm giá"
            >
              <span>{formatMoney(item.price ?? 0)} ₫</span>
              {item.basePrice && item.basePrice > (item.price ?? 0) && (
                <span className="line-through text-[#8E8E93] text-[11.5px] font-normal">{formatMoney(item.basePrice)} ₫</span>
              )}
            </button>
            {item.discountValue && item.discountValue > 0 ? (
              <span className="rounded-md bg-[#FF3B30]/10 px-1.5 py-0.5 text-[11.5px] font-semibold text-[#D70015]">
                -{item.discountType === 'percent' ? `${formatQty(roundPercent(item.discountValue), { useDot: true })}%` : `${formatMoney(item.discountValue)} ₫`}
              </span>
            ) : null}
            {item.unitOptions && item.unitOptions.length > 1 && !isReadOnly ? (
              <span className="inline-flex items-center gap-1">
                <span>/</span>
                <select
                  data-testid="mobile-unit-select"
                  className="h-8 inline-flex items-center rounded-lg border border-[#007AFF]/25 bg-[#007AFF]/[0.08] px-2 text-xs font-semibold text-[#007AFF] outline-none focus:border-[#007AFF] transition cursor-pointer"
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
              </span>
            ) : (
              <span>/ {item.unit || 'món'}</span>
            )}
          </div>
        </div>

        {/* Line Total */}
        <div className="shrink-0 text-right pl-1">
          <div className="text-[15px] font-bold text-[#1C1C1E] num-display leading-[1.35]">
            {formatMoney(lineTotal ?? 0)} ₫
          </div>
        </div>
      </div>

      {/* Pricing / Discount Inline Edit Panel */}
      {isEditingPrice && !isReadOnly && (
        <div className="mt-2.5 rounded-xl border border-[#007AFF]/20 bg-[#F2F2F7] p-3 space-y-2.5 shadow-sm animate-in fade-in duration-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#007AFF] flex items-center gap-1">
              <FiDollarSign size={13} />
              <span>Sửa giá &amp; Giảm giá</span>
            </span>
            <button
              type="button"
              onClick={() => setIsEditingPrice(false)}
              className="text-neutral-400 hover:text-neutral-700 p-1"
              aria-label="Đóng sửa giá"
            >
              <FiX size={15} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            {/* Header row: Labels & Type Toggle */}
            <div className="flex h-6 items-center">
              <label htmlFor={`mobile-price-${item.id}`} className="text-[11px] font-bold text-neutral-600 truncate">
                Đơn giá (₫)
              </label>
            </div>

            <div className="flex h-6 items-center justify-between gap-1">
              <label htmlFor={`mobile-discount-${item.id}`} className="text-[11px] font-bold text-neutral-600 truncate">
                Giảm giá
              </label>
              <div className="inline-flex h-6 items-center rounded-md border border-neutral-300 bg-white p-0.5 text-[11px] font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => setDiscountTypeDraft('amount')}
                  className={`h-full px-1.5 flex items-center justify-center rounded transition cursor-pointer ${discountTypeDraft === 'amount' ? 'bg-[#007AFF] text-white shadow-sm' : 'text-neutral-600'}`}
                >
                  ₫
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountTypeDraft('percent')}
                  className={`h-full px-1.5 flex items-center justify-center rounded transition cursor-pointer ${discountTypeDraft === 'percent' ? 'bg-[#007AFF] text-white shadow-sm' : 'text-neutral-600'}`}
                >
                  %
                </button>
              </div>
            </div>

            {/* Input row: Both inputs share identical row height, padding, borders, and position */}
            <div>
              <input
                id={`mobile-price-${item.id}`}
                data-testid="mobile-line-price-input"
                type="text"
                inputMode="numeric"
                value={priceDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '');
                  setPriceDraft(raw ? Number(raw).toLocaleString('vi-VN') : '');
                }}
                className="w-full h-10 rounded-lg border border-neutral-300 bg-white px-2.5 font-mono font-bold text-sm text-neutral-900 outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20"
                placeholder="0"
              />
            </div>

            <div>
              <input
                id={`mobile-discount-${item.id}`}
                data-testid="mobile-line-discount-input"
                type="text"
                inputMode={discountTypeDraft === 'percent' ? 'decimal' : 'numeric'}
                value={discountValueDraft}
                onChange={(e) => {
                  if (discountTypeDraft === 'percent') {
                    const val = e.target.value.replace(/[^\d.]/g, '');
                    setDiscountValueDraft(val);
                  } else {
                    const raw = e.target.value.replace(/[^\d]/g, '');
                    setDiscountValueDraft(raw ? Number(raw).toLocaleString('vi-VN') : '');
                  }
                }}
                className="w-full h-10 rounded-lg border border-neutral-300 bg-white px-2.5 font-mono font-bold text-sm text-neutral-900 outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20"
                placeholder="0"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end gap-2 pt-1 border-t border-black/[0.08]">
            <button
              type="button"
              onClick={() => setIsEditingPrice(false)}
              className="h-8 px-3 rounded-lg border border-neutral-300 bg-white text-xs font-bold text-neutral-700 active:bg-neutral-100"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSavePricing}
              className="h-8 px-3.5 rounded-lg bg-[#007AFF] text-xs font-bold text-white shadow-sm active:bg-[#0056B3] flex items-center gap-1"
            >
              <FiCheck size={14} />
              <span>Áp dụng</span>
            </button>
          </div>
        </div>
      )}

      {/* Note view/input */}
      {item.note && !isEditingNote && (
        <div
          onClick={() => !isReadOnly && setIsEditingNote(true)}
          className="mt-2 flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50/90 border border-amber-200/60 px-2.5 py-1.5 rounded-lg cursor-pointer"
        >
          <FiEdit3 size={12} className="shrink-0 text-amber-700" />
          <span className="truncate italic font-medium">{item.note}</span>
        </div>
      )}

      {isEditingNote && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="text"
            value={item.note || ''}
            onChange={(e) => onNoteChange(item.id, e.target.value)}
            placeholder="Ghi chú món (vd: ít đường, mang về)..."
            className="flex-1 h-10 rounded-lg border border-neutral-300 px-3 text-base md:text-sm text-neutral-900 outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF]/20"
            autoFocus
            onBlur={() => setIsEditingNote(false)}
            onKeyDown={(e) => e.key === 'Enter' && setIsEditingNote(false)}
          />
          <button
            type="button"
            onClick={() => setIsEditingNote(false)}
            className="h-10 rounded-lg bg-neutral-100 px-3.5 text-xs font-bold text-neutral-700 active:bg-neutral-200"
          >
            Lưu
          </button>
        </div>
      )}

      {/* Bottom Row: Stepper and Action Controls (Zero 375px crowding) */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
        {/* Action Trigger Buttons */}
        <div className="flex items-center gap-1">
          {!item.note && !isEditingNote && !isReadOnly && (
            <button
              type="button"
              onClick={() => setIsEditingNote(true)}
              className="ios-press flex min-h-[34px] items-center gap-1 text-[12px] font-semibold text-[#6E6E73] active:text-[#007AFF] px-2 rounded-lg active:bg-[#007AFF]/10 transition cursor-pointer"
            >
              <FiEdit3 size={12} aria-hidden="true" />
              <span>Ghi chú</span>
            </button>
          )}

          {!isEditingPrice && !isReadOnly && (
            <button
              type="button"
              onClick={() => setIsEditingPrice(true)}
              className="ios-press flex min-h-[34px] items-center gap-1 text-[12px] font-semibold text-[#6E6E73] active:text-[#007AFF] px-2 rounded-lg active:bg-[#007AFF]/10 transition cursor-pointer"
              title="Sửa giá hoặc giảm giá dòng"
            >
              <FiDollarSign size={12} aria-hidden="true" />
              <span>Sửa giá</span>
            </button>
          )}
        </div>

        {/* Ergonomic iOS Touch Stepper */}
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          {onDuplicate && !isReadOnly && (
            <button
              type="button"
              onClick={() => onDuplicate(item.id)}
              className="ios-press flex h-11 w-11 min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-[#F2F2F7] text-[#6E6E73] active:text-[#007AFF] active:bg-[#007AFF]/[0.12] transition cursor-pointer"
              title="Sao chép mặt hàng"
              aria-label={`Nhân bản ${item.name}`}
            >
              <FiCopy size={15} aria-hidden="true" />
            </button>
          )}

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              className="ios-press flex h-11 w-11 min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-[#F2F2F7] text-[#6E6E73] active:text-[#D70015] active:bg-[#FF3B30]/[0.12] transition cursor-pointer"
              title="Xóa món"
              aria-label="Xóa món"
            >
              <FiTrash2 size={15} aria-hidden="true" />
            </button>
          )}

          {/* Stepper (- , Qty , +) */}
          <div className="flex flex-col items-center">
            <div className="flex items-center rounded-full border border-black/[0.06] bg-[#F2F2F7] p-0.5">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={handleDecrease}
                className="ios-press flex h-11 w-11 min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white text-[#1C1C1E] shadow-sm active:bg-neutral-200 transition cursor-pointer disabled:opacity-40"
                aria-label="Giảm số lượng"
              >
                <FiMinus size={15} aria-hidden="true" />
              </button>

              <input
                type="text"
                inputMode="decimal"
                readOnly={isReadOnly}
                value={item.quantity > 0 ? formatQty(item.quantity) : '1'}
                onChange={(e) => {
                  const parsed = parseQuantityInput(e.target.value);
                  if (parsed > 0) onQuantityChange(item.id, parsed);
                }}
                className="w-12 h-11 text-center num-display font-bold text-base text-[#1C1C1E] bg-transparent outline-none"
              />

              <button
                type="button"
                disabled={isReadOnly}
                onClick={handleIncrease}
                className="ios-press flex h-11 w-11 min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white text-[#1C1C1E] shadow-sm active:bg-neutral-200 transition cursor-pointer disabled:opacity-40"
                aria-label="Tăng số lượng"
              >
                <FiPlus size={15} aria-hidden="true" />
              </button>
            </div>
            {(item.originQuantity !== undefined || item.quantityHint) && (
              <div
                className="text-[12px] num-display font-semibold text-[#6E6E73] mt-0.5 select-none tracking-tight"
                title={`Số lượng khách đã mua: ${item.originQuantity ?? item.quantityHint}`}
                data-testid="return-purchased-quantity"
              >
                /{item.originQuantity !== undefined ? item.originQuantity : (item.quantityHint ? item.quantityHint.trim().replace(/^\/+\s*/, '') : '')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    </MobileSwipeableRow>
  );
}
