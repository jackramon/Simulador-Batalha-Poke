/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { MOVE_EFFECTS } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Card do golpe: nome/descrição pt-BR e poder atual (50 + 50 por desmaio do
// próprio time), com a faixa de dano recalculada por esse poder.

const lastRespects: Move = createMove({
  name: 'last-respects',
  displayName: MOVE_TRANSLATIONS['last-respects'],
  description: MOVE_DESCRIPTIONS['last-respects'],
  type: 'ghost',
  power: 50,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['last-respects'],
});

const user: Pokemon = createPokemon({
  id: 592,
  name: 'Frillish',
  ability: 'water-absorb',
  types: ['water', 'ghost'],
  hp: 300,
  maxHP: 300,
  attackStat: 120,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 100,
  level: 50,
  moves: [lastRespects],
});

const target: Pokemon = createPokemon({
  id: 25,
  name: 'Pikachu',
  ability: 'static',
  types: ['electric'],
  hp: 500,
  maxHP: 500,
  attackStat: 80,
  defenseStat: 100,
  spAttackStat: 80,
  spDefenseStat: 100,
  speedStat: 50,
  level: 50,
});

describe('MoveButton de Última Homenagem', () => {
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

  const renderButton = (faintCount: number) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <MoveButton
          move={lastRespects}
          user={user}
          target={target}
          weather="none"
          faintCount={faintCount}
          onSelect={vi.fn()}
          disabled={false}
          showUses
          isAiSelected={false}
        />,
      );
    });
    return document.querySelector<HTMLButtonElement>('button.btn-move')!;
  };

  it('publica efeito registrado e marca o golpe como implementado', () => {
    expect(IMPLEMENTED_MOVES.has('last-respects')).toBe(true);
    expect(MOVE_EFFECTS['last-respects']).toBeDefined();
  });

  it('sem desmaios: nome pt-BR, Poder 50 e PP 10/10', () => {
    const button = renderButton(0);
    const text = button.textContent ?? '';
    expect(text).toContain('Última Homenagem');
    expect(text).not.toContain('Last Respects');
    expect(text).toContain('Poder: 50');
    expect(text).toContain('PP: 10/10');
    expect(button.getAttribute('aria-label')).toBe('Última Homenagem, Poder 50, 10 de 10 PP');
  });

  it('com 2 desmaios: Poder 150 no card/aria e faixa de dano recalculada maior que a base', () => {
    const base = renderButton(0).textContent ?? '';
    if (root) { act(() => root!.unmount()); root = undefined; container.innerHTML = ''; }
    const boosted = renderButton(2).textContent ?? '';
    const badge = (text: string) => /(\d+) - (\d+) PV/.exec(text);
    expect(boosted).toContain('Poder: 150');
    expect(document.querySelector<HTMLButtonElement>('button.btn-move')!.getAttribute('aria-label'))
      .toBe('Última Homenagem, Poder 150, 10 de 10 PP');
    const baseBadge = badge(base);
    const boostedBadge = badge(boosted);
    expect(baseBadge).not.toBeNull();
    expect(boostedBadge).not.toBeNull();
    expect(Number(boostedBadge![2])).toBeGreaterThan(Number(baseBadge![2]) * 2);
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton(2);
    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Última Homenagem');
    let toastDetail: string | undefined;
    const listener = (event: Event) => { toastDetail = (event as CustomEvent).detail; };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);
    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['last-respects']);
    expect(toastDetail).not.toContain('Last Respects');
  });
});
