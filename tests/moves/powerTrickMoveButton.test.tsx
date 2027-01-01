/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { MOVE_DESCRIPTIONS } from '../../data/translations';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes dos
// campos do golpe, então um registro legado em inglês (nome/descrição da
// PokeAPI) continua exibindo o pt-BR do dicionário.

const powerTrick: Move = createMove({
  name: 'power-trick',
  displayName: 'Power Trick',
  description: 'The Usuário employs its psychic power to switch its Attack with its Defense stat.',
  type: 'psychic',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  priority: 0,
  uses: 8,
  maxUses: 8,
  pp: 10,
  effect: { status: 'power-trick', chance: 100 },
});

const user: Pokemon = createPokemon({
  id: 344,
  name: 'Claydol',
  ability: 'levitate',
  types: ['ground', 'psychic'],
  hp: 300,
  maxHP: 300,
  attackStat: 60,
  defenseStat: 140,
  spAttackStat: 80,
  spDefenseStat: 120,
  speedStat: 80,
  moves: [powerTrick],
});

const target: Pokemon = createPokemon({
  id: 345,
  name: 'Baltoy',
  ability: 'levitate',
  types: ['ground', 'psychic'],
  hp: 250,
  maxHP: 250,
  attackStat: 40,
  defenseStat: 55,
  spAttackStat: 40,
  spDefenseStat: 70,
  speedStat: 55,
});

describe('MoveButton de Power Trick', () => {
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
          move={powerTrick}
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

  it('mostra nome pt-BR, Tipo Psíquico e PP 8/8, mesmo com o golpe legado em inglês', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Truque de Poder');
    expect(text).toContain('Tipo: Psíquico');
    expect(text).toContain('PP: 8/8');
    expect(text).not.toContain('Power Trick');
  });

  it('exibe a descrição pt-BR do dicionário pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Truque de Poder');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['power-trick']);
    expect(toastDetail).not.toContain('switch its Attack');
  });
});
