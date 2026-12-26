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

// Painel do golpe: MoveButton usa MOVE_TRANSLATIONS/MOVE_DESCRIPTIONS antes
// dos campos do golpe e o rótulo vem de STATUS_TRANSLATIONS['poison'].

const gunkShot: Move = createMove({
  name: 'gunk-shot',
  displayName: MOVE_TRANSLATIONS['gunk-shot'],
  description: MOVE_DESCRIPTIONS['gunk-shot'],
  type: 'poison',
  power: 120,
  accuracy: 80,
  isStatus: false,
  damageClass: 'physical',
  priority: 0,
  uses: 5,
  maxUses: 5,
  pp: 5,
  effect: MOVE_EFFECTS['gunk-shot'],
});

const user: Pokemon = createPokemon({
  id: 569,
  name: 'Garbodor',
  ability: 'stench',
  types: ['poison'],
  hp: 400,
  maxHP: 400,
  attackStat: 120,
  defenseStat: 110,
  spAttackStat: 60,
  spDefenseStat: 110,
  speedStat: 75,
  moves: [gunkShot],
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

describe('MoveButton de Tiro de Sujeira', () => {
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
          move={gunkShot}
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

  it('publica o efeito poison 30% e marca o golpe como implementado', () => {
    expect(MOVE_EFFECTS['gunk-shot']).toEqual({ status: 'poison', chance: 30 });
    expect(IMPLEMENTED_MOVES.has('gunk-shot')).toBe(true);
  });

  it('mostra nome pt-BR, Poder 120, Tipo Veneno, PP 5/5 e rótulo Veneno', () => {
    const button = renderButton();
    const text = button.textContent ?? '';

    expect(text).toContain('Tiro de Sujeira');
    expect(text).toContain('80%');
    expect(text).toContain('Poder: 120');
    expect(text).toContain('Tipo: Veneno');
    expect(text).toContain('PP: 5/5');
    expect(text).toContain(STATUS_TRANSLATIONS['poison'].name);
    expect(button.getAttribute('aria-label')).toBe('Tiro de Sujeira, Poder 120, 5 de 5 PP');
  });

  it('exibe a descrição pt-BR pelo botão de informação', () => {
    renderButton();

    const infoButton = document.querySelector<HTMLButtonElement>('button[aria-label^="Ver descrição"]')!;
    expect(infoButton.getAttribute('aria-label')).toBe('Ver descrição de Tiro de Sujeira');

    let toastDetail: string | undefined;
    const listener = (event: Event) => {
      toastDetail = (event as CustomEvent).detail;
    };
    window.addEventListener('show-toast', listener);
    infoButton.click();
    window.removeEventListener('show-toast', listener);

    expect(toastDetail).toBe(MOVE_DESCRIPTIONS['gunk-shot']);
  });
});
