/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VolumeControl } from '../../components/VolumeControl';
import { BattleHeader } from '../../components/BattleLayout';
import AudioManager from '../../services/audio/AudioManager';

// Hotfix UX-03.1 (pendências): identificação visível de BGM/SFX em todos os
// estados e controles de áudio fora da sobreposição dos indicadores de campo.
// Nenhum comportamento do AudioManager é alterado: um clique silencia, o
// segundo reativa o último volume válido, BGM e SFX permanecem independentes.

const ROTULO_SILENCIAR = {
  master: 'Silenciar efeitos sonoros',
  music: 'Silenciar música',
} as const;

const ROTULO_REATIVAR = {
  master: 'Reativar efeitos sonoros',
  music: 'Reativar música',
} as const;

let container: HTMLDivElement;
let root: Root | undefined;

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  AudioManager.setMasterVolume(80);
  AudioManager.setMusicVolume(60);
});

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
});

const renderizar = (elemento: React.ReactElement) => {
  act(() => {
    root = createRoot(container);
    root.render(elemento);
  });
};

const clicar = (seletor: string) => {
  const botao = document.querySelector<HTMLButtonElement>(seletor);
  expect(botao, `botão não encontrado: ${seletor}`).toBeTruthy();
  act(() => { botao!.click(); });
  return botao!;
};

const moverSlider = (valor: string) => {
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]');
  expect(slider).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(slider!, valor);
    slider!.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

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
      p1Hazards={{ stealthRock: true, spikes: 1, stickyWeb: false, toxicSpikes: 0, reflect: 0, lightScreen: 0, auroraVeil: 0, tailwind: 0, safeguard: 0, mist: 0, luckyChant: 0 }}
      p2Hazards={{ stealthRock: false, spikes: 0, stickyWeb: false, toxicSpikes: 0, reflect: 0, lightScreen: 0, auroraVeil: 0, tailwind: 0, safeguard: 0, mist: 0, luckyChant: 0 }}
      onToggleDark={() => {}}
      isDark={false}
    />,
  );
};

const rotuloDoCanal = (canal: 'music' | 'master') =>
  document.querySelector<HTMLElement>(`[data-audio-label="${canal}"]`);

describe('VolumeControl — rótulo do canal sempre visível (UX-03.1)', () => {
  it('mostra BGM visível no estado recolhido, fora do dropdown', () => {
    renderizar(<VolumeControl type="music" label="BGM" />);

    const rotulo = rotuloDoCanal('music');
    expect(rotulo).toBeTruthy();
    expect(rotulo!.textContent).toBe('BGM');
    // estado recolhido: nenhum slider aberto e o rótulo não vive no dropdown
    expect(document.querySelector('input[type="range"]')).toBeNull();
    expect(rotulo!.closest('.absolute')).toBeNull();
    expect(rotulo!.closest('[role="tooltip"]')).toBeNull();
    // o rótulo é texto (não tooltip/title) e está no DOM visível
    expect(document.body.textContent).toContain('BGM');
  });

  it('mostra SFX visível no estado recolhido, fora do dropdown', () => {
    renderizar(<VolumeControl type="master" label="SFX" />);

    const rotulo = rotuloDoCanal('master');
    expect(rotulo).toBeTruthy();
    expect(rotulo!.textContent).toBe('SFX');
    expect(rotulo!.closest('.absolute')).toBeNull();
    expect(document.body.textContent).toContain('SFX');
  });

  it('mantém o mesmo rótulo no estado expandido e no recolhido de novo', () => {
    renderizar(<VolumeControl type="music" label="BGM" />);
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');

    clicar('button[aria-expanded]');
    expect(document.querySelector('input[type="range"]')).toBeTruthy();
    expect(rotuloDoCanal('music')).toBeTruthy();
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
    // aparece uma única vez (não duplica dentro do dropdown)
    expect(document.querySelectorAll('[data-audio-label="music"]').length).toBe(1);

    clicar('button[aria-expanded]');
    expect(document.querySelector('input[type="range"]')).toBeNull();
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
  });

  it('expõe os atributos estáveis de canal em cada controle', () => {
    renderizar(
      <>
        <VolumeControl type="music" label="BGM" />
        <VolumeControl type="master" label="SFX" />
      </>,
    );

    const controles = [...document.querySelectorAll<HTMLElement>('[data-audio-controls]')];
    expect(controles.length).toBe(2);
    expect(controles.map(el => el.getAttribute('data-audio-channel')).sort()).toEqual(['master', 'music']);
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
    expect(rotuloDoCanal('master')!.textContent).toBe('SFX');
  });

  it('usa texto pequeno e não trunca o rótulo do canal', () => {
    renderizar(<VolumeControl type="master" label="SFX" />);
    const rotulo = rotuloDoCanal('master')!;

    expect(rotulo.className).not.toContain('truncate');
    expect(rotulo.className).not.toContain('overflow-hidden');
    expect(rotulo.className).toMatch(/text-\[(?:8|9|10)px\]/);
    // contraste garantido por classes de tema claro e escuro
    expect(rotulo.className).toContain('dark:');
    expect(rotulo.className).toMatch(/text-(white|slate-(900|950|100|50))/);
  });
});

