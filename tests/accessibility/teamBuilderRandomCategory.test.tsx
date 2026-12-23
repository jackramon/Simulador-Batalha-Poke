/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamBuilderModal } from '../../components/TeamBuilderModal';
import { fetchTeam } from '../../services/api';
import { createMove, createPokemon } from '../factories';
import type { RandomPokemonCategory } from '../../data/pokemonCategories';

// Repasse do filtro global de categoria ao sorteio do construtor: o botão 🎲
// do slot precisa chamar fetchTeam('random', ..., categoriaSelecionada).

vi.mock('../../services/api', () => ({
  fetchTeam: vi.fn(),
  fetchRawPokemonData: vi.fn(async () => null),
}));

const mockFetchTeam = vi.mocked(fetchTeam);

const randomPokemon = () => createPokemon({
  id: 25,
  name: 'Pikachu',
  speciesId: 'pikachu',
  instanceId: 'p1-slot-0',
  hp: 120,
  maxHP: 120,
  attackStat: 80,
  spAttackStat: 70,
  speedStat: 90,
  moves: [createMove({ name: 'thunderbolt', displayName: 'Choque do Trovão', power: 90, type: 'electric' })],
});

const click = async (element: Element) => {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
};

describe('Construtor — sorteio respeita a categoria global', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  const mount = async (category?: RandomPokemonCategory) => {
    await act(async () => {
      root = createRoot(container);
      root.render(
        <TeamBuilderModal
          onSave={() => {}}
          onCancel={() => {}}
          playerNum={1}
          initialTeam={null}
          teamSize={6}
          randomLevels={false}
          randomPokemonCategory={category}
        />,
      );
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    mockFetchTeam.mockReset();
    mockFetchTeam.mockResolvedValue([randomPokemon()]);
  });

  afterEach(async () => {
    await act(async () => { root?.unmount(); });
    root = undefined;
    vi.unstubAllGlobals();
  });

  it.each([
    ['common', 'apenas comuns'],
    ['legendary-mythical', 'apenas lendários e míticos'],
    ['all', 'todos'],
  ] as const)('repasse "%s" (%s) ao fetchTeam do botão aleatório', async (category, _label) => {
    await mount(category);

    const button = document.querySelector('button[aria-label="Sortear Pokémon aleatório do slot 1"]');
    expect(button).not.toBeNull();
    await click(button!);

    expect(mockFetchTeam).toHaveBeenCalledTimes(1);
    const args = mockFetchTeam.mock.calls[0];
    expect(args[1]).toBe('random');
    expect(args[8]).toBe(category);
  });

  it('sem prop explícita usa o default "Todos" em vez de quebrar', async () => {
    await mount(undefined);

    const button = document.querySelector('button[aria-label="Sortear Pokémon aleatório do slot 1"]');
    await click(button!);

    expect(mockFetchTeam.mock.calls[0]?.[8]).toBe('all');
  });

  it('o botão continua acessível por teclado (botão nativo focável)', async () => {
    await mount('common');

    const button = document.querySelector('button[aria-label="Sortear Pokémon aleatório do slot 1"]') as HTMLButtonElement;
    button.focus();
    expect(document.activeElement).toBe(button);
  });
});
