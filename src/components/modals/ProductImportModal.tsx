import { useEffect, useMemo, useState } from 'react';
import { FiAlertCircle, FiCheckCircle, FiFilePlus } from 'react-icons/fi';
import { commitProductImport, previewProductImport } from '../../lib/api';
import type { Product } from '../../types/sales';

type ProductImportModalProps = {
  onClose: () => void;
  onImported: (items: Product[]) => void;
};

type ImportRow = Record<string, string>;
type ImportError = { row: number; field: string; message: string };

const columnAliases: Record<string, string> = {
  ma: 'code', 'ma hang': 'code', mahang: 'code', code: 'code',
  ten: 'name', 'ten hang': 'name', tenhang: 'name', name: 'name',
  nhom: 'category', 'nhom hang': 'category', category: 'category',
  donvi: 'unit', 'don vi': 'unit', unit: 'unit',
  giaban: 'basePrice', 'gia ban': 'basePrice', gia: 'basePrice', price: 'basePrice',
  tonkho: 'stockOnHand', 'ton kho': 'stockOnHand', ton: 'stockOnHand', stock: 'stockOnHand',
  barcode: 'barcode', 'ma vach': 'barcode', mavach: 'barcode'
};

function normalizeHeader(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseDelimited(text: string): ImportRow[] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delimiter).map((header) => columnAliases[normalizeHeader(header)] ?? normalizeHeader(header));

  return lines.slice(1).map((line) => {
    const values = line.split(delimiter);
    return Object.fromEntries(headers.map((header, index) => [header, values[index]?.trim() ?? '']));
  });
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string) || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, 'utf-8');
  });
}

function coerceRows(rows: ImportRow[]) {
  return rows.map((row) => ({
    ...row,
    basePrice: row.basePrice === '' || row.basePrice === undefined ? undefined : Number(String(row.basePrice).replace(/[^\d.-]/g, '')),
    stockOnHand: row.stockOnHand === '' || row.stockOnHand === undefined ? undefined : Number(String(row.stockOnHand).replace(/[^\d.-]/g, ''))
  }));
}

