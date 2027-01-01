import React, { Suspense, useMemo, useState } from 'react';

/**
 * Um módulo carregado sob demanda só é baixado quando a tela que o utiliza é aberta.
 * Se a rede falhar, a tela inicial continua funcional: o erro fica restrito à área
 * carregada dinamicamente e pode ser tentado novamente.
 */
type LazyModule<Component extends React.ComponentType<any>> = () => Promise<{ default: Component }>;

const DEFAULT_RETRY_DELAY_MS = 300;
const DEFAULT_ATTEMPTS = 2;

/**
 * Cria um componente `React.lazy` que tenta baixar o chunk mais de uma vez antes de
 * desistir. Uma falha transitória de rede não deve exigir recarregar a página.
 */
export function lazyWithRetry<Component extends React.ComponentType<any>>(
  load: LazyModule<Component>,
  options: { attempts?: number; delayMs?: number } = {}
): React.LazyExoticComponent<Component> {
  const attempts = Math.max(1, options.attempts ?? DEFAULT_ATTEMPTS);
  const delayMs = options.delayMs ?? DEFAULT_RETRY_DELAY_MS;

  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await load();
      } catch (error) {
        lastError = error;
        if (attempt < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }
    throw lastError;
  });
}

interface ChunkErrorBoundaryProps {
  label: string;
  onRetry: () => void;
  onDismiss?: () => void;
  overlay?: boolean;
  children: React.ReactNode;
}

interface ChunkErrorBoundaryState {
  failed: boolean;
  /** placeholder: true quando o erro indica bundle obsoleto (chunk 404 após rebuild). */
  stale: boolean;
}

function isStaleChunkError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  // Erros genéricos de rede ("Failed to fetch") são transitórios e recuperáveis
  // com "Tentar novamente"; só URLs de assets com hash (chunk obsoleto após um
  // rebuild durante a página aberta) são irrecuperáveis sem recarregar.
  return /\/assets\/[^\s"']*-[A-Za-z0-9_-]+\.js|dynamically imported module.*assets\/|loading chunk [\w-]+ failed/i.test(text);
}

/** Isola a falha de download de um chunk: o restante da aplicação continua montado. */
class ChunkErrorBoundary extends React.Component<ChunkErrorBoundaryProps, ChunkErrorBoundaryState> {
  state: ChunkErrorBoundaryState = { failed: false, stale: false };

  static getDerivedStateFromError(error: Error): ChunkErrorBoundaryState {
    return { failed: true, stale: isStaleChunkError(error) };
  }

  render() {
    if (!this.state.failed) return this.props.children;

    const alert = (
      <div
        role="alert"
        aria-live="assertive"
        data-live-kind="error"
        className="flex flex-col items-center gap-2 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-center text-sm text-red-800 shadow-lg dark:border-red-800 dark:bg-red-950 dark:text-red-200"
      >
        <span className="font-bold">Não foi possível carregar {this.props.label}.</span>
        <span>
          {this.state.stale
            ? 'Esta página foi aberta com uma versão antiga do aplicativo. Recarregue para baixar a versão atual.'
            : 'Verifique sua conexão e tente novamente.'}
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {this.state.stale ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white transition-colors hover:bg-red-700"
            >
              Recarregar página
            </button>
          ) : (
            <button
              type="button"
              onClick={() => this.props.onRetry()}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white transition-colors hover:bg-red-700"
            >
              Tentar novamente
            </button>
          )}
          {this.props.onDismiss && (
            <button
              type="button"
              onClick={() => this.props.onDismiss?.()}
              className="rounded-lg bg-gray-600 px-4 py-2 font-bold text-white transition-colors hover:bg-gray-700"
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    );

    if (!this.props.overlay) return alert;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md">{alert}</div>
      </div>
    );
  }
}

function LazyLoadingFallback({ label, overlay }: { label: string; overlay?: boolean }) {
  const status = (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-live-kind="info"
      className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-indigo-700 shadow-lg dark:bg-slate-800 dark:text-indigo-200"
    >
      <span
        aria-hidden="true"
        className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent motion-reduce:animate-none"
      />
      Carregando {label}…
    </div>
  );

  if (!overlay) return <div className="flex w-full justify-center p-4">{status}</div>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      {status}
    </div>
  );
}

interface LazyBoundaryProps<Component extends React.ComponentType<any>> {
  /** Nome apresentado ao usuário, ex.: "o reprodutor de replay". */
  label: string;
  /** Importação dinâmica estável (definida fora do componente). */
  load: LazyModule<Component>;
  /** Renderiza o componente já carregado. */
  render: (Component: React.LazyExoticComponent<Component>) => React.ReactNode;
  /** Fallback e erro como sobreposição de modal. */
  overlay?: boolean;
  /** Ação opcional de fechar no estado de erro. */
  onDismiss?: () => void;
  /** Ajustes da nova tentativa (útil em testes com atraso zero). */
  loadOptions?: { attempts?: number; delayMs?: number };
}

/**
 * Suspense + ErrorBoundary para uma tela carregada sob demanda.
 * Cada tentativa cria um novo `React.lazy`, de modo que "Tentar novamente" realmente
 * reexecuta a importação dinâmica em vez de repetir a promessa já rejeitada.
 */
export function LazyBoundary<Component extends React.ComponentType<any>>({
  label,
  load,
  render,
  overlay,
  onDismiss,
  loadOptions
}: LazyBoundaryProps<Component>) {
  const [attempt, setAttempt] = useState(0);
  const attempts = loadOptions?.attempts;
  const delayMs = loadOptions?.delayMs;
  const LazyComponent = useMemo(
    () => lazyWithRetry(load, { attempts, delayMs }),
    [load, attempt, attempts, delayMs]
  );

  return (
    <ChunkErrorBoundary
      key={attempt}
      label={label}
      overlay={overlay}
      onDismiss={onDismiss}
      onRetry={() => setAttempt((value) => value + 1)}
    >
      <Suspense fallback={<LazyLoadingFallback label={label} overlay={overlay} />}>
        {render(LazyComponent)}
      </Suspense>
    </ChunkErrorBoundary>
  );
}
