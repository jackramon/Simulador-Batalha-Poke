/** @vitest-environment happy-dom */
import React from 'react';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BagModal } from '../../components/BagModal';
import { createBagItem, createMove, createPlayerInventory, createPokemon } from '../factories';

// Hotfix UX-04 — modo escuro da mochila nas quatro views (lista, detalhes, alvo e golpe).
// Como o happy-dom não aplica Tailwind, o contrato é o par claro/escuro por elemento.

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const LIGHT_SURFACES = ['bg-white', 'bg-white/80', 'bg-gray-50', 'bg-gray-100', 'bg-gray-200'];

const tokensOf = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

const lightSurfacesWithoutDarkPair = (root: Element) =>
  Array.from(root.querySelectorAll('*'))
    .filter(element => {
      const tokens = tokensOf(element);
      if (!tokens.some(token => LIGHT_SURFACES.includes(token))) return false;
      return !tokens.some(token => token.startsWith('dark:bg-'));
    })
    .map(element => tokensOf(element).join(' '));

const healthyPokemon = createPokemon({
  id: 25,
  name: 'Pikachu',
  instanceId: 'p1-slot-0',
  hp: 50,
  maxHP: 100,
  spriteUrl: pixel,
  moves: [
    createMove({ name: 'thunderbolt', displayName: 'Raio', uses: 5, maxUses: 15 }),
    createMove({ name: 'quick-attack', displayName: 'Ataque Rápido', uses: 35, maxUses: 35 }),
  ],
});

const faintedPokemon = createPokemon({
  id: 6,
  name: 'Charizard',
  instanceId: 'p1-slot-1',
  hp: 0,
  maxHP: 150,
  spriteUrl: pixel,
  isFainted: true,
});

const fullHpPokemon = createPokemon({
  id: 3,
  name: 'Venusaur',
  instanceId: 'p1-slot-2',
  hp: 120,
  maxHP: 120,
  spriteUrl: pixel,
});

const team = [healthyPokemon, faintedPokemon, fullHpPokemon];

