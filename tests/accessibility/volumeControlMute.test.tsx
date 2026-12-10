/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

// Hotfix UX-03.1 — identidade visual dos controles de áudio: o botão de mudo é uma
// AÇÃO DE ESTADO (texto MUDO/ATIVAR) e o botão do slider é um IDENTIFICADOR NEUTRO
// de volume (🎚 VOL + percentual). A distinção não pode depender só de emoji.
const semEmoji = (texto: string) =>
  texto
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const ICONES_MUDO = ['⛔', '🔇', '🔊', '🔉', '🔕', '🎵', '🎶'];

const renderizarLimpo = (tipo: Tipo) => {
  if (root) act(() => { root!.unmount(); });
  act(() => {
    root = createRoot(container);
    root.render(<VolumeControl type={tipo} />);
  });
};

const botoesMudo = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
const botoesVolume = () => [...document.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')];

describe('VolumeControl — identidade visual entre mudo e volume (UX-03.1)', () => {
  it('BGM e SFX renderizam mudo e volume com identidades visuais distintas', () => {
    for (const tipo of ['master', 'music'] as const) {
      renderizarLimpo(tipo);
      const mudo = botoesMudo()[0]!;
      const volume = botoesVolume()[0]!;
      expect(mudo).toBeTruthy();
      expect(volume).toBeTruthy();
      expect(mudo).not.toBe(volume);
      expect(mudo.textContent).not.toBe(volume.textContent);
      // a distinção persiste mesmo sem os emojis (fonte/emojinho renderindo diferente)
      expect(semEmoji(mudo.textContent ?? '')).not.toBe(semEmoji(volume.textContent ?? ''));
      // o identificador de volume não repete nenhum ícone do botão de mudo
      for (const icone of ICONES_MUDO) {
        expect(volume.textContent).not.toContain(icone);
      }
    }
  });

  it('o botão de mudo traz indicação textual de MUDO quando ativo e de ATIVAR quando silenciado', () => {
    for (const tipo of ['master', 'music'] as const) {
      const rotulo = ROTULO_SILENCIAR[tipo];
      renderizarLimpo(tipo);

      const ativo = document.querySelector<HTMLButtonElement>(`button[aria-label^="${rotulo}"]`)!;
      expect(ativo.textContent).toContain('MUDO');
      expect(ativo.textContent).not.toContain('ATIVAR');
      expect(semEmoji(ativo.textContent ?? '')).toBe('MUDO');

      clicar(`button[aria-label^="${rotulo}"]`);
      const silenciado = botoesMudo()[0]!;
      expect(silenciado.textContent).toContain('ATIVAR');
      expect(silenciado.textContent).not.toContain('MUDO');
      expect(semEmoji(silenciado.textContent ?? '')).toBe('ATIVAR');
    }
  });

  it('o botão do slider traz indicador neutro de volume (VOL/%)) sem o ícone do mudo', () => {
    renderizarLimpo('master');
    const volume = botoesVolume()[0]!;
    expect(volume.textContent).toContain('VOL');
    expect(volume.textContent).toMatch(/\d+%/);
    expect(semEmoji(volume.textContent ?? '')).toMatch(/^VOL ?\d+%$/);
    for (const icone of ICONES_MUDO) {
      expect(volume.textContent).not.toContain(icone);
    }
    expect(volume.textContent).not.toContain('MUDO');
    expect(volume.textContent).not.toContain('ATIVAR');
  });

  it('os dois botões mantêm aria-label diferentes e não colapsam em um controle só', () => {
    renderizarLimpo('music');
    const botoes = [...document.querySelectorAll<HTMLButtonElement>('button')];
    expect(botoes.length).toBe(2);
    const [mudo, volume] = botoes;
    expect(mudo.getAttribute('aria-label')).toBe(ROTULO_SILENCIAR.music);
    expect(volume.getAttribute('aria-label')).toBe('Controle de volume da música');
    expect(mudo.getAttribute('aria-label')).not.toBe(volume.getAttribute('aria-label'));
    for (const botao of botoes) {
      expect(botao.getAttribute('type')).toBe('button');
    }
  });

  it('aria-pressed continua refletindo silenciado/ativo', () => {
    renderizarLimpo('master');
    const mudo = () => botoesMudo()[0]!;
    expect(mudo().getAttribute('aria-pressed')).toBe('false');
    clicar('button[aria-pressed]');
    expect(mudo().getAttribute('aria-pressed')).toBe('true');
    clicar('button[aria-pressed]');
    expect(mudo().getAttribute('aria-pressed')).toBe('false');
  });

  it('um clique silencia e o segundo reativa, com estado visual diferente quando silenciado', () => {
    renderizarLimpo('master');
    const mudo = () => botoesMudo()[0]!;
    const classeAtiva = mudo().className;
    clicar('button[aria-pressed]');
    const classeSilenciada = mudo().className;
    expect(classeSilenciada).not.toBe(classeAtiva);
    expect(classeAtiva).toContain('amber');
    expect(classeSilenciada).toContain('rose');

    clicar('button[aria-pressed]');
    expect(mudo().className).toBe(classeAtiva);
  });

  it('silenciar BGM não altera a identidade/estado do controle de SFX', () => {
    renderizarPar();
    clicar(`button[aria-label^="${ROTULO_SILENCIAR.music}"]`);

    const [sfx, bgm] = botoesMudo();
    expect(bgm.getAttribute('aria-pressed')).toBe('true');
    expect(bgm.textContent).toContain('ATIVAR');
    expect(sfx.getAttribute('aria-pressed')).toBe('false');
    expect(sfx.textContent).toContain('MUDO');
    expect(AudioManager.getMasterVolume()).toBe(80);
    expect(AudioManager.getMusicVolume()).toBe(0);
  });

  it('o slider continua funcionando e o percentual recolhido acompanha o valor', () => {
    renderizarLimpo('music');
    clicar('button[aria-expanded]');
    expect(document.querySelector('input[type="range"]')).toBeTruthy();

    moverSlider('45');

    expect(AudioManager.getMusicVolume()).toBe(45);
    expect(botoesVolume()[0]!.textContent).toContain('45%');
    expect(botoesMudo()[0]!.getAttribute('aria-pressed')).toBe('false');

    clicar('button[aria-expanded]');
    expect(document.querySelector('input[type="range"]')).toBeNull();
    expect(botoesVolume()[0]!.textContent).toContain('45%');
  });

  it('o layout tem classes de tema escuro e nenhum truncate que esconda o rótulo', () => {
    renderizarPar();
    clicar('button[aria-expanded]');

    const classes = [...document.querySelectorAll<HTMLElement>('[class]')].map(el => el.className);
    expect(classes.some(classe => classe.includes('dark:'))).toBe(true);
    expect(classes.some(classe => classe.includes('truncate'))).toBe(false);

    // rótulo do canal e percentual continuam visíveis no estado expandido
    expect(document.body.textContent).toContain('SFX');
    expect(document.body.textContent).toContain('80%');
  });
});

const SOURCE = readFileSync(join(process.cwd(), 'components/VolumeControl.tsx'), 'utf8');

const hexToRgb = (hex: string): [number, number, number] => {
  const normalized = hex.replace('#', '');
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
};

const composite = (foreground: [number, number, number], alpha: number, background: [number, number, number]) =>
  foreground.map((channel, index) => Math.round(channel * alpha + background[index] * (1 - alpha))) as [number, number, number];

const luminance = ([red, green, blue]: [number, number, number]) => {
  const linear = [red, green, blue].map(channel => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrast = (foreground: string, background: [number, number, number]) => {
  const foregroundLuminance = luminance(hexToRgb(foreground));
  const backgroundLuminance = luminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
};

// Pílula escura: dark:bg-slate-800/90 sobre o fundo dark:bg-slate-900 do app.
const pillEscura = composite(hexToRgb('#1e293b'), 0.9, hexToRgb('#0f172a'));
const fundoMudoAtivoEscuro = composite(hexToRgb('#78350f'), 0.4, pillEscura);

describe('VolumeControl — contraste e tema escuro dos identificadores (UX-03.1)', () => {
  it('usa identificadores textuais e nenhum ícone de alto-falante/música', () => {
    expect(SOURCE).toContain('MUDO');
    expect(SOURCE).toContain('ATIVAR');
    expect(SOURCE).toContain('VOL');
    expect(SOURCE).not.toMatch(/[🔊🔉🎵🎶]/u);
    expect(SOURCE).not.toContain('getMuteIcon');
    expect(SOURCE).not.toContain('getIcon');
    expect(SOURCE).not.toContain('truncate');
  });

  it('o contêiner e os botões têm variantes do tema escuro', () => {
    expect(SOURCE).toContain('dark:bg-slate-800/90');
    expect(SOURCE).toContain('dark:border-slate-600');
    // mudo ativo (ação) e silenciado (estado) com cores distintas nos dois temas
    expect(SOURCE).toContain('bg-amber-100 text-amber-800');
    expect(SOURCE).toContain('dark:bg-amber-900/40 dark:text-amber-100');
    expect(SOURCE).toContain('bg-rose-700 text-white');
    expect(SOURCE).toContain('dark:bg-rose-900 dark:text-rose-100');
    // identificador neutro de volume
    expect(SOURCE).toContain('bg-slate-100 border-slate-300 text-slate-700');
    expect(SOURCE).toContain('dark:bg-slate-700 dark:border-slate-500 dark:text-slate-100');
  });

  it.each([
    ['mudo ativo claro', '#92400e', [255, 255, 255]],
    ['mudo ativo escuro', '#fef3c2', fundoMudoAtivoEscuro],
    ['silenciado claro', '#ffffff', hexToRgb('#be123c')],
    ['silenciado escuro', '#ffe4e6', hexToRgb('#881337')],
    ['volume claro', '#334155', hexToRgb('#f1f5f9')],
    ['volume escuro', '#f1f5f9', hexToRgb('#334155')],
    ['percentual/rótulo claro', '#4b5563', [255, 255, 255]],
    ['percentual/rótulo escuro', '#cbd5e1', pillEscura],
  ])('%s atinge 4.5:1', (_rotulo, foreground, background) => {
    expect(contrast(foreground as string, background as [number, number, number])).toBeGreaterThanOrEqual(4.5);
  });
});