describe('BattleHeader — controles de áudio fora dos indicadores de campo', () => {
  it('renderiza um único bloco de controles com BGM e SFX rotulados', () => {
    renderizarCabecalho();

    expect(document.querySelectorAll('[data-audio-controls-row]').length).toBe(1);
    const controles = [...document.querySelectorAll<HTMLElement>('[data-audio-controls]')];
    expect(controles.map(el => el.getAttribute('data-audio-channel')).sort()).toEqual(['master', 'music']);
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
    expect(rotuloDoCanal('master')!.textContent).toBe('SFX');
    // não há dois blocos duplicados (antes: absoluto no desktop + linha mobile);
    // happy-dom não expõe a Fullscreen API, então o botão de tela cheia não
    // renderiza aqui (coberto em fullscreenToggle.test.tsx): tema + 2 mudos = 2.
    expect(document.querySelectorAll('button[aria-pressed]').length).toBe(2);
  });

  it('não posiciona os controles de áudio por cima dos indicadores de campo', () => {
    renderizarCabecalho();

    const linha = document.querySelector<HTMLElement>('[data-audio-controls-row]')!;
    expect(linha).toBeTruthy();
    expect(linha.className).not.toContain('absolute');
    expect(linha.className).not.toContain('top-0');
    expect(linha.className).not.toContain('right-0');

    for (const controle of document.querySelectorAll<HTMLElement>('[data-audio-controls]')) {
      expect(controle.className).not.toContain('absolute');
      // nenhum controle mora dentro da área dos indicadores
      expect(controle.closest('[data-field-indicators]')).toBeNull();
    }

    const indicadores = [...document.querySelectorAll<HTMLElement>('[data-field-indicators]')];
    expect(indicadores.length).toBeGreaterThanOrEqual(2);
    for (const area of indicadores) {
      expect(area.textContent).not.toContain('BGM');
      expect(area.textContent).not.toContain('SFX');
    }
  });

  it('reserva uma linha própria para os controles, antes da linha de campo', () => {
    renderizarCabecalho();

    const ordem = [...document.querySelectorAll<HTMLElement>('[data-audio-controls-row], [data-field-indicators]')];
    expect(ordem.length).toBeGreaterThanOrEqual(3);
    expect(ordem[0].hasAttribute('data-audio-controls-row')).toBe(true);

    // a linha reservada não contém os indicadores da batalha
    expect(ordem[0].querySelector('[data-field-indicators]')).toBeNull();
    expect(ordem[0].textContent).not.toContain('Turno:');

    // a linha de campo continua expondo turno, clima e terreno
    const principal = document.querySelector<HTMLElement>('[data-field-indicators="main"]')!;
    expect(principal).toBeTruthy();
    expect(principal.textContent).toContain('Turno: 1');
  });

  it('a fonte do layout não usa mais sobreposição absoluta dos controles', () => {
    const fonte = readFileSync(join(process.cwd(), 'components/BattleLayout.tsx'), 'utf8');
    expect(fonte).not.toMatch(/absolute\s+top-0\s+right-0/);
    expect(fonte).toContain('data-audio-controls-row');
    expect(fonte).toContain('data-field-indicators');
    // ambos os canais recebem rótulo no cabeçalho da batalha
    expect(fonte).toMatch(/<VolumeControl type="music" label="BGM" \/>/);
    expect(fonte).toMatch(/<VolumeControl type="master" label="SFX" \/>/);
  });
});

