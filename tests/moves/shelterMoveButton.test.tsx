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

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes dos campos do
// golpe e o rótulo vem de STATUS_TRANSLATIONS[defense-up] ('Defesa ↑').

const shelter: Move = createMove({
  name: 'shelter',
  displayName: MOVE_TRANSLATIONS['shelter'],
  description: MOVE_DESCRIPTIONS['shelter'],
  type: 'steel',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 10,
  maxUses: 10,
  pp: 10,
  effect: MOVE_EFFECTS['shelter'],
});

const user: Pokemon = createPokemon({
  id: 705,
  name: 'Goodra de Hisui',
  ability: 'gooey',
  types: ['dragon', 'steel'],
  hp: 300,
  maxHP: 300,
  attackStat: 100,
  defenseStat: 100,
  spAttackStat: 110,
  spDefenseStat: 150,
  speedStat: 60,
  moves: [shelter],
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

describe('MoveButton de Shelter', () => {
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
          move={shelter}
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

  it('publica o efeito defense-up e marca o golpe como implementado', () => {
    expect(MOVE_EFFECTS['shelter']).toEqual({ status: 'defense-up', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('shelter')).toBe(true);
  });

  it('mostra nome pt-BR, Tipo Aço, PP 10/10 e rótulo Defesa ↑', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Abrigo');
    expect(text).toContain('Tipo: Aço');
    expect(text).toContain('PP: 10/10');
    expect(text).toContain('Defesa ↑');
    expect(button.getAttribute('aria-label')).toBe('Abrigo, Poder 0, 10 de 10 PP');
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Abrigo');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['shelter']);
  });
});