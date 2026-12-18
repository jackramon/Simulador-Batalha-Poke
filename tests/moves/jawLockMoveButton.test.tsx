/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { TYPE_NAMES_PT } from '../../data/types';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS, STATUS_TRANSLATIONS } from '../../data/translations';
import { MOVE_EFFECTS } from '../../data/moves';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes dos campos do
// golpe e o rótulo vem de STATUS_TRANSLATIONS[jaw-lock-trap].

const jawLock: Move = createMove({
  name: 'jaw-lock',
  displayName: MOVE_TRANSLATIONS['jaw-lock'],
  description: MOVE_DESCRIPTIONS['jaw-lock'],
  type: 'dark',
  power: 80,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['jaw-lock'],
});

const user: Pokemon = createPokemon({
  id: 635,
  name: 'Hydreigon',
  ability: 'levitate',
  types: ['dark', 'dragon'],
  hp: 300,
  maxHP: 300,
  attackStat: 160,
  defenseStat: 100,
  spAttackStat: 140,
  spDefenseStat: 100,
  speedStat: 110,
  moves: [jawLock],
});

const target: Pokemon = createPokemon({
  id: 700,
  name: 'Sylveon',
  ability: 'cute-charm',
  types: ['fairy'],
  hp: 300,
  maxHP: 300,
  attackStat: 120,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 80,
});

describe('MoveButton de Trava de Mandíbula', () => {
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
          move={jawLock}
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

  it('mostra nome pt-BR, poder, tipo e PP oficiais', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Trava de Mandíbula');
    expect(text).toContain('Poder: 80');
    expect(text).toContain(`Tipo: ${TYPE_NAMES_PT['dark']}`);
    expect(text).toContain('PP: 10/10');
    expect(text).toContain(STATUS_TRANSLATIONS[MOVE_EFFECTS['jaw-lock'].status].name);
    expect(button.getAttribute('aria-label')).toBe('Trava de Mandíbula, Poder 80, 10 de 10 PP');
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Trava de Mandíbula');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['jaw-lock']);
  });
});