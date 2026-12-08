/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchModal } from '../../components/BattleModals';
import { createPokemon, createStatStages } from '../factories';
import { Pokemon } from '../../types';

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const longName = 'Charizard com Nome Extremamente Longo Para Teste';

const activePokemon = createPokemon({
  id: 1,
  name: 'Venusaur',
  instanceId: 'p1-slot-0',
  spriteUrl: pixel,
  ability: 'overgrow',
  heldItem: 'leftovers',
});

const team = [
  activePokemon,
  createPokemon({
    id: 3,
    name: longName,
    instanceId: 'p1-slot-1',
    spriteUrl: pixel,
    heldItem: 'leftovers',
    ability: 'blaze',
  }),
];

const opponent: Pokemon = createPokemon({
  id: 6,
  name: longName,
  instanceId: 'p2-slot-0',
  spriteUrl: pixel,
  ability: 'blaze',
  heldItem: 'leftovers',
  level: 50,
  hp: 123,
  maxHP: 200,
  statStages: createStatStages(),
});

describe('layout responsivo do modal de troca', () => {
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
    opponentValue: Pokemon | null = opponent,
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
          opponent={opponentValue}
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

  it('usa um único diálogo largo com split-pane limitado', () => {
    renderModal();

    const dialogs = document.querySelectorAll('[role="dialog"]');
    expect(dialogs.length).toBe(1);

    const dialog = dialogs[0] as HTMLElement;
    const dialogClass = dialog.getAttribute('class') ?? '';
    expect(dialogClass).toContain('max-w-6xl');
    expect(dialogClass).not.toContain('max-w-2xl');
    expect(dialogClass).toContain('max-h-[90vh]');
    expect(dialogClass).toContain('overflow-y-auto');

    const split = dialog.querySelector<HTMLElement>('.flex.flex-col.lg\\:flex-row');
    expect(split).not.toBeNull();
    expect(split?.getAttribute('class')).toContain('lg:flex-row');
    expect(split?.getAttribute('class')).toContain('items-start');
  });

  it('dá à equipe a largura restante e limita o painel do adversário no desktop', () => {
    renderModal();

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const teamGrid = dialog.querySelector<HTMLElement>('.grid.grid-cols-1');
    expect(teamGrid).not.toBeNull();
    const teamClass = teamGrid?.getAttribute('class') ?? '';
    expect(teamClass).toContain('grid-cols-1');
    expect(teamClass).toContain('md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]');
    expect(teamClass).toContain('w-full');
    expect(teamClass).toContain('lg:w-auto');
    expect(teamClass).toContain('lg:flex-1');
    expect(teamClass).toContain('lg:min-w-0');

    const panel = document.querySelector<HTMLElement>('[role="complementary"]')!;
    const panelClass = panel.getAttribute('class') ?? '';
    expect(panelClass).toContain('lg:w-[19rem]');
    expect(panelClass).toContain('lg:shrink-0');
    expect(panelClass).toContain('lg:sticky');
    expect(panelClass).toContain('w-full');
    expect(panelClass).toContain('sm:w-80');

    // O happy-dom não calcula layout: as classes responsivas são a fonte
    // verificável aqui, e as larguras reais são medidas no smoke do bundle.
    expect(panelClass).toContain('lg:w-[19rem]');
  });

  it('quebra linha em nomes, itens e habilidades sem truncar', () => {
    renderModal();

    const panel = document.querySelector<HTMLElement>('[role="complementary"]')!;
    const panelText = panel.textContent ?? '';
    expect(panelText).toContain(longName);
    expect(panel.getAttribute('class')).not.toContain('truncate');

    const ability = panel.querySelector<HTMLElement>('.text-purple-700, .dark\\:text-purple-300');
    expect(ability?.getAttribute('class')).toContain('break-words');
    expect(ability?.getAttribute('class')).not.toContain('truncate');

    const item = panel.querySelector<HTMLElement>('.text-amber-700, .dark\\:text-amber-300');
    expect(item?.getAttribute('class')).toContain('break-words');
    expect(item?.getAttribute('class')).not.toContain('truncate');

    const selectableCard = Array.from(document.querySelectorAll<HTMLElement>('button[aria-label^="Escolher"]'))
      .find(button => button.textContent?.includes(longName))!;
    expect(selectableCard).toBeDefined();
    expect(selectableCard.textContent).toContain(longName);

    const itemLine = selectableCard.querySelector<HTMLElement>('.text-amber-600')!;
    expect(itemLine.getAttribute('class')).toContain('break-words');
    expect(itemLine.getAttribute('class')).not.toContain('truncate');
  });

  it('preserva seleção, foco inicial e Escape com o painel presente', () => {
    const { onSelect, onCancel } = renderModal();

    const selectable = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'))
      .find(button => button.textContent?.includes(longName))!;
    expect(document.activeElement?.textContent).toContain(longName);

    selectable.click();
    expect(onSelect).toHaveBeenCalledWith(team[1]);

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('bloqueia rolagem horizontal do fundo enquanto o modal está aberto', () => {
    renderModal();

    expect(document.body.style.overflowX).toBe('hidden');
    expect(document.documentElement.style.overflowX).toBe('hidden');
  });

  it('não cancela por Escape quando a troca é obrigatória', () => {
    const { onCancel } = renderModal(opponent, vi.fn(), vi.fn(), false);

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).not.toHaveBeenCalled();

    const cancelButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.trim() === 'Cancelar');
    expect(cancelButton).toBeUndefined();
  });
});