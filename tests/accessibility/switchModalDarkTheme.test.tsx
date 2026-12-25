/** @vitest-environment happy-dom */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailsModal, SwitchModal } from '../../components/BattleModals';
import { createMove, createPokemon, createStatStages } from '../factories';
import { Pokemon } from '../../types';

// Hotfix UX-04 — modo escuro na tela de troca e no modal de detalhes.
// O happy-dom não aplica Tailwind, então o contrato verificado é o par de classes
// (superfície clara + contrapartida `dark:`) e o comportamento preservado.

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const LIGHT_SURFACES = ['bg-white', 'bg-white/80', 'bg-gray-50', 'bg-gray-100', 'bg-gray-200'];

const tokensOf = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

/** Todo painel claro precisa declarar a superfície escura no MESMO elemento. */
const lightSurfacesWithoutDarkPair = (root: Element) =>
  Array.from(root.querySelectorAll('*'))
    .filter(element => {
      const tokens = tokensOf(element);
      if (!tokens.some(token => LIGHT_SURFACES.includes(token))) return false;
      return !tokens.some(token => token.startsWith('dark:bg-'));
    })
    .map(element => tokensOf(element).join(' '));

const activePokemon = createPokemon({
  id: 1,
  name: 'Venusaur',
  instanceId: 'p1-slot-0',
  spriteUrl: pixel,
  ability: 'overgrow',
  heldItem: 'leftovers',
});

const benchPokemon = createPokemon({
  id: 3,
  name: 'Charizard',
  instanceId: 'p1-slot-1',
  spriteUrl: pixel,
  ability: 'blaze',
  heldItem: 'leftovers',
  moves: [
    createMove({ name: 'flamethrower', displayName: 'Lança-Chamas', type: 'fire', power: 90 }),
    createMove({ name: 'growl', displayName: 'Rosnado', type: 'normal', damageClass: 'status', power: 0 }),
  ],
});

const faintedPokemon = createPokemon({
  id: 9,
  name: 'Blastoise',
  instanceId: 'p1-slot-2',
  spriteUrl: pixel,
  isFainted: true,
  hp: 0,
});

const team = [activePokemon, benchPokemon, faintedPokemon];

const opponent: Pokemon = createPokemon({
  id: 6,
  name: 'Charizard',
  instanceId: 'p2-slot-0',
  spriteUrl: pixel,
  types: ['fire', 'flying'],
  ability: 'blaze',
  heldItem: 'leftovers',
  level: 50,
  hp: 123,
  maxHP: 200,
  statStages: createStatStages(),
});

