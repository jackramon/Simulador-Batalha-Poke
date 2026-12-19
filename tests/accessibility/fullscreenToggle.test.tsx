/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FullscreenButton } from '../../components/FullscreenButton';
import { BattleHeader } from '../../components/BattleLayout';

// Hotfix UX-05: botão de tela cheia pela Web Fullscreen API.
// Cobre: presença nas duas telas, estado inicial, entrada/saída pelo botão e
// pelo evento fullscreenchange, ausência de suporte, rejeição de
// requestFullscreen e preservação dos controles de áudio/tema.

let container: HTMLDivElement;
let root: Root | undefined;
let fullscreenElement: Element | null;
let requestFullscreenMock: ReturnType<typeof vi.fn>;
let exitFullscreenMock: ReturnType<typeof vi.fn>;

const instalarFullscreenAPI = ({ suportado = true } = {}) => {
  fullscreenElement = null;
  requestFullscreenMock = vi.fn().mockResolvedValue(undefined);
  exitFullscreenMock = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(document, 'fullscreenEnabled', {
    configurable: true,
    get: () => suportado,
  });
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreenElement,
  });
  Object.defineProperty(document, 'exitFullscreen', {
    configurable: true,
    writable: true,
    value: exitFullscreenMock,
  });
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    writable: true,
    value: requestFullscreenMock,
  });
};

const removerFullscreenAPI = () => {
  delete (document as any).fullscreenEnabled;
  delete (document as any).fullscreenElement;
  delete (document as any).exitFullscreen;
  delete (document.documentElement as any).requestFullscreen;
};

const dispararFullscreenChange = (elemento: Element | null) => {
  fullscreenElement = elemento;
  act(() => {
    document.dispatchEvent(new Event('fullscreenchange'));
  });
};

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  instalarFullscreenAPI();
});

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  removerFullscreenAPI();
  vi.restoreAllMocks();
});

const renderizar = (elemento: React.ReactElement) => {
  act(() => {
    root = createRoot(container);
    root.render(elemento);
  });
};

const botao = () =>
  container.querySelector<HTMLButtonElement>('button[data-fullscreen-toggle]');

const renderizarCabecalho = () => {
  renderizar(
    <BattleHeader
      turn={1}
      weather="none"
      weatherTurns={0}
      terrain="none"
      terrainTurns={0}
      trickRoom={false}
      trickRoomTurns={0}
      gravityTurns={0}
      wonderRoomTurns={0}
      magicRoomTurns={0}
      p1Hazards={{ stealthRock: false, spikes: 0, stickyWeb: false, toxicSpikes: 0, reflect: 0, lightScreen: 0, auroraVeil: 0, tailwind: 0, safeguard: 0, mist: 0, luckyChant: 0 }}
      p2Hazards={{ stealthRock: false, spikes: 0, stickyWeb: false, toxicSpikes: 0, reflect: 0, lightScreen: 0, auroraVeil: 0, tailwind: 0, safeguard: 0, mist: 0, luckyChant: 0 }}
      onToggleDark={() => {}}
      isDark={false}
    />,
  );
};

describe('FullscreenButton — tela inicial e batalha', () => {
  it('está presente na linha de controles das duas telas (App e BattleLayout)', () => {
    const app = readFileSync(join(process.cwd(), 'App.tsx'), 'utf8');
    const layout = readFileSync(join(process.cwd(), 'components/BattleLayout.tsx'), 'utf8');
    for (const fonte of [app, layout]) {
      const idx = fonte.indexOf('data-audio-controls-row');
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(fonte.slice(idx, idx + 2000)).toContain('<FullscreenButton');
    }
  });

  it('é renderizado no cabeçalho da batalha junto dos controles', () => {
    renderizarCabecalho();
    expect(botao()).toBeTruthy();
  });
});

describe('FullscreenButton — estado inicial e acessibilidade', () => {
  it('mostra "Entrar em tela cheia" com aria-pressed="false" e title equivalente', () => {
    renderizar(<FullscreenButton />);
    const btn = botao()!;
    expect(btn.getAttribute('aria-label')).toBe('Entrar em tela cheia');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.getAttribute('title')).toBe('Entrar em tela cheia');
    expect(btn.getAttribute('type')).toBe('button');
  });

  it('usa ícone com aria-hidden e não depende só do title', () => {
    renderizar(<FullscreenButton />);
    const btn = botao()!;
    const icone = btn.querySelector('svg');
    expect(icone).toBeTruthy();
    expect(icone!.getAttribute('aria-hidden')).toBe('true');
    // o nome acessível vem do aria-label, não do title
    expect(btn.getAttribute('aria-label')).toBeTruthy();
  });
});

