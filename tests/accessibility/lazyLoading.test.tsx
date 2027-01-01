/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LazyBoundary, lazyWithRetry } from '../../components/LazyBoundary';

const Content: React.FC = () => <p>tela carregada</p>;

type Module = { default: React.ComponentType };

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe('carregamento sob demanda das telas pesadas', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderBoundary = (props: {
    load: () => Promise<Module>;
    overlay?: boolean;
    onDismiss?: () => void;
    attempts?: number;
  }) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <LazyBoundary
          label="a tela de teste"
          load={props.load}
          overlay={props.overlay}
          onDismiss={props.onDismiss}
          loadOptions={{ attempts: props.attempts ?? 1, delayMs: 0 }}
          render={(Loaded) => <Loaded />}
        />,
      );
    });
  };

  it('mostra um fallback acessível enquanto o chunk não chega', async () => {
    let resolveImport!: (module: Module) => void;
    const load = vi.fn(
      () => new Promise<Module>((resolve) => { resolveImport = resolve; }),
    );

    renderBoundary({ load });

    const status = document.querySelector<HTMLElement>('[role="status"]');
    expect(status).not.toBeNull();
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toContain('Carregando a tela de teste');

    await act(async () => {
      resolveImport({ default: Content });
    });

    expect(document.body.textContent).toContain('tela carregada');
    expect(document.querySelector('[role="status"]')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('exibe erro compreensível e não derruba o restante da tela quando o chunk falha', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn(() => Promise.reject(new Error('Failed to fetch dynamically imported module')));

    renderBoundary({ load });
    await flush();

    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Não foi possível carregar a tela de teste');
    expect(alert?.textContent).toContain('Verifique sua conexão e tente novamente');
    expect(container.textContent).not.toContain('tela carregada');
    expect(consoleError).toHaveBeenCalled();
  });

  it('recupera o chunk ao clicar em "Tentar novamente"', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
      .mockResolvedValue({ default: Content });

    renderBoundary({ load });
    await flush();

    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert).not.toBeNull();

    const retry = Array.from(alert!.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Tentar novamente'));
    expect(retry).toBeDefined();

    await act(async () => {
      retry!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.textContent).toContain('tela carregada');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('tenta baixar o chunk novamente antes de mostrar erro', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('falha transitória'))
      .mockResolvedValue({ default: Content });

    renderBoundary({ load, attempts: 2 });
    await flush();

    expect(document.body.textContent).toContain('tela carregada');
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('erro de chunk obsoleto (dinâmico) oferece "Recarregar página" em vez de repetir o download condenado', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn(() => Promise.reject(new Error('Failed to fetch dynamically imported module: http://localhost/assets/BattleSummaryScreen-abcDEF123.js')));

    renderBoundary({ load });
    await flush();

    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Não foi possível carregar a tela de teste');
    expect(alert?.textContent).toContain('versão antiga do aplicativo');
    expect(alert?.textContent).not.toContain('Verifique sua conexão');

    const buttons = Array.from(alert!.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons.some((t) => t?.includes('Recarregar página'))).toBe(true);
    expect(buttons.some((t) => t?.includes('Tentar novamente'))).toBe(false);
    consoleError.mockRestore();
  });

  it('oferece fechar a sobreposição de erro sem sair da configuração', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onDismiss = vi.fn();
    const load = vi.fn(() => Promise.reject(new Error('chunk indisponível')));

    renderBoundary({ load, overlay: true, onDismiss });
    await flush();

    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.closest('.fixed.inset-0')).not.toBeNull();

    const dismiss = Array.from(alert!.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Fechar'));
    expect(dismiss).toBeDefined();
    await act(async () => { dismiss!.click(); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('lazyWithRetry repete a importação e devolve o módulo na segunda tentativa', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('falha transitória'))
      .mockResolvedValue({ default: Content });
    const Lazy = lazyWithRetry(load, { attempts: 2, delayMs: 0 });

    act(() => {
      root = createRoot(container);
      root.render(<Lazy />);
    });
    await flush();

    expect(document.body.textContent).toContain('tela carregada');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
