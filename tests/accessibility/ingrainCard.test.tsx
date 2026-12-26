/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PokemonCard } from '../../components/PokemonCard';
import { BattleHud } from '../../components/animations/BattleHud';
import { STATUS_TRANSLATIONS } from '../../data/translations';
import { createPokemon } from '../factories';
import type { Pokemon } from '../../types';

// O volátil `ingrain` aplicado pelo Enraizar (Ingrain) precisa aparecer no cartão
// com o nome traduzido (Enraizar) e o indicador agregado PRESO, nunca com o
// identificador cru em inglês.

const ingrainedPokemon: Pokemon = createPokemon({
  id: 407,
  name: 'Roserade',
  ability: 'natural-cure',
  types: ['grass', 'poison'],
  hp: 100,
  maxHP: 160,
  statusEffects: {
    ingrain: { turns: -1 },
  },
});

describe('PokemonCard com Enraizar', () => {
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

  const renderCard = (pokemon: Pokemon) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <PokemonCard
          pokemon={pokemon}
          isPlayer
          weather="none"
          team={[pokemon]}
        />,
      );
    });
  };

  it('mostra o nome traduzido do status e o indicador PRESO', () => {
    renderCard(ingrainedPokemon);

    const text = container.textContent ?? '';
    expect(text).toContain(STATUS_TRANSLATIONS['ingrain'].name);
    expect(text).not.toContain('ingrain');
    expect(text).toContain('PRESO');
  });

  it('não mostra PRESO quando o ingrain é removido', () => {
    const freePokemon = { ...ingrainedPokemon, statusEffects: {} };

    renderCard(freePokemon);

    expect(container.textContent ?? '').not.toContain('PRESO');
  });

  it('a HUD integrada expõe o ícone de status do Enraizar', () => {
    act(() => {
      root = createRoot(container);
      root.render(
        <BattleHud
          pokemon={ingrainedPokemon}
          team={[ingrainedPokemon]}
          isPlayer
          weather="none"
          terrain="none"
        />,
      );
    });

    const icon = container.querySelector('[data-status-icon="ingrain"]');
    expect(icon).not.toBeNull();
  });
});
