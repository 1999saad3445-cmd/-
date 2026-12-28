import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-[#0B1020] px-4 text-[#F4F7FB]"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#151D30] p-6 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF7B83]/15 text-[#FF7B83]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-lg font-bold">هەڵەیەک ڕوویدا</h1>
            <p className="mt-2 text-sm text-[#9BA8BC]">
              تکایە پەڕەکە نوێ بکەرەوە بۆ بەردەوامبوون لە بەکارهێنانی ستۆدیۆی دەنگساز.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#22C58B] px-5 py-2.5 text-sm font-bold text-[#0B1020] transition-colors hover:bg-[#1FB680]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>نوێکردنەوەی پەڕە</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
