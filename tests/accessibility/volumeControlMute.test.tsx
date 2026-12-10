/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { VolumeControl } from '../../components/VolumeControl';
import AudioManager from '../../services/audio/AudioManager';
import { lerItem } from '../../utils/safeStorage';

// Silenciamento/reativação com um clique por canal (BGM e SFX), com persistência
// tolerante via safeStorage. Chaves novas e próprias, sem tocar em 'darkMode'.

const CHAVE_SFX = 'poke_sim_sfx_volume';
const CHAVE_MUSICA = 'poke_sim_music_volume';
const CHAVE_SFX_ULTIMO = 'poke_sim_sfx_ultimo_volume';
const CHAVE_MUSICA_ULTIMO = 'poke_sim_music_ultimo_volume';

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
let descritorStorage: PropertyDescriptor | undefined;

beforeAll(() => {
  descritorStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
});

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.innerHTML = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  // Estado conhecido do singleton compartilhado antes de cada teste.
  AudioManager.setMasterVolume(80);
  AudioManager.setMusicVolume(60);
});

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (descritorStorage) Object.defineProperty(globalThis, 'localStorage', descritorStorage);
  else delete (globalThis as any).localStorage;
});

type Tipo = 'master' | 'music';

const renderizar = (tipo: Tipo) => {
  act(() => {
    root = createRoot(container);
    root.render(<VolumeControl type={tipo} />);
  });
};

const renderizarPar = () => {
  act(() => {
    root = createRoot(container);
    root.render(
      <>
        <VolumeControl type="master" label="SFX" />
        <VolumeControl type="music" label="BGM" />
      </>,
    );
  });
};

const botaoSilenciar = (tipo: Tipo) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label^="${ROTULO_SILENCIAR[tipo]}"]`);

const botaoReativar = (tipo: Tipo) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label^="${ROTULO_REATIVAR[tipo]}"]`);

const clicar = (seletor: string) => {
  const botao = document.querySelector<HTMLButtonElement>(seletor)!;
  expect(botao).toBeTruthy();
  act(() => { botao.click(); });
  return botao;
};

