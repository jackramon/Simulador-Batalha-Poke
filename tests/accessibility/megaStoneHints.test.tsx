/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchModal } from '../../components/BattleModals';
import { BagModal } from '../../components/BagModal';
import { getAssignableMegaStones, getEquippableMegaStones } from '../../utils/megaStoneHints';
import { createBagItem, createPlayerInventory, createPokemon } from '../factories';
import { Pokemon } from '../../types';

// Indicação de pedras Mega equipáveis — helper puro + renderização nos modais.
// happy-dom não aplica Tailwind: o contrato verificado é texto acessível,
// marcador `data-mega-stone-hint` e o par de classes claro/escuro.

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const charizard = createPokemon({
  id: 6,
  name: 'Charizard',
  speciesId: 'charizard',
  instanceId: 'p1-slot-0',
  spriteUrl: pixel,
  ability: 'blaze',
  heldItem: null,
});

const venusaurWithLeftovers = createPokemon({
  id: 3,
  name: 'Venusaur',
  speciesId: 'venusaur',
  instanceId: 'p1-slot-1',
  spriteUrl: pixel,
  ability: 'overgrow',
  heldItem: 'leftovers',
});

const charizardWithStoneEquipped = createPokemon({
  id: 6,
  name: 'Charizard',
  speciesId: 'charizard',
  instanceId: 'p1-slot-2',
  spriteUrl: pixel,
  ability: 'blaze',
  heldItem: 'charizardite-x',
});

const team = [charizard, venusaurWithLeftovers, charizardWithStoneEquipped];

const opponent: Pokemon = createPokemon({
  id: 9,
  name: 'Blastoise',
  speciesId: 'blastoise',
  instanceId: 'p2-slot-0',
  spriteUrl: pixel,
  types: ['water'],
  ability: 'torrent',
  level: 50,
  hp: 123,
  maxHP: 200,
});

const inventoryWithStones = createPlayerInventory({
  items: [
    createBagItem({ id: 'charizardite-x', quantity: 1 }),
    createBagItem({ id: 'charizardite-y', quantity: 1 }),
    createBagItem({ id: 'venusaurite', quantity: 2 }),
    createBagItem({ id: 'potion', quantity: 2 }),
  ],
});

describe('utils/megaStoneHints', () => {
  it('lista pedras da mochila compatíveis com a espécie, ignorando quantidade zero', () => {
    expect(getMegaStonesForSpeciesSafe(charizard)).toEqual(['charizardite-x', 'charizardite-y']);
    const empty = createPlayerInventory({ items: [createBagItem({ id: 'charizardite-x', quantity: 0 })] });
    expect(getAssignableMegaStones(charizard, empty)).toEqual([]);
  });

  it('detecta o apelido legado sableyeite como equipável ao Sableye', () => {
    const sableye = createPokemon({ id: 302, name: 'Sableye', speciesId: 'sableye', instanceId: 'p1-slot-9' });
    const bag = createPlayerInventory({ items: [createBagItem({ id: 'sableyeite', quantity: 1 })] });
    expect(getAssignableMegaStones(sableye, bag)).toEqual(['sablenite']);
  });

  it('alguém já segurando a pedra certa não é marcado como equipável', () => {
    const bag = createPlayerInventory({ items: [createBagItem({ id: 'charizardite-x', quantity: 1 })] });
    expect(getAssignableMegaStones(charizardWithStoneEquipped, bag)).toEqual([]);
    // Segurando pedra de outra espécie também não conta como equipável pela mochila.
    expect(getAssignableMegaStones(venusaurWithLeftovers, bag)).toEqual([]);
  });

  it('retorna lista vazia na ausência de mochila', () => {
    expect(getAssignableMegaStones(charizard, undefined)).toEqual([]);
  });
});

function getMegaStonesForSpeciesSafe(pokemon: Pokemon): string[] {
  return getAssignableMegaStones(pokemon, inventoryWithStones);
}

