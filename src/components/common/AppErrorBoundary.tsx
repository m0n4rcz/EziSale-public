import React from 'react';

export interface AppErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional value whose change automatically resets any caught error state (e.g. active route/page). */
  resetKey?: string | number;
  /** Optional custom callback to return user to POS home screen. */
  onNavigateHome?: () => void;
  scopeLabel?: string;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * React Error Boundary preventing white-screen crashes in production if a view or lazy chunk fails.
 */
export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Lỗi không xác định khi hiển thị giao diện.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[AppErrorBoundary]', error, info?.componentStack);
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isChunkError = /loading chunk|dynamically imported module|failed to fetch/i.test(this.state.errorMessage);

    return (
      <div
        role="alert"
        className="flex min-h-[60vh] w-full items-center justify-center bg-[#F2F2F7] p-4 sm:p-6"
      >
        <div className="w-full max-w-md rounded-[24px] border border-black/[0.08] bg-white p-6 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/10 text-[#D70015]">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
              />
            </svg>
          </div>
          <h2 className="text-[17px] font-bold text-[#1C1C1E]">
            {isChunkError ? 'Không thể tải màn hình này' : 'Đã xảy ra sự cố hiển thị'}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-[#636366]">
            {isChunkError
              ? 'Kết nối mạng bị gián đoạn hoặc hệ thống vừa cập nhật phiên bản mới. Vui lòng thử tải lại.'
              : `${this.props.scopeLabel ? `Khu vực ${this.props.scopeLabel} gặp lỗi ngoài ý muốn. ` : ''}Dữ liệu đã lưu trên máy chủ vẫn an toàn.`}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReset}
              className="ios-press rounded-[12px] border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-[13px] font-semibold text-[#1C1C1E] hover:bg-black/[0.08]"
            >
              Thử lại
            </button>
            {this.props.onNavigateHome && (
              <button
                type="button"
                onClick={() => {
                  this.handleReset();
                  this.props.onNavigateHome?.();
                }}
                className="ios-press rounded-[12px] border border-[#007AFF]/20 bg-[#007AFF]/10 px-4 py-2 text-[13px] font-semibold text-[#007AFF] hover:bg-[#007AFF]/15"
              >
                Về Bán hàng
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="ios-press rounded-[12px] bg-[#007AFF] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#0066CC]"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
