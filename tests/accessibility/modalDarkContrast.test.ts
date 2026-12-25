import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Hotfix UX-04 — guarda estática do modo escuro dos modais de troca/detalhes e da mochila.
// O happy-dom não calcula layout nem aplica Tailwind, então o contraste é calculado
// aqui a partir das cores reais das classes (WCAG 2.1, textos pequenos: >= 4.5:1).

const BATTLE_MODALS = readFileSync(join(process.cwd(), 'components/BattleModals.tsx'), 'utf8');
const BAG_MODAL = readFileSync(join(process.cwd(), 'components/BagModal.tsx'), 'utf8');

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

const SLATE_900 = hexToRgb('#0f172a');
const SLATE_800 = hexToRgb('#1e293b');
const SLATE_700 = hexToRgb('#334155');

const surfaces = {
  dialogo: SLATE_800,
  card: SLATE_700,
  campoDesabilitado: composite(hexToRgb('#0f172a'), 0.6, SLATE_800),
  cardAtivo: composite(hexToRgb('#1e1b4b'), 0.6, SLATE_800),
  seloIndigo: composite(hexToRgb('#312e81'), 0.6, SLATE_800),
  seloVerde: composite(hexToRgb('#14532d'), 0.5, SLATE_800),
  seloVermelho: composite(hexToRgb('#7f1d1d'), 0.5, SLATE_800),
  seloAmbar: composite(hexToRgb('#78350f'), 0.6, SLATE_800),
};

describe('UX-04 contraste no tema escuro dos modais', () => {
  it('mantém as classes do tema claro e adiciona a contrapartida escura', () => {
    for (const pair of [
      'bg-white dark:bg-slate-800',
      'border-indigo-200 dark:border-slate-600',
      'text-gray-800 dark:text-slate-100',
      'text-gray-600 dark:text-slate-300',
      'text-amber-600 dark:text-amber-300',
      'text-purple-600 dark:text-purple-300',
      'bg-gray-100 dark:bg-slate-700',
    ]) {
      expect(BATTLE_MODALS).toContain(pair);
    }

    for (const pair of [
      'bg-white dark:bg-slate-800',
      'text-gray-800 dark:text-slate-100',
      'bg-gray-50 dark:bg-slate-700',
      'bg-gray-100 dark:bg-slate-900/60',
      'text-gray-500 dark:text-slate-300',
      'bg-gray-200 dark:bg-slate-600',
      'bg-yellow-50 dark:bg-slate-700',
      'text-yellow-600 dark:text-yellow-300',
    ]) {
      expect(BAG_MODAL).toContain(pair);
    }
  });

  it('não deixa superfície branca ou cinza-clara sem variante escura nos dois arquivos', () => {
    const lightSurfaces = /(?:^|[\s"'`])(bg-white(?:\/80)?|bg-gray-50|bg-gray-100|bg-gray-200)(?=[\s"'`]|$)/;
    const lines = `${BATTLE_MODALS}\n${BAG_MODAL}`.split('\n');

    const offenders = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => lightSurfaces.test(line) && !line.includes('dark:bg-'))
      .map(({ line, index }) => `${index + 1}: ${line.trim()}`);

    expect(offenders).toEqual([]);
  });

  it('não deixa borda declarada sem variante escura nos dois arquivos', () => {
    // Um `border`/`border-2`/`border-4` sem cor escura mantém a borda cinza-clara padrão
    // (preflight `#e5e7eb`) dentro do modal escuro.
    const borderTokens = /^(border|border-[024]|border-[btlr]|border-[btlr]-[024]|border-x|border-y)$/;
    // Linhas que interpolam a classe de cor (${...}) são validadas na definição da variável.
    const offenders = `${BATTLE_MODALS}\n${BAG_MODAL}`.split('\n')
      .flatMap((line, index) => line.split(/\s+/).some(token => borderTokens.test(token))
        && !line.includes('dark:border-') && !line.includes('${')
        ? [`${index + 1}: ${line.trim().slice(0, 120)}`]
        : []);

    expect(offenders).toEqual([]);
  });

  it('não adiciona truncamento na tela de troca', () => {
    const switchModal = BATTLE_MODALS.slice(
      BATTLE_MODALS.indexOf('export const SwitchModal'),
      BATTLE_MODALS.indexOf('interface DetailsModalProps'),
    );
    expect(switchModal).not.toContain('truncate');
  });

  it.each([
    ['texto principal no diálogo', '#f1f5f9', surfaces.dialogo],
    ['texto secundário no diálogo', '#cbd5e1', surfaces.dialogo],
    ['texto principal no card', '#f1f5f9', surfaces.card],
    ['texto secundário no card', '#cbd5e1', surfaces.card],
    ['rótulo de nível', '#94a3b8', surfaces.dialogo],
    ['item segurado', '#fcd34d', surfaces.card],
    ['habilidade', '#d8b4fe', surfaces.dialogo],
    ['habilidade no card', '#d8b4fe', surfaces.dialogo],
    ['estado desabilitado', '#e2e8f0', surfaces.campoDesabilitado],
    ['card do Pokémon ativo', '#c7d2fe', surfaces.cardAtivo],
    ['selo de quantidade', '#e0e7ff', surfaces.seloIndigo],
    ['matchup forte', '#bbf7d0', surfaces.seloVerde],
    ['matchup fraco', '#fecaca', surfaces.seloVermelho],
    ['aviso da IA', '#fde68a', surfaces.seloAmbar],
  ])('%s atinge 4.5:1 no tema escuro', (_label, foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('abas da mochila têm contraste nos dois temas', () => {
    // Ativa: bg-indigo-600 + text-white (igual nos dois temas).
    expect(contrast('#ffffff', hexToRgb('#4f46e5'))).toBeGreaterThanOrEqual(4.5);
    // Inativa no claro: text-gray-500 sobre o branco do diálogo.
    expect(contrast('#6b7280', hexToRgb('#ffffff'))).toBeGreaterThanOrEqual(4.5);
    // Inativa no escuro: text-slate-300 sobre slate-800.
    expect(contrast('#cbd5e1', SLATE_800)).toBeGreaterThanOrEqual(4.5);
    // Rótulo da aba sobre o próprio diálogo escuro com borda slate-600 visível.
    expect(contrast('#cbd5e1', SLATE_700)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#cbd5e1', SLATE_900)).toBeGreaterThanOrEqual(4.5);
  });

  it('a mochila mantém o truncate preexistente da view de golpes, com variante escura', () => {
    // O truncate pré-existente da view de golpes é preservado (não é escopo da rodada),
    // mas nenhuma linha nova de texto pode introduzi-lo. O nome do alvo virou break-words
    // para o selo Mega caber ao lado sem cortar o nome. O selo Mega (whitespace-nowrap) é a
    // única exceção intencional: mantém o rótulo curto em uma linha com par claro/escuro.
    const truncateLines = BAG_MODAL.split('\n').filter(line => line.includes('truncate'));
    expect(truncateLines.length).toBe(1);
    for (const line of truncateLines) {
      expect(line).toMatch(/dark:text-(slate|amber)-\d{3}/);
    }
    const nowrapLines = BAG_MODAL.split('\n').filter(line => line.includes('whitespace-nowrap') && line.includes('data-mega-stone-hint'));
    expect(nowrapLines.length).toBe(2);
    for (const line of nowrapLines) {
      expect(line).toContain('dark:text-fuchsia-300');
    }
  });
});
