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

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes
// dos campos do golpe e o rótulo vem de STATUS_TRANSLATIONS[v-create-drop].

const vCreate: Move = createMove({
  name: 'v-create',
  displayName: MOVE_TRANSLATIONS['v-create'],
  description: MOVE_DESCRIPTIONS['v-create'],
  type: 'fire',
  power: 180,
  accuracy: 95,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['v-create'],
});

const user: Pokemon = createPokemon({
  id: 494,
  name: 'Victini',
  ability: 'victory-star',
  types: ['psychic', 'fire'],
  hp: 300,
  maxHP: 300,
  attackStat: 200,
  defenseStat: 100,
  spAttackStat: 100,
  spDefenseStat: 100,
  speedStat: 100,
  moves: [vCreate],
});

const target: Pokemon = createPokemon({
  id: 706,
  name: 'Goodra de Hisui',
  ability: 'synchronize',
  types: ['dragon', 'steel'],
  hp: 250,
  maxHP: 250,
  attackStat: 75,
  defenseStat: 150,
  spAttackStat: 110,
  spDefenseStat: 150,
  speedStat: 60,
});

describe('MoveButton de V-create (Criação V)', () => {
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
          move={vCreate}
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

  it('publica o efeito v-create-drop e marca o golpe como implementado', () => {
    expect(MOVE_EFFECTS['v-create']).toEqual({ status: 'v-create-drop', chance: 100 });
    expect(IMPLEMENTED_MOVES.has('v-create')).toBe(true);
  });

  it('mostra nome pt-BR, Poder 180, Tipo Fogo, PP 5/5 e rótulo Def/Vel ↓', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Criação V');
    expect(text).toContain('Poder: 180');
    expect(text).toContain('Tipo: Fogo');
    expect(text).toContain('PP: 5/5');
    expect(text).toContain('Def/Vel ↓');
    expect(button.getAttribute('aria-label')).toBe('Criação V, Poder 180, 5 de 5 PP');
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Criação V');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['v-create']);
  });
});
