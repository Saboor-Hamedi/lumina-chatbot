import React from 'react';
import { RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class Studio3DErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected 3D rendering error',
    };
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="w-full h-full flex items-center justify-center p-6 bg-[#F4F6FA] dark:bg-[#131620] text-[#181B20] dark:text-[#ECEFF4]">
        <div className="max-w-sm w-full rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#151923] p-5 text-center shadow-lg">
          <h3 className="text-sm font-semibold">3D Studio paused</h3>
          <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
            {this.state.message || 'The 3D viewport hit a graphics hiccup.'}
          </p>
          <button
            type="button"
            onClick={this.handleRecover}
            className="mt-4 h-8 px-3.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reload 3D View</span>
          </button>
        </div>
      </div>
    );
  }
}