describe('modo escuro da tela de troca', () => {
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

  const renderSwitchModal = (canCancel = true, onSelect = vi.fn(), onCancel = vi.fn()) => {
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

  const getDialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;

  it('o diálogo declara superfície e borda escuras mantendo o tema claro', () => {
    renderSwitchModal();

    const dialogClass = getDialog().getAttribute('class') ?? '';
    expect(dialogClass).toContain('bg-white');
    expect(dialogClass).toContain('dark:bg-slate-800');
    expect(dialogClass).toContain('border-indigo-200');
    expect(dialogClass).toContain('dark:border-slate-600');
  });

  it('títulos, textos principais e secundários têm contrapartida escura', () => {
    renderSwitchModal();

    const dialog = getDialog();
    const titleId = dialog.getAttribute('aria-labelledby')!;
    const title = document.getElementById(titleId)!;
    expect(title.getAttribute('class')).toContain('text-gray-800');
    expect(title.getAttribute('class')).toContain('dark:text-slate-100');

    const card = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'))
      .find(button => button.textContent?.includes('Charizard'))!;

    const name = card.querySelector<HTMLElement>('.font-bold')!;
    expect(name.getAttribute('class')).toContain('dark:text-slate-100');

    const level = Array.from(card.querySelectorAll<HTMLElement>('span'))
      .find(span => span.textContent?.startsWith('Lv.'))!;
    expect(level.getAttribute('class')).toContain('text-gray-500');
    expect(level.getAttribute('class')).toContain('dark:text-slate-400');

    const pv = Array.from(card.querySelectorAll<HTMLElement>('div'))
      .find(div => div.textContent?.startsWith('PV:'))!;
    expect(pv.getAttribute('class')).toContain('text-gray-600');
    expect(pv.getAttribute('class')).toContain('dark:text-slate-300');

    const item = Array.from(card.querySelectorAll<HTMLElement>('div'))
      .find(div => div.textContent?.startsWith('Item:'))!;
    expect(item.getAttribute('class')).toContain('text-amber-600');
    expect(item.getAttribute('class')).toContain('dark:text-amber-300');

    const ability = Array.from(card.querySelectorAll<HTMLElement>('div'))
      .find(div => div.textContent?.startsWith('Hab:'))!;
    expect(ability.getAttribute('class')).toContain('text-purple-600');
    expect(ability.getAttribute('class')).toContain('dark:text-purple-300');
  });

  it('cards de Pokémon, sprites e estados desabilitados usam superfícies escuras', () => {
    renderSwitchModal();

    const dialog = getDialog();
    const cards = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'));
    expect(cards.length).toBe(3);

    for (const card of cards) {
      const cardClass = card.getAttribute('class') ?? '';
      expect(cardClass).toMatch(/dark:(hover:)?bg-(slate|indigo)-/);
      const sprite = card.querySelector('img')!;
      expect(sprite.getAttribute('class')).toContain('bg-gray-100');
      expect(sprite.getAttribute('class')).toContain('dark:bg-slate-700');
    }

    const benchCard = cards.find(card => card.textContent?.includes('Charizard'))!;
    expect(benchCard.getAttribute('class')).toContain('bg-white');
    expect(benchCard.getAttribute('class')).toContain('dark:bg-slate-800');
    expect(benchCard.getAttribute('class')).toContain('hover:bg-gray-50');
    expect(benchCard.getAttribute('class')).toContain('dark:hover:bg-slate-700');

    const currentCard = cards.find(card => card.disabled && card.textContent?.includes('Venusaur'))!;
    expect(currentCard.getAttribute('class')).toContain('dark:bg-indigo-950/60');

    const faintedCard = cards.find(card => card.textContent?.includes('Blastoise'))!;
    expect(faintedCard.disabled).toBe(true);
    expect(faintedCard.getAttribute('class')).toContain('opacity-50');
    expect(faintedCard.getAttribute('class')).toContain('dark:bg-slate-900/60');
  });

  it('não deixa nenhum painel claro sem contrapartida escura', () => {
    renderSwitchModal();

    expect(lightSurfacesWithoutDarkPair(getDialog())).toEqual([]);
  });

  it('não introduz truncamento novo nos cards da troca', () => {
    renderSwitchModal();

    const dialog = getDialog();
    expect(dialog.querySelectorAll('[class*="truncate"]').length).toBe(0);

    const names = Array.from(dialog.querySelectorAll<HTMLElement>('button[aria-label^="Escolher"] .break-words'));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(name.getAttribute('class')).not.toContain('truncate');
    }
  });

  it('preserva foco inicial, seleção, Cancelar e Escape', () => {
    const { onSelect, onCancel } = renderSwitchModal();

    const bench = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'))
      .find(button => button.textContent?.includes('Charizard'))!;
    expect(document.activeElement).toBe(bench);

    act(() => bench.click());
    expect(onSelect).toHaveBeenCalledWith(benchPokemon);

    const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.trim() === 'Cancelar')!;
    expect(cancel.getAttribute('class')).toContain('dark:bg-slate-600');
    act(() => cancel.click());
    expect(onCancel).toHaveBeenCalledTimes(1);

    getDialog().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('mantém a troca obrigatória sem Cancelar e sem Escape', () => {
    const { onCancel } = renderSwitchModal(false);

    const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.trim() === 'Cancelar');
    expect(cancel).toBeUndefined();

    getDialog().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('expõe o selo de pedra Mega equipável com par claro/escuro (contrato estático)', () => {
    const src = readFileSync('components/BattleModals.tsx', 'utf8');
    expect(src).toContain('data-mega-stone-hint');
    expect(src).toContain('dark:bg-fuchsia-900/60');
    expect(src).toContain('inventory');
  });
});

describe('modo escuro do modal de detalhes', () => {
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

  const renderDetails = (pokemon: Pokemon = benchPokemon, onSelect = vi.fn(), onBack = vi.fn()) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <DetailsModal pokemon={pokemon} opponent={opponent} onSelect={onSelect} onBack={onBack} />,
      );
    });
    return { onSelect, onBack };
  };

  const getDialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;

  it('o diálogo, o título e o bloco de habilidade escurecem no tema escuro', () => {
    renderDetails();

    const dialog = getDialog();
    const dialogClass = dialog.getAttribute('class') ?? '';
    expect(dialogClass).toContain('bg-white dark:bg-slate-800');
    expect(dialogClass).toContain('dark:border-slate-600');

    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
    expect(title.getAttribute('class')).toContain('text-gray-800');
    expect(title.getAttribute('class')).toContain('dark:text-slate-100');

    const abilityBox = dialog.querySelector<HTMLElement>('.bg-indigo-50')!;
    expect(abilityBox.getAttribute('class')).toContain('dark:bg-indigo-950/60');
    expect(abilityBox.querySelector<HTMLElement>('.text-indigo-900')?.getAttribute('class')).toContain('dark:text-indigo-100');
    expect(abilityBox.querySelector<HTMLElement>('.text-indigo-700')?.getAttribute('class')).toContain('dark:text-indigo-200');
  });

  it('os cards de golpe usam superfície escura e textos legíveis', () => {
    renderDetails();

    const dialog = getDialog();
    const rows = Array.from(dialog.querySelectorAll<HTMLElement>('.bg-gray-50'));
    expect(rows.length).toBe(2);

    for (const row of rows) {
      expect(row.getAttribute('class')).toContain('dark:bg-slate-700');
      const name = row.querySelector<HTMLElement>('span')!;
      expect(name.getAttribute('class')).toContain('dark:text-slate-100');
      const meta = Array.from(row.querySelectorAll<HTMLElement>('div'))
        .find(div => div.textContent?.includes('Poder:'))!;
      expect(meta.getAttribute('class')).toContain('dark:text-slate-300');
    }

    expect(lightSurfacesWithoutDarkPair(dialog)).toEqual([]);
  });

  it('mantém Escolher este Pokémon e Voltar funcionando com estado desabilitado escuro', () => {
    const { onSelect, onBack } = renderDetails();

    const choose = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Escolher este Pokémon'))!;
    act(() => choose.click());
    expect(onSelect).toHaveBeenCalledWith(benchPokemon);

    const back = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.trim() === 'Voltar')!;
    expect(back.getAttribute('class')).toContain('dark:bg-slate-600');
    act(() => back.click());
    expect(onBack).toHaveBeenCalledTimes(1);

    act(() => {
      root!.render(
        <DetailsModal pokemon={faintedPokemon} opponent={opponent} onSelect={vi.fn()} onBack={vi.fn()} />,
      );
    });

    const faintedButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Desmaiado'))!;
    expect(faintedButton.disabled).toBe(true);
    expect(faintedButton.getAttribute('class')).toContain('dark:bg-slate-600');
  });
});
