/** @vitest-environment happy-dom */
import React, { createRef } from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BagModal } from '../../components/BagModal';
import { TeamBuilderModal } from '../../components/TeamBuilderModal';
import { ShowdownImportPanel } from '../../components/ShowdownImportPanel';
import ReplayPlayer from '../../components/ReplayPlayer';
import { BattleLogs } from '../../components/BattleLayout';
import { createBattleState, createBagItem, createMove, createPlayerInventory, createPokemon } from '../factories';

vi.mock('../../services/showdownParser', () => ({
  ShowdownParseError: class ShowdownParseError extends Error {
    code = 'mock';
  },
  parseShowdownTeam: vi.fn(async () => [createPokemon({ name: 'Charizard' })]),
  exportShowdownTeam: vi.fn(() => 'Charizard'),
}));

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const pokemon = createPokemon({
  id: 25,
  name: 'Pikachu',
  instanceId: 'p1-slot-0',
  hp: 50,
  maxHP: 100,
  spriteUrl: pixel,
  possibleAbilities: ['static', 'lightning-rod'],
  moves: [
    createMove({ name: 'thunderbolt', displayName: 'Raio', uses: 5, maxUses: 15 }),
    createMove({ name: 'quick-attack', displayName: 'Ataque Rápido' }),
  ],
});

const pressKey = (element: Element, key: string) => {
  element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

const findButton = (text: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
  .find(button => button.textContent?.includes(text));

describe('controles interativos e regiões vivas', () => {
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

  const mount = (element: React.ReactElement) => {
    act(() => {
      root = createRoot(container);
      root.render(element);
    });
  };

  it('Bag usa diálogo nomeado, botões nativos para item/alvo e respeita aiSelection no Escape', async () => {
    const onUseItem = vi.fn();
    const onCancel = vi.fn();
    mount(
      <BagModal
        inventory={createPlayerInventory({ items: [createBagItem({ id: 'potion', quantity: 2 })] })}
        team={[pokemon]}
        currentActiveId={pokemon.id}
        currentActiveInstanceId={pokemon.instanceId}
        onUseItem={onUseItem}
        onGiveItem={vi.fn()}
        onCancel={onCancel}
      />,
    );

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toContain('Mochila');

    act(() => {
      findButton('Poção')!.click();
    });
    act(() => {
      findButton('USAR')!.click();
    });
    const target = findButton('Pikachu')!;
    expect(target.tagName).toBe('BUTTON');
    act(() => target.click());
    expect(onUseItem).toHaveBeenCalledWith('potion', 25, undefined, 'p1-slot-0');

    await act(async () => root!.unmount());
    root = undefined;
    mount(
      <BagModal
        inventory={createPlayerInventory({ items: [createBagItem()] })}
        team={[pokemon]}
        aiSelection={{ itemId: 'potion', targetId: 25, isGive: false }}
        onUseItem={vi.fn()}
        onGiveItem={vi.fn()}
        onCancel={onCancel}
      />,
    );
    pressKey(document.querySelector<HTMLElement>('[role="dialog"]')!, 'Escape');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Team Builder nomeia selects, entradas e botões somente com ícone', () => {
    mount(
      <TeamBuilderModal
        onSave={vi.fn()}
        onCancel={vi.fn()}
        playerNum={1}
        initialTeam={[pokemon]}
        teamSize={2}
        randomLevels={true}
      />,
    );

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toContain('Construtor de Equipe');
    expect(document.querySelector('[aria-label="Fechar construtor de equipe"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Buscar Pokémon do slot 2"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Sortear Pokémon aleatório do slot 2"]')).not.toBeNull();

    const itemSelect = document.querySelector('[aria-label="Item do slot 1"]');
    expect(itemSelect).not.toBeNull();

    const move = findButton('Raio')!;
    expect(move.tagName).toBe('BUTTON');
    expect(move.getAttribute('aria-label')).toContain('Raio');

    act(() => findButton('Atributos')!.click());
    expect(document.querySelector('[aria-label="Nível do slot 1"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Habilidade do slot 1"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="EVs de HP do slot 1"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="IVs de HP do slot 1"]')).not.toBeNull();
  });

  it('Replay expõe diálogo nomeado e anuncia erro de upload como alert', async () => {
    mount(<ReplayPlayer onClose={vi.fn()} />);

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toContain('Player de Replay');
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.getAttribute('aria-label')).toContain('replay');

    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['{ inválido'], 'replay.json', { type: 'application/json' })],
    });
    await act(async () => {
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.getAttribute('aria-live')).toBe('assertive');
    expect(alert?.textContent).toBeTruthy();
  });

  it('estado do Showdown separa mensagem legítima (polite) de erro (assertive)', () => {
    mount(
      <ShowdownImportPanel
        playerNum={1}
        teamSize={1}
        accent="green"
        currentTeam={null}
        onImported={vi.fn()}
      />,
    );
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea')!;
    act(() => findButton('Importar texto')!.click());
    const alert = document.querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.getAttribute('aria-live')).toBe('assertive');
    expect(alert?.textContent).toContain('Cole o texto');
  });

  it('logs da batalha formam região viva e termos clicáveis são botões', () => {
    const state = createBattleState([pokemon], [createPokemon({ id: 6, name: 'Charizard' })], {
      logs: [{ message: 'Pikachu usou Raio!', color: 'text-gray-700' }],
    });
    const ref = createRef<HTMLDivElement>();
    mount(<BattleLogs logs={state.logs} containerRef={ref} state={state} />);

    const log = document.querySelector<HTMLElement>('[role="log"]');
    expect(log?.getAttribute('aria-live')).toBe('polite');
    const term = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent === 'Pikachu');
    expect(term?.tagName).toBe('BUTTON');
    act(() => term!.click());
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
