/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveButton } from '../../components/MoveButton';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS, STATUS_TRANSLATIONS } from '../../data/translations';
import { MOVE_EFFECTS } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import { createMove, createPokemon } from '../factories';
import type { Move, Pokemon } from '../../types';

// Cabeçada Zen: descrição era só o nome repetido ('Cabeçada Zen').
// O efeito já existia (flinch 20% em MOVE_EFFECTS, rótulo 'Recuar').

export const ZEN_HEADBUTT_DESCRIPTION =
  'O usuário ataca o alvo com a cabeça envolta em poder psíquico. Pode fazer o alvo recuar.';

const zenHeadbutt: Move = createMove({
  name: 'zen-headbutt',
  displayName: 'Zen Headbutt',
  description: 'Zen Headbutt',
  type: 'psychic',
  power: 80,
  accuracy: 90,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 15,
  maxUses: 15,
  pp: 15,
  effect: MOVE_EFFECTS['zen-headbutt'],
});

const user: Pokemon = createPokemon({
  id: 555,
  name: 'Darmanitan',
  ability: 'sheer-force',
  types: ['psychic'],
  hp: 400,
  maxHP: 400,
  attackStat: 140,
  defenseStat: 110,
  spAttackStat: 60,
  spDefenseStat: 110,
  speedStat: 95,
  moves: [zenHeadbutt],
});

const target: Pokemon = createPokemon({
  id: 143,
  name: 'Snorlax',
  ability: 'thick-fat',
  types: ['normal'],
  hp: 2000,
  maxHP: 2000,
  attackStat: 110,
  defenseStat: 65,
  spAttackStat: 65,
  spDefenseStat: 110,
  speedStat: 30,
});

describe('MoveButton de Cabeçada Zen', () => {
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
          move={zenHeadbutt}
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

  it('publica tradução, descrição completa, efeito flinch 20% e registro implementado', () => {
    expect(MOVE_TRANSLATIONS['zen-headbutt']).toBe('Cabeçada Zen');
    expect(MOVE_DESCRIPTIONS['zen-headbutt']).toBe(ZEN_HEADBUTT_DESCRIPTION);
    expect(MOVE_DESCRIPTIONS['zen-headbutt']).not.toBe(MOVE_TRANSLATIONS['zen-headbutt']);
    expect(MOVE_EFFECTS['zen-headbutt']).toEqual({ status: 'flinch', chance: 20 });
    expect(STATUS_TRANSLATIONS['flinch'].name).toBe('Recuar');
    expect(IMPLEMENTED_MOVES.has('zen-headbutt')).toBe(true);
  });

  it('mostra nome pt-BR mesmo com o registro do golpe em inglês, com Poder 80, Tipo Psíquico, PP e rótulo Recuar', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Cabeçada Zen');
    expect(text).toContain('90%');
    expect(text).toContain('Poder: 80');
    expect(text).toContain('Tipo: Psíquico');
    expect(text).toContain('PP: 15/15');
    expect(text).toContain(STATUS_TRANSLATIONS['flinch'].name);
    expect(button.getAttribute('aria-label')).toBe('Cabeçada Zen, Poder 80, 15 de 15 PP');
  });

  it('exibe a descrição pt-BR completa pelo botão de informação (não o nome repetido)', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Cabeçada Zen');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(ZEN_HEADBUTT_DESCRIPTION);
  });
});