export function ProductImportModal({ onClose, onImported }: ProductImportModalProps) {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [previewItems, setPreviewItems] = useState<Product[]>([]);
  const [errors, setErrors] = useState<ImportError[]>([]);
  const [status, setStatus] = useState('');
  const [isBusy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [isDragging, setDragging] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    const originalOverscroll = document.body.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehaviorY = originalOverscroll;
    };
  }, []);

  const coercedRows = useMemo(() => coerceRows(rows), [rows]);

  const handleFile = async (file: File | null) => {
    setStatus('');
    setErrors([]);
    setPreviewItems([]);
    if (!file) {
      setRows([]);
      setFileName('');
      setFileSize('');
      return;
    }

    setFileName(file.name);
    setFileSize(file.size > 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`);

    const text = await readFileText(file);
    const parsedRows = parseDelimited(text);
    setRows(parsedRows);
    if (!parsedRows.length) {
      setErrors([{ row: 1, field: 'file', message: 'File phải có dòng tiêu đề và ít nhất một dòng hàng hóa.' }]);
      return;
    }

    setBusy(true);
    try {
      const preview = await previewProductImport(coerceRows(parsedRows));
      setPreviewItems(preview.items);
      setErrors(preview.errors);
      setStatus(preview.ok ? `Đã đọc ${preview.items.length} hàng hóa hợp lệ.` : 'File còn lỗi, chưa thể nhập.');
    } catch (error) {
      setErrors([{ row: 0, field: 'api', message: error instanceof Error ? error.message : 'Không thể kiểm tra file import.' }]);
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    setBusy(true);
    setStatus('');
    try {
      const imported = await commitProductImport(coercedRows);
      onImported(imported);
      setStatus(`Đã nhập ${imported.length} hàng hóa.`);
      onClose();
    } catch (error) {
      setErrors([{ row: 0, field: 'api', message: error instanceof Error ? error.message : 'Không thể nhập hàng hóa.' }]);
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = !isBusy && rows.length > 0 && errors.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nhập hàng hóa"
      className="fixed inset-0 z-[120] bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 select-none text-[13px] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#F2F2F7] rounded-[24px] border border-[#E5E5EA] shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Header: Hủy (trái) - Tiêu đề (giữa) */}
        <header className="h-[52px] px-4 bg-white border-b border-[#E5E5EA] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="ios-press text-[#007AFF] hover:text-[#0056B3] active:opacity-70 text-[15px] font-medium cursor-pointer transition-opacity"
          >
            Hủy
          </button>

          <h2 className="font-bold text-[16px] text-[#1C1C1E] tracking-tight">Nhập hàng hóa từ file</h2>

          <div className="w-[32px]" aria-hidden="true" />
        </header>

        {/* 2. Nội dung Form / Dropzone & Preview */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
          {/* Dropzone File */}
          <div className="bg-white rounded-[16px] border border-[#E5E5EA] p-4 shadow-sm">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFile(file);
              }}
              className={`block rounded-[12px] border-2 border-dashed p-6 text-center cursor-pointer transition ${
                isDragging
                  ? 'border-[#007AFF] bg-[#007AFF]/5'
                  : 'border-[#C7C7CC] hover:border-[#007AFF] bg-[#F2F2F7]/50 hover:bg-[#007AFF]/5'
              }`}
            >
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                className="hidden"
                disabled={isBusy}
                onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
              />
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-full bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center">
                  <FiFilePlus size={24} />
                </div>
                {fileName ? (
                  <div>
                    <p className="text-[14px] font-semibold text-[#1C1C1E]">{fileName}</p>
                    <p className="text-[12px] text-[#8E8E93] mt-0.5">{fileSize} • Nhấn để chọn file khác</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-[14px] font-semibold text-[#1C1C1E]">Chọn file CSV / TSV hàng hóa</p>
                    <p className="text-[12px] text-[#8E8E93] mt-0.5">Kéo thả file vào đây hoặc bấm để chọn file từ máy</p>
                  </div>
                )}
              </div>
            </label>
          </div>

          {/* Banner thông báo trạng thái hợp lệ */}
          {status && errors.length === 0 && (
            <div className="rounded-[14px] border border-[#34C759]/20 bg-[#34C759]/10 px-3.5 py-2.5 flex items-center gap-2 text-[13px] font-semibold text-[#248A3D] animate-in fade-in duration-150">
              <FiCheckCircle size={16} className="shrink-0" />
              <span>{status}</span>
            </div>
          )}

          {/* Danh sách lỗi nếu có */}
          {errors.length > 0 && (
            <div className="rounded-[14px] border border-[#FF3B30]/20 bg-[#FF3B30]/10 p-3.5 text-[13px] text-[#D70015] animate-in fade-in duration-150">
              <div className="flex items-center gap-1.5 font-bold text-[#FF3B30] mb-1.5">
                <FiAlertCircle size={16} className="shrink-0" />
                <span>Phát hiện {errors.length} lỗi trong file</span>
              </div>
              <ul className="max-h-36 list-disc overflow-y-auto pl-5 space-y-1 text-[12px] text-[#D70015]/90 custom-scrollbar">
                {errors.map((error, index) => (
                  <li key={`${error.row}-${error.field}-${index}`}>
                    Dòng {error.row || '-'} ({error.field}): {error.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Bảng xem trước dữ liệu */}
          {previewItems.length > 0 && (
            <div className="bg-white rounded-[16px] border border-[#E5E5EA] overflow-hidden shadow-sm">
              <div className="h-[36px] bg-[#F2F2F7] px-3.5 border-b border-[#E5E5EA] flex items-center justify-between">
                <span className="text-[11.5px] font-bold text-[#8E8E93] uppercase tracking-wider">
                  Xem trước ({previewItems.length} hàng hóa)
                </span>
              </div>
              <div className="grid grid-cols-[110px_minmax(180px,1fr)_110px_100px_90px] bg-black/[0.02] px-3.5 py-2 text-[11.5px] font-semibold text-[#8E8E93] uppercase tracking-wider border-b border-[#E5E5EA]">
                <div>Mã hàng</div>
                <div>Tên hàng</div>
                <div>Nhóm</div>
                <div className="text-right">Giá bán</div>
                <div className="text-right">Tồn kho</div>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[#E5E5EA] custom-scrollbar">
                {previewItems.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-[110px_minmax(180px,1fr)_110px_100px_90px] px-3.5 py-2 text-[13px] hover:bg-black/[0.015] transition-colors"
                  >
                    <div className="font-semibold text-[#007AFF] truncate">{item.code}</div>
                    <div className="font-medium text-[#1C1C1E] truncate">{item.name}</div>
                    <div className="text-[#636366] truncate">{item.category || '-'}</div>
                    <div className="text-right font-semibold text-[#1C1C1E] tabular-nums">
                      {item.basePrice.toLocaleString('vi-VN')}
                    </div>
                    <div className="text-right text-[#636366] tabular-nums">
                      {item.stockOnHand.toLocaleString('vi-VN')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3. Footer */}
        <footer className="h-[52px] px-4 bg-white border-t border-[#E5E5EA] flex items-center justify-between shrink-0">
          <div className="text-[12px] text-[#8E8E93]">
            Hỗ trợ file CSV, TSV (mã hóa UTF-8)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="ios-press h-[34px] px-3.5 rounded-[10px] bg-black/[0.05] hover:bg-black/[0.08] text-[#1C1C1E] font-semibold text-[13px] transition cursor-pointer"
              onClick={onClose}
            >
              Đóng
            </button>
            <button
              type="button"
              className="ios-press h-[34px] px-4 rounded-[10px] bg-[#007AFF] hover:bg-[#0056B3] active:opacity-70 text-white font-semibold text-[13px] shadow-sm shadow-blue-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              disabled={!canSubmit}
              onClick={() => void handleCommit()}
            >
              {isBusy ? 'Đang xử lý...' : 'Nhập'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