describe('indicação na janela de troca', () => {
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

  const renderSwitch = (overrides: Partial<React.ComponentProps<typeof SwitchModal>> = {}) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <SwitchModal
          player={1}
          team={team}
          currentActive={venusaurWithLeftovers}
          opponent={opponent}
          weather="none"
          aiHighlightId={null}
          onSelect={vi.fn()}
          onCancel={vi.fn()}
          canCancel
          {...overrides}
        />,
      );
    });
  };

  const hints = () => Array.from(document.querySelectorAll<HTMLElement>('[data-mega-stone-hint]'));

  it('sinaliza no card a pedra da mochila que o Pokémon pode receber', () => {
    renderSwitch({ inventory: inventoryWithStones });

    const matching = hints().filter(h => h.textContent?.includes('Charizardite X'));
    expect(matching.length).toBeGreaterThan(0);
    const hint = matching[0];
    expect(hint.textContent).toContain('Mega');
    expect(hint.getAttribute('class')).toContain('dark:');
  });

  it('não sinaliza quem já segura a pedra nem quem não tem pedra compatível na mochila', () => {
    renderSwitch({ inventory: inventoryWithStones });

    const cards = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'));
    const withHint = cards.filter(c => c.querySelector('[data-mega-stone-hint]'));
    // Só o Charizard sem item e o Venusaur (tem Venusaurite na mochila) são sinalizados;
    // o Charizard que já segura Charizardite X não é.
    expect(withHint.length).toBe(2);
    expect(withHint.map(c => c.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining('Charizard'),
      expect.stringContaining('Venusaur'),
    ]));
    // O Charizard que já segura a pedra mostra o item equipado, mas não o selo "Mega:" de equipável.
    const withoutHint = cards.filter(c => !c.querySelector('[data-mega-stone-hint]'));
    expect(withoutHint.length).toBe(1);
    expect(withoutHint[0].textContent).toContain('Charizard');
    expect(withoutHint[0].textContent).toContain('Charizardite X');
  });

  it('sem mochila (ou sem pedras), nenhum card é sinalizado', () => {
    renderSwitch();
    expect(hints()).toEqual([]);

    act(() => {
      root!.render(
        <SwitchModal
          player={1}
          team={team}
          currentActive={venusaurWithLeftovers}
          opponent={opponent}
          weather="none"
          aiHighlightId={null}
          onSelect={vi.fn()}
          onCancel={vi.fn()}
          canCancel
          inventory={createPlayerInventory({ items: [createBagItem({ id: 'potion', quantity: 1 })] })}
        />,
      );
    });
    expect(hints()).toEqual([]);
  });

  it('propaga a indicação para o aria-label do card', () => {
    renderSwitch({ inventory: inventoryWithStones });

    const card = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Escolher"]'))
      .find(c => c.textContent?.includes('Charizard') && c.querySelector('[data-mega-stone-hint]'))!;
    expect(card.getAttribute('aria-label')).toContain('Charizardite X');
  });
});

describe('indicação na mochila', () => {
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

  const renderBag = (overrides: Partial<React.ComponentProps<typeof BagModal>> = {}) => {
    const onGiveItem = vi.fn();
    act(() => {
      root = createRoot(container);
      root.render(
        <BagModal
          inventory={inventoryWithStones}
          team={team}
          currentActiveId={venusaurWithLeftovers.id}
          currentActiveInstanceId={venusaurWithLeftovers.instanceId}
          onUseItem={vi.fn()}
          onGiveItem={onGiveItem}
          onCancel={vi.fn()}
          {...overrides}
        />,
      );
    });
    return { onGiveItem };
  };

  const openHeldTab = () => {
    const tab = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find(t => t.textContent === 'Itens')!;
    act(() => tab.click());
  };

  const findButton = (text: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
    .find(b => b.textContent?.includes(text));

  it('a lista marca a pedra que algum Pokémon da equipe pode receber', () => {
    renderBag();
    openHeldTab();

    const row = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label*="quantidade"]'))
      .find(b => b.textContent?.includes('Charizardite X'))!;
    expect(row.querySelector('[data-mega-stone-hint]')?.textContent).toContain('Mega');
    expect(row.getAttribute('aria-label')).toContain('Charizardite X');
    expect(row.getAttribute('class')).toContain('dark:');
  });

  it('detalhes da pedra listam os Pokémon compatíveis da equipe', () => {
    renderBag();
    openHeldTab();

    act(() => findButton('Charizardite X')!.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const hint = Array.from(dialog.querySelectorAll<HTMLElement>('[data-mega-stone-hint]'))
      .find(h => h.textContent?.includes('Charizard'));
    expect(hint).toBeTruthy();
    expect(hint!.textContent).toContain('Charizardite X');
  });

  it('na escolha de alvo, o Pokémon compatível é destacado', () => {
    renderBag();
    openHeldTab();

    act(() => findButton('Charizardite X')!.click());
    act(() => findButton('DAR AO POKÉMON')!.click());

    const targets = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Dar item em"]'));
    const charizardTarget = targets.find(t => t.textContent?.includes('Charizard') && !t.disabled)!;
    expect(charizardTarget.querySelector('[data-mega-stone-hint]')).toBeTruthy();
    expect(charizardTarget.getAttribute('aria-label')).toContain('Charizardite X');

    // Venusaur está com Leftovers e sem pedra na mochila compatível além da Charizardite: sem sinalização.
    const venusaurTarget = targets.find(t => t.textContent?.includes('Venusaur'))!;
    expect(venusaurTarget.querySelector('[data-mega-stone-hint]')).toBeNull();
  });

  it('sem Pokémon compatível na equipe, a pedra não é sinalizada', () => {
    renderBag({ team: [createPokemon({ id: 25, name: 'Pikachu', speciesId: 'pikachu', instanceId: 'p1-slot-7', spriteUrl: pixel })] });
    openHeldTab();

    const row = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label*="quantidade"]'))
      .find(b => b.textContent?.includes('Charizardite X'))!;
    expect(row.querySelector('[data-mega-stone-hint]')).toBeNull();
  });
});