describe('modo escuro da mochila', () => {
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

  const mount = (overrides: Partial<React.ComponentProps<typeof BagModal>> = {}) => {
    const onUseItem = vi.fn();
    const onGiveItem = vi.fn();
    const onCancel = vi.fn();
    act(() => {
      root = createRoot(container);
      root.render(
        <BagModal
          inventory={createPlayerInventory({
            items: [
              createBagItem({ id: 'potion', quantity: 2 }),
              createBagItem({ id: 'ether', quantity: 1 }),
              createBagItem({ id: 'leppa-berry', quantity: 1 }),
            ],
          })}
          team={team}
          currentActiveId={healthyPokemon.id}
          currentActiveInstanceId={healthyPokemon.instanceId}
          onUseItem={onUseItem}
          onGiveItem={onGiveItem}
          onCancel={onCancel}
          {...overrides}
        />,
      );
    });
    return { onUseItem, onGiveItem, onCancel };
  };

  const getDialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const findButton = (text: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
    .find(button => button.textContent?.includes(text));

  it('o diálogo, o título e o botão de fechar escurecem no tema escuro', () => {
    mount();

    const dialog = getDialog();
    const dialogClass = dialog.getAttribute('class') ?? '';
    expect(dialogClass).toContain('bg-white dark:bg-slate-800');
    expect(dialogClass).toContain('dark:text-slate-100');

    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
    expect(title.getAttribute('class')).toContain('text-gray-800');
    expect(title.getAttribute('class')).toContain('dark:text-slate-100');

    const close = dialog.querySelector<HTMLButtonElement>('[aria-label="Fechar mochila"]')!;
    expect(close.getAttribute('class')).toContain('text-gray-400');
    expect(close.getAttribute('class')).toContain('dark:text-slate-400');
  });

  it('abas ativas e inativas têm contraste nos dois temas', () => {
    mount();

    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs.map(tab => tab.textContent)).toEqual(['Remédios', 'Batalha', 'Frutas', 'Itens']);

    const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true')!;
    expect(active.getAttribute('class')).toContain('bg-indigo-600');
    expect(active.getAttribute('class')).toContain('text-white');

    const inactive = tabs.filter(tab => tab.getAttribute('aria-selected') === 'false');
    expect(inactive.length).toBe(3);
    for (const tab of inactive) {
      const tabClass = tab.getAttribute('class') ?? '';
      expect(tabClass).toContain('text-gray-500');
      expect(tabClass).toContain('dark:text-slate-300');
      expect(tabClass).toContain('hover:bg-gray-200');
      expect(tabClass).toContain('dark:hover:bg-slate-700');
    }

    const tablist = document.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(tablist.getAttribute('class')).toContain('dark:border-slate-600');

    act(() => tabs[2].click());
    const frutas = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find(tab => tab.textContent === 'Frutas')!;
    expect(frutas.getAttribute('aria-selected')).toBe('true');
  });

  it('a lista de itens tem superfícies, ícones e textos escuros', () => {
    mount();

    const dialog = getDialog();
    const rows = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[aria-label*="quantidade"]'));
    expect(rows.length).toBe(2);

    for (const row of rows) {
      const rowClass = row.getAttribute('class') ?? '';
      expect(rowClass).toContain('bg-white');
      expect(rowClass).toContain('dark:bg-slate-700');
      expect(rowClass).toContain('dark:border-slate-600');

      const icon = row.querySelector<HTMLElement>('.bg-gray-100')!;
      expect(icon.getAttribute('class')).toContain('dark:bg-slate-600');

      const name = Array.from(row.querySelectorAll<HTMLElement>('.font-bold'))
        .find(candidate => candidate.textContent?.includes('Poção') || candidate.textContent?.includes('Éter'))!;
      expect(name.getAttribute('class')).toContain('dark:text-slate-100');

      const quantity = Array.from(row.querySelectorAll<HTMLElement>('span'))
        .find(span => span.textContent?.startsWith('x'))!;
      expect(quantity.getAttribute('class')).toContain('dark:bg-slate-600');
      expect(quantity.getAttribute('class')).toContain('dark:text-slate-200');
    }

    expect(lightSurfacesWithoutDarkPair(dialog)).toEqual([]);
  });

  it('a view de detalhes não fica branca e o VOLTAR retorna à lista', () => {
    const { onUseItem } = mount();

    act(() => findButton('Poção')!.click());

    const dialog = getDialog();
    const header = dialog.querySelector<HTMLElement>('.bg-gray-50')!;
    expect(header.getAttribute('class')).toContain('dark:bg-slate-700');
    expect(header.getAttribute('class')).toContain('dark:border-slate-600');

    const spriteBox = header.querySelector<HTMLElement>('.bg-white')!;
    expect(spriteBox.getAttribute('class')).toContain('dark:bg-slate-800');
    expect(spriteBox.getAttribute('class')).toContain('dark:border-slate-600');

    const itemName = header.querySelector<HTMLElement>('h3')!;
    expect(itemName.getAttribute('class')).toContain('text-indigo-800');
    expect(itemName.getAttribute('class')).toContain('dark:text-indigo-200');

    const description = dialog.querySelector<HTMLElement>('p')!;
    const descClass = description.getAttribute('class') ?? '';
    expect(descClass).toContain('bg-yellow-50');
    expect(descClass).toContain('dark:bg-slate-700');
    expect(descClass).toContain('text-gray-700');
    expect(descClass).toContain('dark:text-slate-200');

    expect(lightSurfacesWithoutDarkPair(dialog)).toEqual([]);

    const back = findButton('VOLTAR')!;
    expect(back.getAttribute('class')).toContain('dark:bg-slate-600');
    act(() => back.click());
    expect(document.querySelectorAll('[role="tab"]').length).toBe(4);

    act(() => findButton('Poção')!.click());
    act(() => findButton('USAR')!.click());

    const target = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Usar item em"]'))
      .find(button => button.getAttribute('aria-label')?.includes('Pikachu'))!;
    act(() => target.click());
    expect(onUseItem).toHaveBeenCalledWith('potion', healthyPokemon.id, undefined, healthyPokemon.instanceId);
  });

  it('a view de alvo não fica branca, inclusive nos estados desabilitados', () => {
    mount();

    act(() => findButton('Poção')!.click());
    act(() => findButton('USAR')!.click());

    const dialog = getDialog();
    const heading = Array.from(dialog.querySelectorAll<HTMLElement>('h3'))
      .find(h => h.textContent?.includes('Usar em quem?'))!;
    expect(heading.getAttribute('class')).toContain('text-gray-800');
    expect(heading.getAttribute('class')).toContain('dark:text-slate-100');

    const targets = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[aria-label^="Usar item em"]'));
    expect(targets.length).toBe(3);

    const enabled = targets.find(button => !button.disabled)!;
    expect(enabled.getAttribute('class')).toContain('bg-white');
    expect(enabled.getAttribute('class')).toContain('dark:bg-slate-700');

    const disabled = targets.filter(button => button.disabled);
    expect(disabled.length).toBe(2);
    for (const button of disabled) {
      const buttonClass = button.getAttribute('class') ?? '';
      expect(buttonClass).toContain('bg-gray-100');
      expect(buttonClass).toContain('dark:bg-slate-900/60');
      expect(buttonClass).toContain('dark:border-slate-600');
    }

    const reason = dialog.querySelector<HTMLElement>('.text-red-500')!;
    expect(reason.getAttribute('class')).toContain('dark:text-red-300');
    expect(reason.getAttribute('class')).toContain('dark:bg-slate-800');

    expect(lightSurfacesWithoutDarkPair(dialog)).toEqual([]);

    const back = findButton('VOLTAR')!;
    act(() => back.click());
    // A view de alvo retorna aos detalhes do item (não à lista).
    expect(document.querySelectorAll('[role="tab"]').length).toBe(0);
    expect(Array.from(document.querySelectorAll<HTMLElement>('h3'))
      .some(h => h.textContent?.includes('Poção'))).toBe(true);
  });

  it('a view de seleção de golpe não fica branca e continua escolhendo o golpe', () => {
    const { onUseItem } = mount();

    act(() => findButton('Poção')!.click());
    act(() => findButton('VOLTAR')!.click());
    act(() => findButton('Éter')!.click());
    act(() => findButton('USAR')!.click());

    const target = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Usar item em"]'))
      .find(button => button.getAttribute('aria-label')?.includes('Pikachu'))!;
    act(() => target.click());

    const dialog = getDialog();
    const heading = Array.from(dialog.querySelectorAll<HTMLElement>('h3'))
      .find(h => h.textContent?.includes('Restaurar PP'))!;
    expect(heading.getAttribute('class')).toContain('dark:text-slate-100');

    const moves = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[aria-label^="Restaurar PP de"]'));
    expect(moves.length).toBe(2);

    const usable = moves.find(button => !button.disabled)!;
    expect(usable.getAttribute('class')).toContain('dark:bg-slate-700');
    expect(usable.getAttribute('class')).toContain('dark:hover:bg-slate-600');

    const fullMove = moves.find(button => button.disabled)!;
    expect(fullMove.getAttribute('class')).toContain('bg-gray-100');
    expect(fullMove.getAttribute('class')).toContain('dark:bg-slate-900/60');
    expect(fullMove.getAttribute('class')).toContain('dark:border-slate-600');

    const bar = dialog.querySelector<HTMLElement>('.bg-gray-200')!;
    expect(bar.getAttribute('class')).toContain('dark:bg-slate-600');

    expect(lightSurfacesWithoutDarkPair(dialog)).toEqual([]);

    act(() => usable.click());
    expect(onUseItem).toHaveBeenCalledWith('ether', healthyPokemon.id, 'thunderbolt', healthyPokemon.instanceId);

    const back = findButton('VOLTAR')!;
    act(() => back.click());
    expect(document.querySelectorAll('[role="tab"]').length).toBe(0);
    expect(Array.from(document.querySelectorAll<HTMLElement>('h3'))
      .some(h => h.textContent?.includes('Usar em quem?'))).toBe(true);
  });

  it('preserva o estado escolhido pela IA com superfície escura e sem Escape', async () => {
    const onCancel = vi.fn();
    mount({
      aiSelection: { itemId: 'potion', targetId: healthyPokemon.id, targetInstanceId: healthyPokemon.instanceId, isGive: false },
      onCancel,
    });

    const dialog = getDialog();
    expect(dialog.getAttribute('class')).toContain('dark:bg-slate-800');

    const banner = Array.from(dialog.querySelectorAll<HTMLElement>('div'))
      .find(div => div.textContent?.includes('A IA está utilizando um item'))!;
    expect(banner.getAttribute('class')).toContain('bg-indigo-600');

    dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('expõe o selo de pedra Mega equipável com par claro/escuro (contrato estático)', () => {
    const src = readFileSync('components/BagModal.tsx', 'utf8');
    expect(src).toContain('data-mega-stone-hint');
    expect(src).toContain('dark:bg-fuchsia-900/60');
  });
});
