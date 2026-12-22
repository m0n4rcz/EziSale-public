import React, { useMemo, useState, useRef, useEffect } from 'react';
import { normalizeSearchText } from '../../lib/text';
import type { ProductPayload } from '../../types/sales';

type ProductCreateModalProps = {
  onClose: () => void;
  onSubmit: (payload: ProductPayload) => void | Promise<void>;
  isSubmitting?: boolean;
  existingCategories?: string[];
};

function formatDisplayNumber(val: string | number): string {
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '0';
  return parseInt(digits, 10).toLocaleString('vi-VN');
}

function parseRawDigits(val: string): string {
  const digits = val.replace(/\D/g, '');
  return digits || '0';
}

export function ProductCreateModal({
  onClose,
  onSubmit,
  isSubmitting = false,
  existingCategories = []
}: ProductCreateModalProps) {
  const [form, setForm] = useState({
    code: '',
    name: '',
    barcode: '',
    unit: 'cái',
    basePrice: '0',
    wholesalePrice: '0',
    stockOnHand: '0',
    category: '',
    brand: '',
    location: '',
    weight: '0',
    minStock: '0',
    maxStock: '0',
    boxUnitName: '',
    boxConversionRate: '',
    boxPrice: '0',
    description: ''
  });

  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const categoryContainerRef = useRef<HTMLDivElement>(null);

  // Close category dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (categoryContainerRef.current && !categoryContainerRef.current.contains(e.target as Node)) {
        setIsCategoryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter existing categories for smart autocomplete
  const filteredCategories = useMemo(() => {
    if (!form.category) return existingCategories;
    const normalized = normalizeSearchText(form.category);
    return existingCategories.filter((c) => normalizeSearchText(c).includes(normalized));
  }, [form.category, existingCategories]);

  // Construct payload conforming to ProductPayload
  const payload = useMemo<ProductPayload>(() => {
    const basePrice = Number(form.basePrice) || 0;
    const unitName = form.unit.trim() || 'cái';

    const units = [
      {
        id: 'unit-1',
        name: unitName,
        conversionRate: 1,
        barcode: form.barcode.trim(),
        price: basePrice,
        isBase: true
      }
    ];

    if (form.boxUnitName.trim() && Number(form.boxConversionRate) > 1) {
      units.push({
        id: 'unit-2',
        name: form.boxUnitName.trim(),
        conversionRate: Number(form.boxConversionRate),
        barcode: '',
        price: Number(form.boxPrice) || 0,
        isBase: false
      });
    }

    const priceBooks = [
      {
        id: 'retail',
        name: 'Giá bán lẻ',
        price: basePrice
      }
    ];

    if (Number(form.wholesalePrice) > 0) {
      priceBooks.push({
        id: 'wholesale',
        name: 'Giá sỉ',
        price: Number(form.wholesalePrice)
      });
    }

    return {
      code: form.code.trim(),
      name: form.name.trim(),
      productType: 'goods',
      barcode: form.barcode.trim(),
      unit: unitName,
      basePrice,
      category: form.category.trim(),
      brand: form.brand.trim(),
      location: form.location.trim(),
      description: form.description.trim(),
      weight: Number(form.weight) || 0,
      minStock: Number(form.minStock) || 0,
      maxStock: Number(form.maxStock) || 0,
      stockOnHand: Number(form.stockOnHand) || 0,
      active: true,
      images: [],
      units,
      priceBooks,
      comboItems: []
    };
  }, [form]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !form.name.trim()) return;
    await onSubmit(payload);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tạo hàng hóa"
      className="fixed inset-0 z-[9999] bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 select-none text-[13px] animate-in fade-in duration-150"
    >
      {/* Modal Container chuẩn iPadOS / SwiftUI Form */}
      <div className="w-full max-w-[500px] bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150">
        
        {/* 1. THANH ĐIỀU HƯỚNG APPLE (HỦY BÊN TRÁI - TIÊU ĐỀ Ở GIỮA - LƯU BÊN PHẢI) */}
        <header className="h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0">
          <button
            type="button"
            aria-label="Bỏ qua"
            onClick={onClose}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 text-[15px] font-medium transition cursor-pointer"
          >
            Hủy
          </button>

          <h2 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">Thêm hàng hóa</h2>

          <button
            type="submit"
            form="product-create-form"
            disabled={isSubmitting || !form.name.trim()}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 disabled:text-[#8E8E93] disabled:cursor-not-allowed text-[15px] font-bold transition cursor-pointer"
          >
            {isSubmitting ? 'Đang lưu...' : 'Lưu'}
          </button>
        </header>

        {/* 2. NỘI DUNG FORM DẠNG DANH SÁCH APPLE (MỖI DÒNG MỘT DỮ LIỆU RÕ RÀNG) */}
        <form
          id="product-create-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar"
        >
          {/* PHẦN 1: THÔNG TIN BÁN HÀNG CƠ BẢN */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Bán hàng & Kho cơ bản
            </span>

            <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden shadow-sm">
              {/* Tên hàng */}
              <div className="flex items-center px-3.5 py-3">
                <span className="w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0">
                  Tên hàng <span className="text-[#FF3B30]">*</span>
                </span>
                <input
                  type="text"
                  id="prodName"
                  required
                  autoFocus
                  placeholder="Bắt buộc"
                  value={form.name}
                  onChange={(e) => setForm((curr) => ({ ...curr, name: e.target.value }))}
                  className="w-full bg-transparent text-[14px] font-semibold text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] placeholder:font-normal"
                />
              </div>

              {/* Giá bán lẻ */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0">Giá bán lẻ</span>
                <div className="flex-1 flex items-center justify-end">
                  <input
                    type="text"
                    inputMode="numeric"
                    id="prodPrice"
                    value={formatDisplayNumber(form.basePrice)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setForm((curr) => ({ ...curr, basePrice: parseRawDigits(e.target.value) }))}
                    className="w-full bg-transparent text-right font-bold text-[15px] text-[#007AFF] tabular-nums focus:outline-none"
                  />
                  <span className="text-[#8E8E93] font-medium ml-1.5 text-[12.5px]">₫</span>
                </div>
              </div>

              {/* Giá bán sỉ */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0">Giá bán sỉ</span>
                <div className="flex-1 flex items-center justify-end">
                  <input
                    type="text"
                    inputMode="numeric"
                    id="prodWholesale"
                    value={formatDisplayNumber(form.wholesalePrice)}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setForm((curr) => ({ ...curr, wholesalePrice: parseRawDigits(e.target.value) }))}
                    className="w-full bg-transparent text-right font-semibold text-[14px] text-[#1C1C1E] tabular-nums focus:outline-none"
                  />
                  <span className="text-[#8E8E93] font-medium ml-1.5 text-[12.5px]">₫</span>
                </div>
              </div>

              {/* Tồn ban đầu */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0">Tồn ban đầu</span>
                <input
                  type="text"
                  inputMode="numeric"
                  id="prodStock"
                  value={formatDisplayNumber(form.stockOnHand)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setForm((curr) => ({ ...curr, stockOnHand: parseRawDigits(e.target.value) }))}
                  className="w-full bg-transparent text-right font-bold text-[14px] text-[#1C1C1E] tabular-nums focus:outline-none"
                />
              </div>

              {/* Đơn vị tính gốc */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#1C1C1E] shrink-0">Đơn vị tính</span>
                <input
                  type="text"
                  id="prodUnit"
                  value={form.unit}
                  onChange={(e) => setForm((curr) => ({ ...curr, unit: e.target.value }))}
                  placeholder="cái, kg, bao, thùng..."
                  className="w-full bg-transparent text-right font-semibold text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] placeholder:font-normal"
                />
              </div>
            </div>
          </div>

          {/* PHẦN 2: ĐỊNH DANH & PHÂN LOẠI */}
          <div>
            <span className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-3 mb-1.5 block">
              Mã hàng & Phân loại
            </span>

            <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-visible shadow-sm">
              {/* Mã SKU */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#636366] shrink-0">Mã hàng (SKU)</span>
                <input
                  type="text"
                  id="prodSku"
                  placeholder="Để trống để tự tạo mã"
                  value={form.code}
                  onChange={(e) => setForm((curr) => ({ ...curr, code: e.target.value }))}
                  className="w-full bg-transparent font-mono text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>

              {/* Mã vạch */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#636366] shrink-0">Mã vạch</span>
                <input
                  type="text"
                  id="prodBarcode"
                  placeholder="Quét hoặc nhập mã vạch"
                  value={form.barcode}
                  onChange={(e) => setForm((curr) => ({ ...curr, barcode: e.target.value }))}
                  className="w-full bg-transparent font-mono text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>

              {/* Nhóm hàng */}
              <div className="flex items-center px-3.5 py-2.5 relative" ref={categoryContainerRef}>
                <span className="w-28 text-[13.5px] font-medium text-[#636366] shrink-0">Nhóm hàng</span>
                <div className="relative flex-1">
                  <input
                    type="text"
                    id="prodGroup"
                    placeholder="Gạch, Thiết bị vệ sinh..."
                    value={form.category}
                    onFocus={() => setIsCategoryOpen(true)}
                    onChange={(e) => {
                      setForm((curr) => ({ ...curr, category: e.target.value }));
                      setIsCategoryOpen(true);
                    }}
                    className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                  />
                  {isCategoryOpen && (form.category || existingCategories.length > 0) && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 max-h-44 overflow-y-auto rounded-[12px] border border-[#E5E5EA] bg-white shadow-xl z-50 p-1 divide-y divide-black/[0.04]">
                      {filteredCategories.length > 0 ? (
                        filteredCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className="w-full px-3 py-2 text-left text-[13px] font-medium text-[#1C1C1E] hover:bg-black/[0.04] rounded-[8px] transition cursor-pointer"
                            onClick={() => {
                              setForm((curr) => ({ ...curr, category: cat }));
                              setIsCategoryOpen(false);
                            }}
                          >
                            {cat}
                          </button>
                        ))
                      ) : (
                        <div className="px-3 py-2 text-[12px] text-[#8E8E93] italic">
                          Tạo nhóm mới: <span className="font-semibold text-[#007AFF]">"{form.category}"</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Thương hiệu */}
              <div className="flex items-center px-3.5 py-2.5">
                <span className="w-28 text-[13.5px] font-medium text-[#636366] shrink-0">Thương hiệu</span>
                <input
                  type="text"
                  id="prodBrand"
                  placeholder="Prime, Inax, Weber..."
                  value={form.brand}
                  onChange={(e) => setForm((curr) => ({ ...curr, brand: e.target.value }))}
                  className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                />
              </div>
            </div>
          </div>

          {/* PHẦN 3: THÔNG TIN NÂNG CAO (MỞ RỘNG KHI CẦN) */}
          <div>
            <button
              type="button"
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
              className="ios-press w-full flex items-center justify-between px-3 py-2 text-[#007AFF] text-[13px] font-semibold cursor-pointer"
            >
              <span id="advToggleText">
                {isAdvancedOpen
                  ? '− Thu gọn thông tin mở rộng'
                  : '+ Thêm thông tin mở rộng (Vị trí, định mức, quy đổi)'}
              </span>
              <span id="advToggleIcon" className="text-xs">
                {isAdvancedOpen ? '▲' : '▼'}
              </span>
            </button>

            {isAdvancedOpen && (
              <div id="advancedSection" className="mt-1.5 space-y-3 animate-in fade-in duration-100">
                {/* Vị trí & Định mức tồn */}
                <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden shadow-sm">
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Vị trí kho</span>
                    <input
                      type="text"
                      id="prodLocation"
                      placeholder="Dãy A, Kệ 2..."
                      value={form.location}
                      onChange={(e) => setForm((curr) => ({ ...curr, location: e.target.value }))}
                      className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                    />
                  </div>
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Trọng lượng (kg)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      id="prodWeight"
                      value={formatDisplayNumber(form.weight)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setForm((curr) => ({ ...curr, weight: parseRawDigits(e.target.value) }))}
                      className="w-full bg-transparent text-right text-[13px] text-[#1C1C1E] focus:outline-none tabular-nums"
                    />
                  </div>
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Tồn tối thiểu</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      id="prodMinStock"
                      value={formatDisplayNumber(form.minStock)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setForm((curr) => ({ ...curr, minStock: parseRawDigits(e.target.value) }))}
                      className="w-full bg-transparent text-right text-[13px] text-[#1C1C1E] focus:outline-none tabular-nums"
                    />
                  </div>
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Tồn tối đa</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      id="prodMaxStock"
                      value={formatDisplayNumber(form.maxStock)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setForm((curr) => ({ ...curr, maxStock: parseRawDigits(e.target.value) }))}
                      className="w-full bg-transparent text-right text-[13px] text-[#1C1C1E] focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                {/* Đơn vị quy đổi */}
                <div className="bg-white rounded-[16px] border border-[#E5E5EA] divide-y divide-[#E5E5EA] overflow-hidden shadow-sm">
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Đơn vị quy đổi</span>
                    <input
                      type="text"
                      id="prodBoxUnit"
                      placeholder="Ví dụ: Thùng, Bao..."
                      value={form.boxUnitName}
                      onChange={(e) => setForm((curr) => ({ ...curr, boxUnitName: e.target.value }))}
                      className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC]"
                    />
                  </div>
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Tỷ lệ quy đổi</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      id="prodBoxRate"
                      placeholder="1 Thùng = bao nhiêu cái?"
                      value={form.boxConversionRate}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setForm((curr) => ({ ...curr, boxConversionRate: parseRawDigits(e.target.value) }))}
                      className="w-full bg-transparent text-right text-[13px] text-[#1C1C1E] focus:outline-none placeholder:text-[#C7C7CC] tabular-nums"
                    />
                  </div>
                  <div className="flex items-center px-3.5 py-2.5">
                    <span className="w-28 text-[13px] text-[#636366] shrink-0">Giá bán quy đổi</span>
                    <div className="flex-1 flex items-center justify-end">
                      <input
                        type="text"
                        inputMode="numeric"
                        id="prodBoxPrice"
                        value={formatDisplayNumber(form.boxPrice)}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setForm((curr) => ({ ...curr, boxPrice: parseRawDigits(e.target.value) }))}
                        className="w-full bg-transparent text-right text-[13px] text-[#1C1C1E] focus:outline-none tabular-nums"
                      />
                      <span className="text-[#8E8E93] font-medium ml-1.5 text-[12px]">₫</span>
                    </div>
                  </div>
                </div>

                {/* Ghi chú / Mô tả */}
                <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-3 shadow-sm">
                  <textarea
                    rows={2}
                    id="prodDescription"
                    placeholder="Ghi chú chi tiết cho sản phẩm này..."
                    value={form.description}
                    onChange={(e) => setForm((curr) => ({ ...curr, description: e.target.value }))}
                    className="w-full bg-transparent text-[13px] text-[#1C1C1E] focus:outline-none resize-none placeholder:text-[#C7C7CC] custom-scrollbar"
                  />
                </div>
              </div>
            )}
          </div>
        </form>

        {/* 3. CHÂN TRANG ĐƠN GIẢN */}
        <footer className="h-10 px-4 bg-white border-t border-[#E5E5EA] flex items-center justify-between text-[11.5px] text-[#8E8E93] shrink-0">
          <span>
            Dấu <strong className="text-[#FF3B30]">*</strong> là bắt buộc
          </span>
          <span>Mặc định: Hàng hóa bán lẻ</span>
        </footer>
      </div>
    </div>
  );
}
