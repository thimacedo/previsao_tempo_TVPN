import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Ocorreu um erro inesperado na interface.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Application ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-surface border border-hairline rounded-lg p-6 space-y-4">
            <h1 className="font-editorial text-2xl font-semibold text-ink">
              Algo interrompeu o painel
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Ocorreu uma falha ao processar os dados. Você pode recarregar o painel para
              continuar operando normalmente.
            </p>
            <div className="p-3 bg-paper border border-hairline rounded-md font-mono text-xs text-ink-muted break-words max-h-36 overflow-y-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink/90 rounded-md cursor-pointer"
            >
              Recarregar Boletim TempoRN
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
