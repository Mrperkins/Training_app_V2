import { Component, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { reportClientError } from '@/lib/monitor';
import { Button } from '@/components/ui/button';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error) {
    console.error('Error caught by boundary:', error);
    reportClientError(error);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen bg-background flex items-center justify-center px-4"
          data-testid="error-boundary-container"
        >
          <div className="max-w-md w-full">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center">
                <AlertTriangle className="h-6 w-6 text-destructive" data-testid="icon-error-alert" />
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-bold" data-testid="text-error-heading">
                  Something went wrong
                </h1>
                {this.state.error && (
                  <p
                    className="text-sm text-muted-foreground"
                    data-testid="text-error-message"
                  >
                    {this.state.error.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 w-full pt-4">
                <Button
                  onClick={this.handleReload}
                  className="w-full"
                  data-testid="button-error-try-again"
                >
                  Try Again
                </Button>
                <Button
                  onClick={this.handleGoHome}
                  variant="outline"
                  className="w-full"
                  data-testid="button-error-go-home"
                >
                  Go Home
                </Button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
