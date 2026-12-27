import { describe, expect, it } from 'vitest';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';
import { createBattleState, createMove, createPokemon } from '../factories';
import type { Pokemon } from '../../types';

// Fallback JIT do motor (`services/engine/moves.ts`): quando o perfil Mega não
// está no estado no momento da evolução, o motor monta um perfil local com os
// sprites da forma. O mapa antigo era por nome exibido e só continha as Megas
// clássicas (XY/ORAS) — as espécies de Legends: Z-A/DLC evoluíam exibindo o
// sprite da ESPÉCIE BASE, exatamente o defeito relatado.

const ART = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork';
const PIXEL = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

interface RunMegaOptions {
  speciesId: string;
  name: string;
  heldItem: string;
  isShiny?: boolean;
}

const runMegaWithoutProfile = ({ speciesId, name, heldItem, isShiny }: RunMegaOptions) => {
  const attacker: Pokemon = createPokemon({
    id: 1000,
    name,
    speciesId,
    heldItem,
    hadItem: true,
    isShiny: !!isShiny,
    spriteUrl: `${PIXEL}/base-front`,
    backSpriteUrl: `${PIXEL}/base-back`,
    pixelSpriteUrl: `${PIXEL}/base-pixel`,
    moves: [createMove({ name: 'tackle', displayName: 'Tackle', power: 40, type: 'normal' })],
  });
  const defender = createPokemon({
    id: 19,
    name: 'Rattata',
    hp: 500,
    maxHP: 500,
    moves: [createMove({ name: 'tackle', displayName: 'Tackle', power: 40, type: 'normal' })],
  });
  const initialState = createBattleState([attacker], [defender]);

  const result = runCoordinatorTurn({
    seed: 4242,
    initialState,
    config: createBattleConfig({ megaEvolutionEnabled: true }),
    p1Action: {
      ...createMoveAction(initialState.currentPokemon1!, initialState.currentPokemon1!.moves[0], 1),
      shouldMegaEvolve: true,
    },
    p2Action: createMoveAction(initialState.currentPokemon2!, initialState.currentPokemon2!.moves[0], 2),
  });

  return result.finalState.team1[0];
};

describe('JIT de sprite Mega sem perfil hidratado', () => {
  it('Mega Z-A (Clefable) usa o sprite oficial da forma, não o da espécie base', () => {
    const mega = runMegaWithoutProfile({ speciesId: 'clefable', name: 'Clefable', heldItem: 'clefablite' });

    expect(mega.isMega).toBe(true);
    expect(mega.name).toBe('Mega Clefable');
    expect(mega.spriteUrl).toBe(`${ART}/10278.png`);
    expect(mega.backSpriteUrl).toBe(`${PIXEL}/back/10278.png`);
    expect(mega.pixelSpriteUrl).toBe(`${PIXEL}/10278.png`);
  });

  it('apelido não quebra a resolução da forma (a chave é a espécie, não o nome)', () => {
    const mega = runMegaWithoutProfile({ speciesId: 'clefable', name: 'Aurora', heldItem: 'clefablite' });

    expect(mega.spriteUrl).toBe(`${ART}/10278.png`);
    expect(mega.name).toBe('Mega Aurora');
  });

  it('forma Y resolve pelo item, sem depender do nome exibido', () => {
    const mega = runMegaWithoutProfile({ speciesId: 'charizard', name: 'Charizard', heldItem: 'charizardite-y' });

    expect(mega.spriteUrl).toBe(`${ART}/10035.png`);
    expect(mega.name).toBe('Mega Charizard Y');
  });

  it('shiny usa as variantes brilhantes da forma', () => {
    const mega = runMegaWithoutProfile({ speciesId: 'dragonite', name: 'Dragonite', heldItem: 'dragoninite', isShiny: true });

    expect(mega.spriteUrl).toBe(`${ART}/shiny/10281.png`);
    expect(mega.backSpriteUrl).toBe(`${PIXEL}/back/shiny/10281.png`);
    expect(mega.pixelSpriteUrl).toBe(`${PIXEL}/shiny/10281.png`);
  });

  it('forma sem arte shiny na PokeAPI cai para o sprite pixel shiny (igual a buildMegaProfile)', () => {
    const mega = runMegaWithoutProfile({ speciesId: 'tatsugiri-curly', name: 'Tatsugiri', heldItem: 'tatsugirinite', isShiny: true });

    expect(mega.spriteUrl).toBe(`${PIXEL}/shiny/10322.png`);
    expect(mega.pixelSpriteUrl).toBe(`${PIXEL}/shiny/10322.png`);
  });
});