describe('Comportamento de áudio preservado com rótulo visível', () => {
  it('um clique silencia e o segundo reativa o último volume válido', () => {
    renderizar(<VolumeControl type="master" label="SFX" />);

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.master}"]`);
    expect(AudioManager.getMasterVolume()).toBe(0);
    expect(document.querySelector<HTMLButtonElement>(`button[aria-label^="${ROTULO_REATIVAR.master}"]`)!.getAttribute('aria-pressed')).toBe('true');
    expect(rotuloDoCanal('master')!.textContent).toBe('SFX');

    clicar(`button[aria-label^="${ROTULO_REATIVAR.master}"]`);
    expect(AudioManager.getMasterVolume()).toBe(80);
    expect(rotuloDoCanal('master')!.textContent).toBe('SFX');
  });

  it('BGM e SFX permanecem independentes na batalha', () => {
    renderizarCabecalho();

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.music}"]`);
    expect(AudioManager.getMusicVolume()).toBe(0);
    expect(AudioManager.getMasterVolume()).toBe(80);
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
    expect(rotuloDoCanal('master')!.textContent).toBe('SFX');

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.master}"]`);
    expect(AudioManager.getMasterVolume()).toBe(0);
    expect(AudioManager.getMusicVolume()).toBe(0);

    clicar(`button[aria-label^="${ROTULO_REATIVAR.music}"]`);
    expect(AudioManager.getMusicVolume()).toBe(60);
    expect(AudioManager.getMasterVolume()).toBe(0);
  });

  it('o slider continua funcionando no controle rotulado', () => {
    renderizar(<VolumeControl type="music" label="BGM" />);
    clicar('button[aria-expanded]');
    moverSlider('45');

    expect(AudioManager.getMusicVolume()).toBe(45);
    expect(rotuloDoCanal('music')!.textContent).toBe('BGM');
    expect(document.querySelector<HTMLButtonElement>('button[aria-expanded]')!.textContent).toContain('45%');
  });
});

const SOURCE_VOLUME = readFileSync(join(process.cwd(), 'components/VolumeControl.tsx'), 'utf8');
const SOURCE_APP = readFileSync(join(process.cwd(), 'App.tsx'), 'utf8');

const hexToRgb = (hex: string): [number, number, number] => {
  const normalized = hex.replace('#', '');
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
};

const luminance = ([red, green, blue]: [number, number, number]) => {
  const linear = [red, green, blue].map(channel => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrast = (foreground: string, background: string) => {
  const a = luminance(hexToRgb(foreground));
  const b = luminance(hexToRgb(background));
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
};

describe('Rótulos BGM/SFX — contraste nos temas claro e escuro', () => {
  it.each([
    ['rótulo claro', '#ffffff', '#4338ca'],
    ['rótulo escuro', '#1e1b4b', '#c7d2fe'],
  ])('%s atinge 4.5:1', (_nome, frente, fundo) => {
    expect(contrast(frente, fundo)).toBeGreaterThanOrEqual(4.5);
  });

  it('a tela inicial passa BGM e SFX para os controles', () => {
    expect(SOURCE_APP).toMatch(/<VolumeControl type="music" label="BGM" \/>/);
    expect(SOURCE_APP).toMatch(/<VolumeControl type="master" label="SFX" \/>/);
  });

  it('não esconde o rótulo com truncate nem depende apenas de tooltip', () => {
    expect(SOURCE_VOLUME).not.toContain('truncate');
    expect(SOURCE_VOLUME).toContain('data-audio-label');
    expect(SOURCE_VOLUME).toContain('data-audio-channel');
  });
});
