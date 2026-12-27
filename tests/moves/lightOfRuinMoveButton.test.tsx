/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { DAMAGE_RECOIL_MOVES, MOVE_EFFECTS } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Painel do golpe Light of Ruin: o MoveButton lê MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS
// ANTES dos campos do golpe, então até um registro legado em inglês (nome/descrição
// vindos da PokeAPI, como em cache antiga ou estado salvo antigo) precisa renderizar
// "Luz da Ruína" e a descrição pt-BR — é exatamente o defeito visto na UI.

const legacyLightOfRuin: Move = createMove({
  name: 'light-of-ruin',
  displayName: 'Light of Ruin',
  type: 'fairy',
  power: 140,
  accuracy: 90,
  isStatus: false,
  damageClass: 'special',
  priority: 0,
  description:
    'Drawing power from the Eternal Flower, the user fires a powerful beam of light. This also damages the user quite a lot.',
  uses: 2,
  maxUses: 2,
  recoilType: 'damage',
  recoilValue: DAMAGE_RECOIL_MOVES['light-of-ruin'],
  effect: MOVE_EFFECTS['light-of-ruin'],
});

const user: Pokemon = createPokemon({
  id: 669,
  name: 'Floette Eterna',
  ability: 'synchronize',
  types: ['fairy'],
  hp: 300,
  maxHP: 300,
  attackStat: 80,
  defenseStat: 80,
  spAttackStat: 120,
  spDefenseStat: 100,
  speedStat: 90,
  moves: [legacyLightOfRuin],
});

const target: Pokemon = createPokemon({
  id: 18,
  name: 'Pidgeot',
  ability: 'keen-eye',
  types: ['normal', 'flying'],
  hp: 280,
  maxHP: 280,
  attackStat: 80,
  defenseStat: 75,
  spAttackStat: 70,
  spDefenseStat: 70,
  speedStat: 101,
});

describe('MoveButton de Light of Ruin', () => {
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

  const renderButton = (move: Move = legacyLightOfRuin) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <MoveButton
          move={move}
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

  it('mantém tradução, descrição, recuo e registro do golpe', () => {
    expect(MOVE_TRANSLATIONS['light-of-ruin']).toBe('Luz da Ruína');
    expect(MOVE_DESCRIPTIONS['light-of-ruin']).toBe(
      'O usuário libera uma luz arrasadora, mas sofre dano igual à metade do dano causado no alvo.',
    );
    expect(DAMAGE_RECOIL_MOVES['light-of-ruin']).toBe(0.5);
    expect(MOVE_EFFECTS['light-of-ruin']).toEqual({ status: 'recoil', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('light-of-ruin')).toBe(true);
    expect(legacyLightOfRuin.recoilType).toBe('damage');
    expect(legacyLightOfRuin.recoilValue).toBe(0.5);
  });

  it('renderiza nome e dados em pt-BR mesmo com o registro do golpe em inglês', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Luz da Ruína');
    expect(text).not.toContain('Light of Ruin');
    expect(text).toContain('Tipo: Fada');
    expect(text).toContain('Poder: 140');
    expect(text).toContain('90%');
    expect(text).toContain('PP: 2/2');
    expect(button.getAttribute('aria-label')).toBe('Luz da Ruína, Poder 140, 2 de 2 PP');
  });

  it('publica a descrição pt-BR no toast, e não o texto em inglês', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Luz da Ruína');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['light-of-ruin']);
    expect(toastDetail).not.toContain('Drawing power');
  });
});
