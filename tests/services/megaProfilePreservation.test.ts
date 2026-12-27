import { describe, expect, it } from 'vitest';
import { preserveMegaProfiles } from '../../services/megaProfile';
import type { BattleState, Pokemon } from '../../types';
import { createBattleState, createPokemon } from '../factories';

// O commit do motor (`updateStateWithLogs`) entrega um snapshot montado ANTES da
// hidratação em segundo plano concluir. Sem preservação, o perfil Mega hidratado
// é apagado nesse commit e a Mega seguinte cai no fallback JIT — que, para as
// espécies de Legends: Z-A/DLC, exibia o sprite da espécie base.

const profile = (name: string) => ({
  name,
  stats: { hp: 100, attack: 95, defense: 90, spAttack: 95, spDefense: 90, speed: 60 },
  ability: 'magic-bounce',
  types: ['fairy', 'flying'],
  spriteUrl: 'mega-front',
  backSpriteUrl: 'mega-back',
  pixelSpriteUrl: 'mega-pixel',
  weight: 400,
});

const clefable = (overrides: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 36,
  name: 'Clefable',
  speciesId: 'clefable',
  heldItem: 'clefablite',
  hadItem: true,
  ...overrides,
});

/** Snapshot do motor: clone do estado sem o perfil (a hidratação ainda não existia nele). */
const engineSnapshot = (state: BattleState, mutate?: (clone: BattleState) => void): BattleState => {
  const clone = structuredClone(state);
  clone.team1 = clone.team1.map(pokemon => {
    const { megaProfile: _megaProfile, ...rest } = pokemon;
    return rest as Pokemon;
  });
  clone.currentPokemon1 = clone.team1[0] ?? null;
  mutate?.(clone);
  return clone;
};

describe('preserveMegaProfiles', () => {
  it('restaura o perfil perdido pelo snapshot do motor e religa o ativo à equipe', () => {
    const hydrated = createBattleState([clefable({ megaProfile: profile('Mega Clefable') })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const snapshot = engineSnapshot(hydrated);

    expect(snapshot.team1[0].megaProfile).toBeUndefined();

    const restored = preserveMegaProfiles(hydrated, snapshot);

    expect(restored.team1[0].megaProfile?.name).toBe('Mega Clefable');
    expect(restored.team1[0].megaProfile?.spriteUrl).toBe('mega-front');
    // Identidade: o ativo consumido pela cena/card precisa ser o objeto canônico da equipe.
    expect(restored.currentPokemon1).toBe(restored.team1[0]);
    // A entrada não é mutada: o snapshot do motor segue sendo dele.
    expect(snapshot.team1[0].megaProfile).toBeUndefined();
  });

  it('devolve o mesmo estado quando não há perfil a restaurar', () => {
    const hydrated = createBattleState([clefable({ megaProfile: profile('Mega Clefable') })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const intact = structuredClone(hydrated);

    expect(preserveMegaProfiles(hydrated, intact)).toBe(intact);
  });

  it('não restaura quando a pedra foi removida (limpeza intencional preservada)', () => {
    const hydrated = createBattleState([clefable({ megaProfile: profile('Mega Clefable') })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const withoutStone = engineSnapshot(hydrated, clone => {
      clone.team1[0].heldItem = null;
      clone.team1[0].hadItem = false;
    });

    const result = preserveMegaProfiles(hydrated, withoutStone);

    expect(result.team1[0].megaProfile).toBeUndefined();
    expect(result).toBe(withoutStone);
  });

  it('não restaura quando a pedra trocou para outra compatível (perfil ficaria obsoleto)', () => {
    const hydrated = createBattleState([createPokemon({
      id: 6,
      name: 'Charizard',
      speciesId: 'charizard',
      heldItem: 'charizardite-x',
      hadItem: true,
      megaProfile: profile('Mega Charizard X'),
    })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const swapped = engineSnapshot(hydrated, clone => {
      clone.team1[0].heldItem = 'charizardite-y';
    });

    const result = preserveMegaProfiles(hydrated, swapped);

    expect(result.team1[0].megaProfile).toBeUndefined();
  });

  it('não restaura sob Ilusão/Transformação', () => {
    const hydrated = createBattleState([clefable({ megaProfile: profile('Mega Clefable') })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const transformed = engineSnapshot(hydrated, clone => {
      clone.team1[0].statusEffects = { transformed: { name: 'transformed' } as any };
    });

    const result = preserveMegaProfiles(hydrated, transformed);

    expect(result.team1[0].megaProfile).toBeUndefined();
  });

  it('recupera o perfil do ativo quando o estado anterior estava sem identidade aliased', () => {
    const base = createBattleState([clefable()], [createPokemon({ id: 19, name: 'Rattata' })]);
    // Estado legado: ativo e equipe separados; o perfil vive só no ativo.
    const prev: BattleState = {
      ...base,
      team1: base.team1.map(pokemon => {
        const { megaProfile: _megaProfile, ...rest } = pokemon;
        return rest as Pokemon;
      }),
      currentPokemon1: { ...base.currentPokemon1!, megaProfile: profile('Mega Clefable') },
    };
    const snapshot = engineSnapshot(base);

    const result = preserveMegaProfiles(prev, snapshot);

    expect(result.team1[0].megaProfile?.name).toBe('Mega Clefable');
    expect(result.currentPokemon1).toBe(result.team1[0]);
  });

  it('preserva perfis que o próprio snapshot já carrega', () => {
    const hydrated = createBattleState([clefable({ megaProfile: profile('Mega Clefable') })], [createPokemon({ id: 19, name: 'Rattata' })]);
    const withProfile = structuredClone(hydrated);

    const result = preserveMegaProfiles(hydrated, withProfile);

    expect(result).toBe(withProfile);
  });
});
