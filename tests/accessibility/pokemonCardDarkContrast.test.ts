import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// 4.6.2 — Contraste dos valores de atributo no tema escuro. O card usa
// `dark:bg-slate-700/80` sobre o fundo `dark:bg-slate-800`; os valores padrão herdavam
// `text-gray-800` (cinza-escuro) e os estados usavam verde/vermelho 600 sem variante escura.
// Este teste é estático e calcula o contraste real das classes escolhidas.

const SOURCE = readFileSync(join(process.cwd(), 'components/PokemonCard.tsx'), 'utf8');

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

const statPanelBackground = composite(hexToRgb('#334155'), 0.8, hexToRgb('#1e293b'));

describe('4.6.2 contraste dos atributos no tema escuro', () => {
  it('o valor padrão tem variante escura legível', () => {
    expect(SOURCE).toContain('text-gray-800 dark:text-slate-100');
    expect(SOURCE).not.toMatch(/colorClass = "text-gray-800";/);
  });

  it('estados positivos e negativos usam variantes dark de verde e vermelho', () => {
    expect(SOURCE).toContain('text-green-600 dark:text-green-300 font-bold');
    expect(SOURCE).toContain('text-red-600 dark:text-red-300 font-bold');
    expect(SOURCE).not.toMatch(/colorClass = "text-green-600 font-bold";/);
    expect(SOURCE).not.toMatch(/colorClass = "text-red-600 font-bold";/);
  });

  it('o rótulo pequeno também sobe de tom no tema escuro', () => {
    expect(SOURCE).toContain('text-gray-600 dark:text-slate-300 text-[10px] uppercase');
  });

  it('o tema claro preserva as cores existentes', () => {
    expect(SOURCE).toContain('text-gray-800');
    expect(SOURCE).toContain('text-green-600');
    expect(SOURCE).toContain('text-red-600');
    expect(SOURCE).toContain('bg-white/80');
  });

  it.each([
    ['valor padrão', '#f1f5f9'],
    ['valor positivo', '#86efac'],
    ['valor negativo', '#fca5a5'],
    ['rótulo', '#cbd5e1'],
  ])('%s atinge 4.5:1 sobre dark:bg-slate-700/80', (_label, foreground) => {
    expect(contrast(foreground, statPanelBackground)).toBeGreaterThanOrEqual(4.5);
  });
});
