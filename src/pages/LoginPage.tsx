import React, { useState } from 'react';
import { listTenants, login } from '../lib/api';
import { FiAlertCircle, FiEye, FiEyeOff } from 'react-icons/fi';
import { EziSaleLogo } from '../components/common/EziSaleLogo';

export interface LoginPageProps {
  sessionExpired?: boolean;
  initialError?: string;
}

export function LoginPage({ sessionExpired = false, initialError = '' }: LoginPageProps = {}) {
  // Username is strictly initialized to empty string.
  // Never default to 'admin_cs01' or auto-fill any facility/account credentials on initial load.
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [error, setError] = useState(() => {
    if (initialError) return initialError;
    if (sessionExpired) return 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.';
    return '';
  });
  const [loading, setLoading] = useState(false);
  const [forgotPasswordHint, setForgotPasswordHint] = useState(false);
  const [availableStores, setAvailableStores] = useState<string[]>(['CS01', 'CS02']);

  React.useEffect(() => {
    if (sessionExpired && !error) {
      setError('Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.');
    }
  }, [sessionExpired]);

  React.useEffect(() => {
    let cancelled = false;
    void listTenants()
      .then((tenants) => {
        if (cancelled || !Array.isArray(tenants)) return;
        const codes = tenants
          .map((t: any) => String(t?.code || '').trim().toUpperCase())
          .filter((code: string) => code && code !== 'ADMIN');
        if (codes.length > 0) {
          setAvailableStores(codes);
        }
      })
      .catch(() => {
        // Fallback to CS01/CS02 when offline or mocked
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Intelligently determine which store facility the user belongs to (supports CS01, CS02, CS03, ...).
   */
  const resolveStoreForUser = (userCode: string): string => {
    const normalized = userCode.trim().toLowerCase();
    if (normalized === 'owner' || normalized === 'admin' || normalized.startsWith('owner')) {
      return 'ADMIN';
    }
    const csMatch = normalized.match(/cs0?(\d{1,2})\b/);
    if (csMatch) {
      const padded = `CS${csMatch[1].padStart(2, '0')}`;
      if (availableStores.includes(padded)) return padded;
    }
    if (normalized.includes('admin_cs02')) {
      return 'CS02';
    }
    if (normalized.includes('admin_cs01')) {
      return 'CS01';
    }
    const saved = typeof window !== 'undefined' ? localStorage.getItem('pos_store_code') : null;
    if (saved && availableStores.includes(saved.toUpperCase())) {
      return saved.toUpperCase();
    }
    return availableStores[0] || 'CS01';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = username.trim();
    const trimmedPassword = password.trim();

    if (!trimmedUser) {
      setError('Vui lòng nhập tên đăng nhập.');
      return;
    }
    if (!trimmedPassword) {
      setError('Vui lòng nhập mật khẩu.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const preferredStore = resolveStoreForUser(trimmedUser);

      // 1. Attempt authentication with preferred store
      try {
        await login(preferredStore, trimmedUser, trimmedPassword);
      } catch (firstErr: any) {
        // 2. Seamless fallback across all configured facilities (CS01, CS02, CS03, ...)
        if (preferredStore !== 'ADMIN') {
          const fallbackStores = availableStores.filter((code) => code !== preferredStore);
          let authenticated = false;
          for (const fallbackStore of fallbackStores) {
            try {
              await login(fallbackStore, trimmedUser, trimmedPassword);
              authenticated = true;
              break;
            } catch {
              // Try next configured store
            }
          }
          if (!authenticated) {
            throw firstErr;
          }
        } else {
          throw firstErr;
        }
      }

      if (typeof window !== 'undefined') {
        localStorage.removeItem('pos_saved_username');
      }
    } catch (err: any) {
      setError(err?.message || 'Tên đăng nhập hoặc mật khẩu không chính xác.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      className="h-screen h-dvh max-h-screen w-screen overflow-hidden flex flex-col lg:flex-row select-none font-sans"
      data-testid="login-page"
    >
      {/* =========================================================================
           CỘT TRÁI (50%): HERO BRANDING EZISALE & DẢI SÓNG XANH PHÁT SÁNG
           ========================================================================= */}
      <div className="relative w-full lg:w-1/2 ezisale-hero-bg text-white flex flex-col justify-between p-6 sm:p-8 lg:p-12 overflow-hidden h-auto lg:h-full shrink-0">
        {/* LỚP NỀN: CÁC DẢI SÓNG NGHỆ THUẬT PHÁT SÁNG (GLOWING BLUE & TEAL WAVES) */}
        <div className="absolute inset-0 pointer-events-none z-0">
          {/* Chữ Watermark chìm 'EziSale' mờ ảo ở giữa nền */}
          <div className="absolute top-[48%] left-[-4%] text-[90px] sm:text-[130px] font-extrabold text-blue-500/[0.04] select-none tracking-tight hidden lg:block">
            EziSale
          </div>

          {/* SVG Vector các cánh cong lượn phát sáng viền xanh hoàng gia & xanh ngọc */}
          <svg
            className="absolute inset-0 w-full h-full object-cover"
            viewBox="0 0 800 900"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <filter id="eziGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <linearGradient id="ezWaveGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#007AFF" stopOpacity="0.35" />
                <stop offset="70%" stopColor="#0284c7" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#030712" stopOpacity="0.9" />
              </linearGradient>

              <linearGradient id="ezWaveGrad2" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#30B0C7" stopOpacity="0.35" />
                <stop offset="60%" stopColor="#007AFF" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#020617" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            {/* Cánh cong lớn 1 */}
            <path
              d="M-100 350 C 150 200, 350 450, 850 220 L 850 950 L -100 950 Z"
              fill="url(#ezWaveGrad1)"
            />
            <path
              d="M-100 350 C 150 200, 350 450, 850 220"
              stroke="#007AFF"
              strokeWidth="2.5"
              filter="url(#eziGlow)"
            />

            {/* Cánh cong 2 (Vòng uốn lượn trung tâm ánh xanh ngọc) */}
            <path
              d="M-50 680 C 180 500, 300 750, 600 520 C 720 420, 820 450, 850 480 L 850 950 L -50 950 Z"
              fill="url(#ezWaveGrad2)"
            />
            <path
              d="M-50 680 C 180 500, 300 750, 600 520 C 720 420, 820 450, 850 480"
              stroke="#30B0C7"
              strokeWidth="3"
              filter="url(#eziGlow)"
            />

            {/* Cánh cong 3 ở góc dưới cùng */}
            <path
              d="M-50 820 C 120 700, 220 900, 500 720 C 650 620, 750 850, 850 880"
              stroke="#007AFF"
              strokeWidth="2"
              filter="url(#eziGlow)"
            />

            {/* Đường line phụ điểm xuyết chiều sâu */}
            <path
              d="M-100 480 C 50 350, 220 580, 500 400"
              stroke="#0284c7"
              strokeWidth="1.5"
              strokeDasharray="6,4"
              opacity="0.6"
            />
            <path
              d="M100 900 C 250 780, 320 850, 450 950"
              stroke="#38bdf8"
              strokeWidth="3"
              filter="url(#eziGlow)"
            />
          </svg>
        </div>

        {/* 1. Header: Logo EziSALE */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {/* Squircle Icon EZ nhận diện thương hiệu */}
            <EziSaleLogo size={36} className="rounded-[11px]" />
            <span className="text-2xl font-bold tracking-tight text-white font-sans">EziSALE</span>
          </div>
        </div>

        {/* 2. Trung tâm: Headline & Slogan Tiếng Việt */}
        <div className="relative z-10 max-w-lg my-auto hidden lg:block">
          <h1 className="text-3xl sm:text-4xl lg:text-[38px] font-bold text-white tracking-tight leading-[1.25]">
            Nền tảng quản lý bán hàng & kết nối chuỗi cung ứng doanh nghiệp.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 font-normal mt-3.5 leading-relaxed max-w-md">
            Giải pháp quản trị bán lẻ và kho vận tin cậy hàng đầu cho các doanh nghiệp tiên phong.
          </p>
        </div>

        {/* 3. Chân trang: Dòng bản quyền Tiếng Việt 2026 */}
        <div className="relative z-10 text-xs text-slate-400 font-normal tracking-wide hidden lg:block">
          Bản quyền © 2026 EziSale Store. Bảo lưu mọi quyền
        </div>
      </div>

      {/* =========================================================================
           CỘT PHẢI (50%): FORM ĐĂNG NHẬP TINH GỌN (CHỈ CẦN ĐĂNG NHẬP, ĐÃ BỎ SIGN UP & GOOGLE)
           ========================================================================= */}
      <div className="w-full lg:w-1/2 bg-[#f4f5f7] flex items-center justify-center p-4 sm:p-6 lg:p-8 flex-1 h-full overflow-hidden">
        <div className="w-full max-w-[340px] sm:max-w-[360px] flex flex-col items-center my-auto">
          {/* Tiêu đề Chào mừng Tiếng Việt */}
          <div className="text-center mb-4 sm:mb-5">
            <h2 className="text-2xl sm:text-[26px] font-bold text-[#1e293b] tracking-tight">
              Chào mừng trở lại!
            </h2>
            <p className="text-xs sm:text-[13px] text-[#64748b] mt-1 font-medium">
              Đăng nhập vào hệ thống để tiếp tục làm việc
            </p>
          </div>

          {/* Form đăng nhập thông tin */}
          <form onSubmit={handleSubmit} className="w-full space-y-3.5">
            {error && (
              <div className="p-3 sm:p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-start gap-2.5">
                <FiAlertCircle className="shrink-0 text-rose-600 mt-0.5" size={16} />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            {/* 1. Ô nhập: Tên đăng nhập hoặc Email */}
            <div>
              <label htmlFor="usernameInput" className="block text-xs font-semibold text-[#334155] mb-1.5 pl-0.5">
                Tên đăng nhập hoặc Email
              </label>
              <input
                type="text"
                id="usernameInput"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập hoặc email..."
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                className="w-full h-[42px] px-3.5 text-base sm:text-[13px] bg-white border border-slate-200/90 rounded-[11px] text-slate-800 font-medium placeholder:text-slate-400 focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 shadow-sm transition-all"
              />
            </div>

            {/* 2. Ô nhập: Mật khẩu */}
            <div>
              <div className="flex items-center justify-between mb-1.5 pl-0.5">
                <label htmlFor="passwordInput" className="block text-xs font-semibold text-[#334155]">
                  Mật khẩu
                </label>
                <button
                  type="button"
                  onClick={() => setForgotPasswordHint((v) => !v)}
                  className="text-[11.5px] font-medium text-[#007AFF] hover:underline cursor-pointer"
                >
                  Quên mật khẩu?
                </button>
              </div>
              {forgotPasswordHint && (
                <div className="mb-2 rounded-[10px] bg-blue-50 border border-blue-200 px-3 py-2 text-[12px] text-blue-800">
                  Vui lòng liên hệ Quản trị viên cơ sở hoặc Ban Quản Trị Hệ Thống để đặt lại mật khẩu.
                </div>
              )}
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="passwordInput"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu của bạn..."
                  autoComplete="current-password"
                  className="w-full h-[42px] pl-3.5 pr-10 text-base sm:text-[13px] bg-white border border-slate-200/90 rounded-[11px] text-slate-800 font-medium placeholder:text-slate-400 focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 shadow-sm transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 focus:outline-none cursor-pointer"
                  title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                </button>
              </div>
            </div>

            {/* 3. Tùy chọn Ghi nhớ tài khoản */}
            <div className="flex items-center pl-0.5 pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#64748b] font-medium">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(e) => setRememberSession(e.target.checked)}
                  className="w-4 h-4 rounded-[4px] border-slate-300 text-[#007AFF] focus:ring-[#007AFF] cursor-pointer accent-[#007AFF]"
                />
                <span>Duy trì đăng nhập ca làm việc</span>
              </label>
            </div>

            {/* 4. Nút Đăng nhập chính (Màu xanh thương hiệu Gradient EziSale) */}
            <button
              type="submit"
              disabled={loading}
              className="btn-press w-full min-h-[48px] h-[48px] rounded-[11px] bg-gradient-to-r from-[#007AFF] to-[#0056B3] hover:from-[#0056B3] hover:to-[#004899] text-white text-xs sm:text-[13.5px] font-bold shadow-md shadow-blue-500/25 flex items-center justify-center transition-all cursor-pointer mt-2.5 disabled:opacity-50"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  Đang đăng nhập...
                </span>
              ) : (
                'Đăng nhập'
              )}
            </button>
          </form>

          {/* Chân trang hỗ trợ */}
          <div className="mt-5 sm:mt-6 text-center text-xs text-slate-400 font-medium">
            Hệ thống bán hàng EziSale POS • Hotline hỗ trợ: <strong className="text-slate-600 font-mono">0845128288</strong>
          </div>
        </div>
      </div>
    </main>
  );
}
