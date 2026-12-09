/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { MOVE_EFFECTS } from '../../data/moves';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes dos campos do
// golpe e o rótulo vem de STATUS_TRANSLATIONS[high-crit] ('Crítico ↑').

const spacialRend: Move = createMove({
  name: 'spacial-rend',
  displayName: MOVE_TRANSLATIONS['spacial-rend'],
  description: MOVE_DESCRIPTIONS['spacial-rend'],
  type: 'dragon',
  power: 100,
  accuracy: 95,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['spacial-rend'],
});

const user: Pokemon = createPokemon({
  id: 484,
  name: 'Palkia',
  ability: 'pressure',
  types: ['dragon', 'water'],
  hp: 300,
  maxHP: 300,
  spAttackStat: 150,
  spDefenseStat: 120,
  speedStat: 100,
});

const target: Pokemon = createPokemon({
  id: 94,
  name: 'Gengar',
  ability: 'cursed-body',
  types: ['ghost', 'poison'],
  hp: 250,
  maxHP: 250,
  attackStat: 65,
  defenseStat: 60,
  spAttackStat: 100,
  spDefenseStat: 65,
  speedStat: 110,
});

describe('MoveButton de Spacial Rend', () => {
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

  const renderButton = () => {
    act(() => {
      root = createRoot(container);
      root.render(
        <MoveButton
          move={spacialRend}
          user={user}
          target={target}
          weather="none"
          onSelect={vi.fn()}
          disabled={false}
          showUses
          isAiSelected={false}
        />,
      );
    });
    return document.querySelector<HTMLButtonElement>('button.btn-move')!;
  };

  it('mostra nome pt-BR, poder, tipo Dragão, precisão esperada e rótulo Crítico ↑', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Laceração Espacial');
    expect(text).toContain('Poder: 100');
    expect(text).toContain('Tipo: Dragão');
    expect(text).toContain('95%');
    expect(text).toContain('Crítico ↑');
    expect(button.getAttribute('aria-label')).toBe('Laceração Espacial, Poder 100, 5 de 5 PP');
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Laceração Espacial');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['spacial-rend']);
  });
});