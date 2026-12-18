/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamBuilderModal } from '../../components/TeamBuilderModal';
import { fetchRawPokemonData } from '../../services/api';
import { createMove, createPokemon } from '../factories';

// Construtor: o item novo aparece na lista de itens segurados e escolher a pedra
// carrega o perfil Mega pelo endpoint centralizado. PokeAPI sempre mockada.

vi.mock('../../services/api', () => ({
  fetchRawPokemonData: vi.fn(),
  fetchTeam: vi.fn(),
}));

const mockFetchRaw = vi.mocked(fetchRawPokemonData);

const createRawMega = (name: string, types: string[], ability: string) => ({
  id: 36,
  name,
  weight: 400,
  types: types.map(type => ({ type: { name: type } })),
  abilities: [{ ability: { name: ability } }],
  stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']
    .map(stat => ({ base_stat: 100, stat: { name: stat } })),
  sprites: {
    front_default: `front-${name}`,
    back_default: `back-${name}`,
    front_shiny: null,
    back_shiny: null,
    other: { 'official-artwork': { front_default: `art-${name}`, front_shiny: null } },
  },
});

const clefable = createPokemon({
  id: 36,
  name: 'Clefable',
  speciesId: 'clefable',
  instanceId: 'p1-slot-0',
  hp: 120,
  maxHP: 120,
  possibleAbilities: ['cute-charm'],
  ability: 'cute-charm',
  moves: [createMove({ name: 'moonblast', displayName: 'Força Lunar', uses: 10, maxUses: 10 })],
});

const floette = createPokemon({
  id: 670,
  name: 'Floette',
  speciesId: 'floette',
  instanceId: 'p1-slot-0',
  hp: 90,
  maxHP: 90,
  possibleAbilities: ['flower-veil'],
  ability: 'flower-veil',
  moves: [createMove({ name: 'fairy-wind', displayName: 'Vento de Fada', uses: 30, maxUses: 30 })],
});

const setSelectValue = (select: HTMLSelectElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('Construtor — pedras Mega de Legends Z-A', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  const mount = async (team: ReturnType<typeof createPokemon>[]) => {
    await act(async () => {
      root = createRoot(container);
      root.render(
        <TeamBuilderModal
          onSave={() => {}}
          onCancel={() => {}}
          playerNum={1}
          initialTeam={team}
          teamSize={1}
          randomLevels={false}
        />,
      );
    });
  };

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    mockFetchRaw.mockReset();
  });

  afterEach(async () => {
    await act(async () => { root?.unmount(); });
    root = undefined;
    vi.unstubAllGlobals();
  });

  it('lista as pedras novas de Z-A entre os itens segurados', async () => {
    await mount([clefable]);
    const select = document.querySelector('select[aria-label="Item do slot 1"]') as HTMLSelectElement;
    const values = Array.from(select.options).map(option => option.value);

    expect(values).toContain('clefablite');
    expect(values).toContain('raichunite-x');
    expect(values).toContain('baxcalibrite');
    expect(values).toContain('sablenite');
    expect(values).not.toContain('sableyeite');
  });

  it('carrega o perfil da pedra nova e libera a Mega no slot', async () => {
    mockFetchRaw.mockResolvedValue(createRawMega('clefable-mega', ['fairy', 'flying'], 'magic-bounce'));
    await mount([clefable]);

    const select = document.querySelector('select[aria-label="Item do slot 1"]') as HTMLSelectElement;
    await act(async () => { setSelectValue(select, 'clefablite'); });
    await act(async () => { await Promise.resolve(); });

    expect(mockFetchRaw).toHaveBeenCalledWith('clefable-mega');
    expect(document.body.textContent).toContain('MEGA DISPONÍVEL');
  });

  it('não libera Mega quando a pedra não é compatível com a espécie', async () => {
    await mount([floette]);

    const select = document.querySelector('select[aria-label="Item do slot 1"]') as HTMLSelectElement;
    await act(async () => { setSelectValue(select, 'floettite'); });
    await act(async () => { await Promise.resolve(); });

    expect(mockFetchRaw).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain('MEGA DISPONÍVEL');
  });
});