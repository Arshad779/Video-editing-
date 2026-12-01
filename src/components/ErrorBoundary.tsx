import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred in ReelStudio.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ReelStudio ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b0e13] text-[#f1f3f8] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#141922] border border-[#2a3342] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#ff4d2e] to-[#ff9340] grid place-items-center font-bold text-white">
                !
              </div>
              <div>
                <h1 className="text-lg font-bold">ReelStudio encountered an issue</h1>
                <p className="text-xs text-[#8f9bb0]">
                  Your local IndexedDB projects remain safe.
                </p>
              </div>
            </div>
            <pre className="text-xs bg-[#0b0e13] border border-[#2a3342] rounded-xl p-3 overflow-auto max-h-48 text-[#ff8b78] whitespace-pre-wrap break-all">
              {this.state.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#ff4d2e] to-[#ff9340] cursor-pointer"
            >
              Reload ReelStudio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
