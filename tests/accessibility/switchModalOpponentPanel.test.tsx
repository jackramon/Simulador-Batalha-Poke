/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchModal } from '../../components/BattleModals';
import { createPokemon, createStatStages } from '../factories';
import { getRawStat } from '../../services/battleUtils';
import { ABILITY_EFFECTS } from '../../data/abilities';
import { ITEMS_DATA } from '../../data/items';
import { Pokemon } from '../../types';

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const activePokemon = createPokemon({
  id: 1,
  name: 'Venusaur',
  instanceId: 'p1-slot-0',
  spriteUrl: pixel,
  ability: 'overgrow',
});

const team = [
  activePokemon,
  createPokemon({ id: 3, name: 'Charizard', instanceId: 'p1-slot-1', spriteUrl: pixel }),
];

const createOpponent = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 6,
  name: 'Charizard',
  instanceId: 'p2-slot-0',
  spriteUrl: pixel,
  types: ['fire', 'flying'],
  ability: 'blaze',
  heldItem: 'leftovers',
  teraType: 'water',
  level: 50,
  hp: 123,
  maxHP: 200,
  statStages: createStatStages({ attack: 2, defense: -1 }),
  statusEffects: { burn: { turns: 3 }, flinch: { turns: 0 } },
  ...overrides,
});

const fullOpponent = createOpponent();

describe('painel de informações do adversário no modal de troca', () => {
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

  const renderModal = (
    opponent: Pokemon | null,
    onSelect = vi.fn(),
    onCancel = vi.fn(),
    canCancel = true,
  ) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <SwitchModal
          player={1}
          team={team}
          currentActive={activePokemon}
          opponent={opponent}
          weather="none"
          aiHighlightId={null}
          onSelect={onSelect}
          onCancel={onCancel}
          canCancel={canCancel}
        />,
      );
    });
    return { onSelect, onCancel };
  };

  const getPanel = () => document.querySelector<HTMLElement>('[role="complementary"]');

  it('renderiza os dados do adversário com os valores usados pelos cartões', () => {
    renderModal(fullOpponent);

    const panel = getPanel();
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('aria-label')).toBe('Informações do adversário');

    const text = panel?.textContent ?? '';
    expect(text).toContain('Charizard');
    expect(text).toContain('Nv. 50');
    expect(text).toContain('PV: 123/200');
    expect(text).toContain('Fogo');
    expect(text).toContain('Voador');
    expect(text).toContain(`Hab: ${ABILITY_EFFECTS.blaze.name}`);
    expect(text).toContain(`Item: ${ITEMS_DATA.leftovers.name}`);
    expect(text).toContain('Tipo Tera: Água');
    expect(text).toContain('Queimadura');
    expect(text).not.toContain('Golpes');

    for (const stat of ['attack', 'defense', 'spAttack', 'spDefense', 'speed'] as const) {
      const row = panel?.querySelector<HTMLElement>(`[data-stat="${stat}"]`);
      expect(row).not.toBeNull();
      const expected = getRawStat(fullOpponent, stat, 'none', 'none', false, activePokemon.ability);
      expect(row?.textContent).toContain(String(expected));
    }
  });

  it('expõe equivalentes textuais para setas de estágios e não adiciona interação', () => {
    renderModal(fullOpponent);

    const panel = getPanel()!;
    const up = panel.querySelector<HTMLElement>('[data-stat="attack"]')!;
    const down = panel.querySelector<HTMLElement>('[data-stat="defense"]')!;

    expect(up.textContent).toContain('▲');
    expect(up.textContent).toContain('estágio de Ataque aumentado');
    expect(down.textContent).toContain('▼');
    expect(down.textContent).toContain('estágio de Defesa reduzido');

    const interactive = panel.querySelectorAll('a[href], button, input, select, textarea, [tabindex]');
    expect(interactive.length).toBe(0);
  });

  it('exibe marcadores de Mega e Tera quando o adversário está transformado', () => {
    const transformed = createOpponent({
      isMega: true,
      isTerastallized: true,
      teraType: 'dragon',
      statusEffects: {},
    });

    renderModal(transformed);

    const text = getPanel()?.textContent ?? '';
    expect(text).toContain('Mega');
    expect(text).toContain('Terastalizado');
    expect(text).toContain('Tipo Tera: Dragão');
  });

  it('não renderiza painel quando opponent é nulo, mantendo a escolha de substituto', () => {
    const { onSelect } = renderModal(null);

    expect(getPanel()).toBeNull();

    const charizard = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Charizard'))!;
    expect(charizard.disabled).toBe(false);
    charizard.click();

    expect(onSelect).toHaveBeenCalledWith(team[1]);
  });

  it('atualiza o painel ao receber um novo adversário', () => {
    renderModal(fullOpponent);
    expect(getPanel()?.textContent).toContain('PV: 123/200');

    const swapped = createOpponent({
      name: 'Blastoise',
      hp: 50,
      maxHP: 100,
      types: ['water'],
      heldItem: null,
      teraType: undefined,
      statStages: createStatStages(),
      statusEffects: { paralysis: { turns: 2 } },
    });

    act(() => {
      root!.render(
        <SwitchModal
          player={1}
          team={team}
          currentActive={activePokemon}
          opponent={swapped}
          weather="none"
          aiHighlightId={null}
          onSelect={vi.fn()}
          onCancel={vi.fn()}
          canCancel={true}
        />,
      );
    });

    const text = getPanel()?.textContent ?? '';
    expect(text).toContain('Blastoise');
    expect(text).toContain('PV: 50/100');
    expect(text).toContain('Água');
    expect(text).toContain('Paralisia');
    expect(text).not.toContain('Tipo Tera:');
    expect(text).not.toContain('Item:');
  });

  it('preserva foco inicial, Escape e cancelamento com o painel presente', () => {
    const { onCancel } = renderModal(fullOpponent);
    expect(document.activeElement?.textContent).toContain('Charizard');

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});