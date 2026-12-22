type OrderNoteProps = {
  placeholder?: string;
  value?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
};

export function OrderNote({ placeholder = 'Ghi chú đơn hàng', value = '', disabled = false, onChange }: OrderNoteProps) {
  return (
    <div className="flex items-center gap-2 rounded bg-white p-3 text-sm italic text-slate-400 shadow-sm">
      <span>✎</span>
      <input
        type="text"
        placeholder={placeholder}
        className="w-full bg-transparent outline-none disabled:cursor-not-allowed text-base md:text-sm text-slate-700"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </div>
  );
}