const moverSlider = (valor: string) => {
  // happy-dom + input controlado pelo React exige o setter nativo do prototype.
  const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(slider).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(slider, valor);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('VolumeControl — silenciar/reativar por canal', () => {
  it('renderiza BGM e SFX com botões de mudo distintos e acessíveis', () => {
    renderizarPar();

    const silenciarSfx = botaoSilenciar('master')!;
    const silenciarMusica = botaoSilenciar('music')!;
    expect(silenciarSfx).toBeTruthy();
    expect(silenciarMusica).toBeTruthy();
    expect(silenciarSfx).not.toBe(silenciarMusica);

    for (const botao of [silenciarSfx, silenciarMusica]) {
      expect(botao.getAttribute('type')).toBe('button');
      expect(botao.getAttribute('aria-pressed')).toBe('false');
      expect(botao.getAttribute('title')).toContain('Silenciar');
      // íconde decorativo escondido de leitores de tela
      expect(botao.querySelector('span[aria-hidden="true"]')).toBeTruthy();
    }

    // o botão de expandir/recolher do slider continua presente
    expect(document.querySelectorAll('button[aria-expanded]').length).toBe(2);
    for (const botao of document.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')) {
      expect(botao.getAttribute('type')).toBe('button');
    }
  });

  it('um clique em SFX silencia o canal e reflete no AudioManager e na aria', () => {
    const spy = vi.spyOn(AudioManager, 'setMasterVolume');
    renderizar('master');

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.master}"]`);

    expect(spy).toHaveBeenCalledWith(0);
    expect(AudioManager.getMasterVolume()).toBe(0);

    const reativar = botaoReativar('master')!;
    expect(reativar).toBeTruthy();
    expect(reativar.getAttribute('aria-pressed')).toBe('true');
    expect(reativar.getAttribute('aria-label')).toBe(ROTULO_REATIVAR.master);
    expect(reativar.getAttribute('title')).toContain('Reativar');
    expect(botaoSilenciar('master')).toBeNull();
  });

  it('um segundo clique em SFX restaura o último volume não zero', () => {
    const spy = vi.spyOn(AudioManager, 'setMasterVolume');
    renderizar('master');

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.master}"]`);
    clicar(`button[aria-label^="${ROTULO_REATIVAR.master}"]`);

    expect(spy).toHaveBeenNthCalledWith(1, 0);
    expect(spy).toHaveBeenNthCalledWith(2, 80);
    expect(AudioManager.getMasterVolume()).toBe(80);
    expect(botaoSilenciar('master')).toBeTruthy();
    expect(botaoReativar('master')).toBeNull();
  });

  it('um clique em BGM silencia apenas a música e o segundo clique a restaura', () => {
    const spy = vi.spyOn(AudioManager, 'setMusicVolume');
    renderizar('music');

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.music}"]`);
    expect(spy).toHaveBeenCalledWith(0);
    expect(AudioManager.getMusicVolume()).toBe(0);
    expect(botaoReativar('music')!.getAttribute('aria-pressed')).toBe('true');

    clicar(`button[aria-label^="${ROTULO_REATIVAR.music}"]`);
    expect(spy).toHaveBeenNthCalledWith(2, 60);
    expect(AudioManager.getMusicVolume()).toBe(60);
  });

  it('silenciar BGM não silencia SFX e silenciar SFX não silencia BGM', () => {
    renderizarPar();

    clicar(`button[aria-label^="${ROTULO_SILENCIAR.music}"]`);
    expect(AudioManager.getMusicVolume()).toBe(0);
    expect(AudioManager.getMasterVolume()).toBe(80);
    expect(botaoReativar('music')!.getAttribute('aria-pressed')).toBe('true');
    expect(botaoSilenciar('master')!).toBeTruthy();
    expect(botaoSilenciar('master')!.getAttribute('aria-pressed')).toBe('false');

    clicar(`button[aria-label^="${ROTULO_REATIVAR.music}"]`);
    clicar(`button[aria-label^="${ROTULO_SILENCIAR.master}"]`);
    expect(AudioManager.getMasterVolume()).toBe(0);
    expect(AudioManager.getMusicVolume()).toBe(60);
    expect(botaoReativar('master')!.getAttribute('aria-pressed')).toBe('true');
    expect(botaoSilenciar('music')!.getAttribute('aria-pressed')).toBe('false');
  });

  it('mover o slider para 0 marca o canal como silenciado', () => {
    renderizar('master');
    clicar('button[aria-expanded]');
    expect(document.querySelector('input[type="range"]')).toBeTruthy();

    moverSlider('0');

    expect(AudioManager.getMasterVolume()).toBe(0);
    expect(botaoReativar('master')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('mover o slider para um valor maior que 0 reativa o canal', () => {
    renderizar('music');
    clicar(`button[aria-label^="${ROTULO_SILENCIAR.music}"]`);
    clicar('button[aria-expanded]');
    moverSlider('45');

    expect(AudioManager.getMusicVolume()).toBe(45);
    expect(botaoSilenciar('music')!.getAttribute('aria-pressed')).toBe('false');
    expect(botaoReativar('music')).toBeNull();
  });

  it('persiste o volume de SFX e o último volume não zero', () => {
    AudioManager.setMasterVolume(70);
    expect(lerItem(CHAVE_SFX)).toBe('70');

    AudioManager.setMasterVolume(80);
    AudioManager.setMasterVolume(0);
    expect(lerItem(CHAVE_SFX)).toBe('0');
    expect(lerItem(CHAVE_SFX_ULTIMO)).toBe('80');
  });

  it('persiste o volume de BGM e o último volume não zero', () => {
    AudioManager.setMusicVolume(55);
    expect(lerItem(CHAVE_MUSICA)).toBe('55');

    AudioManager.setMusicVolume(60);
    AudioManager.setMusicVolume(0);
    expect(lerItem(CHAVE_MUSICA)).toBe('0');
    expect(lerItem(CHAVE_MUSICA_ULTIMO)).toBe('60');
  });

  it('recarrega os volumes persistidos em uma nova instância', async () => {
    AudioManager.setMasterVolume(70);
    AudioManager.setMasterVolume(0);
    AudioManager.setMusicVolume(25);

    vi.resetModules();
    const recarregado = (await import('../../services/audio/AudioManager')).default;
    expect(recarregado.getMasterVolume()).toBe(0);
    expect(recarregado.getMusicVolume()).toBe(25);
    // reativar devolve o último não zero preservado
    expect(recarregado.alternarMudoMaster()).toBe(70);
    expect(recarregado.getMasterVolume()).toBe(70);
  });

  it('degrada silenciosamente quando o Web Storage está indisponível', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('SecurityError: localStorage indisponível'); },
    });
    vi.resetModules();
    const semStorage = (await import('../../services/audio/AudioManager')).default;

    expect(() => semStorage.setMasterVolume(40)).not.toThrow();
    expect(semStorage.getMasterVolume()).toBe(40);
    expect(() => semStorage.alternarMudoMaster()).not.toThrow();
    expect(semStorage.getMasterVolume()).toBe(0);
    expect(semStorage.alternarMudoMaster()).toBe(40);
    expect(() => semStorage.setMusicVolume(30)).not.toThrow();
    expect(semStorage.getMusicVolume()).toBe(30);
  });

  it('reativar sem mudo anterior não produz NaN, negativo nem string', async () => {
    for (const chave of [CHAVE_SFX, CHAVE_SFX_ULTIMO, CHAVE_MUSICA, CHAVE_MUSICA_ULTIMO]) {
      globalThis.localStorage.removeItem(chave);
    }
    vi.resetModules();
    const novo = (await import('../../services/audio/AudioManager')).default;

    // nenhum volume aplicado ainda: alternar silencia e reativar devolve o último padrão
    expect(novo.getLastMasterVolume()).toBe(50);
    expect(novo.alternarMudoMaster()).toBe(0);
    const restaurado = novo.alternarMudoMaster();
    expect(restaurado).toBe(50);
    expect(Number.isInteger(restaurado)).toBe(true);
    expect(restaurado).toBeGreaterThanOrEqual(0);
    expect(restaurado).toBeLessThanOrEqual(100);

    expect(novo.getLastMusicVolume()).toBe(30);
    expect(novo.alternarMudoMusic()).toBe(0);
    const musicaRestaurada = novo.alternarMudoMusic();
    expect(musicaRestaurada).toBe(30);
    expect(Number.isInteger(musicaRestaurada)).toBe(true);
  });

  it('normaliza valores inválidos do slider/setter para a faixa 0–100', () => {
    AudioManager.setMasterVolume(NaN);
    expect(AudioManager.getMasterVolume()).toBe(0);
    AudioManager.setMasterVolume(-10);
    expect(AudioManager.getMasterVolume()).toBe(0);
    AudioManager.setMasterVolume(150);
    expect(AudioManager.getMasterVolume()).toBe(100);

    AudioManager.setMusicVolume(NaN);
    expect(AudioManager.getMusicVolume()).toBe(0);
    AudioManager.setMusicVolume(-1);
    expect(AudioManager.getMusicVolume()).toBe(0);
    AudioManager.setMusicVolume(1000);
    expect(AudioManager.getMusicVolume()).toBe(100);
  });
});