describe('FullscreenButton — entrada e saída', () => {
  it('clique chama requestFullscreen uma vez e não chama exitFullscreen', async () => {
    renderizar(<FullscreenButton />);
    await act(async () => {
      botao()!.click();
    });
    expect(requestFullscreenMock).toHaveBeenCalledTimes(1);
    expect(exitFullscreenMock).not.toHaveBeenCalled();
  });

  it('fullscreenchange com elemento em tela cheia muda o rótulo e aria-pressed', () => {
    renderizar(<FullscreenButton />);
    dispararFullscreenChange(document.documentElement);
    const btn = botao()!;
    expect(btn.getAttribute('aria-label')).toBe('Sair da tela cheia');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(btn.getAttribute('title')).toBe('Sair da tela cheia');
  });

  it('em tela cheia, o clique chama document.exitFullscreen', async () => {
    renderizar(<FullscreenButton />);
    dispararFullscreenChange(document.documentElement);
    await act(async () => {
      botao()!.click();
    });
    expect(exitFullscreenMock).toHaveBeenCalledTimes(1);
    expect(requestFullscreenMock).not.toHaveBeenCalled();
  });

  it('saída externa (fullscreenchange com elemento nulo) restaura o estado inicial', () => {
    renderizar(<FullscreenButton />);
    dispararFullscreenChange(document.documentElement);
    expect(botao()!.getAttribute('aria-label')).toBe('Sair da tela cheia');
    dispararFullscreenChange(null);
    const btn = botao()!;
    expect(btn.getAttribute('aria-label')).toBe('Entrar em tela cheia');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('remove os listeners ao desmontar', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderizar(<FullscreenButton />);
    act(() => { root!.unmount(); });
    root = undefined;
    dispararFullscreenChange(document.documentElement);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('FullscreenButton — ambiente sem suporte ou com falha', () => {
  it('não renderiza o botão quando a API não é suportada, sem lançar nem logar erro', () => {
    instalarFullscreenAPI({ suportado: false });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderizar(<FullscreenButton />)).not.toThrow();
    expect(container.querySelector('button')).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('rejeição de requestFullscreen não propaga e não muda o estado visual', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const toasts: string[] = [];
    window.addEventListener('show-toast', (e) => toasts.push((e as CustomEvent).detail));
    requestFullscreenMock.mockRejectedValueOnce(new Error('denied'));

    renderizar(<FullscreenButton />);
    await act(async () => {
      botao()!.click();
    });

    expect(botao()!.getAttribute('aria-pressed')).toBe('false');
    expect(botao()!.getAttribute('aria-label')).toBe('Entrar em tela cheia');
    expect(consoleError).not.toHaveBeenCalled();
    expect(toasts).toContain('Não foi possível ativar a tela cheia.');
  });

  it('fullscreenerror não quebra e mantém o estado sincronizado', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderizar(<FullscreenButton />);
    act(() => {
      document.dispatchEvent(new Event('fullscreenerror'));
    });
    expect(consoleError).not.toHaveBeenCalled();
    expect(botao()!.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('FullscreenButton — controles existentes preservados', () => {
  it('mantém tema, BGM e SFX renderizados ao lado do novo botão', () => {
    renderizarCabecalho();
    expect(document.querySelector('button[aria-label="Mudar para modo escuro"]')).toBeTruthy();
    expect(document.querySelector('button[aria-label="Silenciar música"]')).toBeTruthy();
    expect(document.querySelector('button[aria-label="Silenciar efeitos sonoros"]')).toBeTruthy();
    expect(botao()).toBeTruthy();
  });

  it('a linha de controles não volta a usar posicionamento absoluto sobre os indicadores', () => {
    const app = readFileSync(join(process.cwd(), 'App.tsx'), 'utf8');
    const layout = readFileSync(join(process.cwd(), 'components/BattleLayout.tsx'), 'utf8');
    for (const fonte of [app, layout]) {
      const idx = fonte.indexOf('data-audio-controls-row');
      const trecho = fonte.slice(idx, idx + 600);
      expect(trecho).not.toMatch(/absolute\s+top-0\s+right-0/);
    }
    expect(layout).not.toMatch(/absolute\s+top-0\s+right-0/);
  });
});
