/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PokemonCard } from '../../components/PokemonCard';
import { STATUS_TRANSLATIONS } from '../../data/translations';
import { createPokemon } from '../factories';
import type { Pokemon } from '../../types';

// O `cant-escape` aplicado pela Trava de Mandíbula precisa alimentar o indicador agregado
// "PRESO"; a tradução de status evita que o cartão mostre o identificador cru.

const trappedPokemon: Pokemon = createPokemon({
  id: 635,
  name: 'Hydreigon',
  ability: 'levitate',
  types: ['dark', 'dragon'],
  hp: 250,
  maxHP: 300,
  statusEffects: {
    'cant-escape': { turns: -1, sourceMoveName: 'jaw-lock', isVolatile: true },
  },
});

describe('PokemonCard com Trava de Mandíbula', () => {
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

  it('mostra o indicador PRESO e o nome traduzido do status', () => {
    act(() => {
      root = createRoot(container);
      root.render(
        <PokemonCard
          pokemon={trappedPokemon}
          isPlayer
          weather="none"
          team={[trappedPokemon]}
        />,
      );
    });

    const text = container.textContent ?? '';
    expect(text).toContain('⚓ PRESO');
    expect(text).toContain(STATUS_TRANSLATIONS['cant-escape'].name);
    expect(text).not.toContain('cant-escape');
  });

  it('não mostra PRESO quando o cant-escape foi removido', () => {
    const freePokemon = { ...trappedPokemon, statusEffects: {} };

    act(() => {
      root = createRoot(container);
      root.render(
        <PokemonCard
          pokemon={freePokemon}
          isPlayer
          weather="none"
          team={[freePokemon]}
        />,
      );
    });

    expect(container.textContent ?? '').not.toContain('PRESO');
  });
});