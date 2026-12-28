import { describe, expect, it } from 'vitest';
import * as Effects from '../../services/effectHandlers';
import { hashBattleReplayState } from '../../services/replayLogic';
import type { Action, BattleConfig, BattleState, LogEntry, Move, Pokemon } from '../../types';
import { createBattlePRNGState } from '../../utils/prng';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from '../integration/coordinator.helpers';

const SEED = 571001;

const CONFIG: BattleConfig = createBattleConfig({
  forceAccuracyOutcome: 'hit',
  fixedRoll: 92.5,
  itemsEnabled: false,
});

const attackMove = (): Move => createMove({
  name: 'investida-ilusao',
  displayName: 'Investida da Ilusão',
  type: 'water',
  power: 60,
  accuracy: 100,
  isStatus: false,
  damageClass: 'physical',
  uses: 20,
  maxUses: 20,
});

const statusMove = (): Move => createMove({
  name: 'encarar-ilusao',
  displayName: 'Encarar',
  type: 'normal',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  uses: 20,
  maxUses: 20,
  effect: { status: 'attack-down', chance: 100 },
});

const gastroAcidMove = (): Move => createMove({
  name: 'gastro-acid',
  displayName: 'Ácido Gástrico',
  type: 'poison',
  power: 0,
  accuracy: 100,
  isStatus: true,
  damageClass: 'status',
  uses: 10,
  maxUses: 10,
  effect: { status: 'gastro-acid', chance: 100 },
});

interface IllusionTeams {
  attack: Move;
  status: Move;
  gastroAcid: Move;
  zoroark: Pokemon;
  panpour: Pokemon;
  zacian: Pokemon;
  opponent: Pokemon;
}

const buildTeams = (opponentOverrides: Partial<Pokemon> = {}): IllusionTeams => {
  const attack = attackMove();
  const status = statusMove();
  const gastroAcid = gastroAcidMove();

  const zoroark = createPokemon({
    id: 571,
    name: 'Zoroark de Hisui',
    ability: 'illusion',
    types: ['normal', 'ghost'],
    gender: 'male',
    hp: 300,
    maxHP: 300,
    attackStat: 120,
    defenseStat: 90,
    spAttackStat: 120,
    spDefenseStat: 90,
    speedStat: 120,
    spriteUrl: 'zoro-art',
    backSpriteUrl: 'zoro-back',
    pixelSpriteUrl: 'zoro-pixel',
    fallbackUrls: ['zoro-fallback'],
    moves: [attack, status],
  });

  const panpour = createPokemon({
    id: 501,
    name: 'Panpour',
    ability: 'torrent',
    types: ['water'],
    gender: 'male',
    hp: 300,
    maxHP: 300,
    attackStat: 90,
    defenseStat: 90,
    spAttackStat: 90,
    spDefenseStat: 90,
    speedStat: 90,
    spriteUrl: 'panpour-art',
    backSpriteUrl: 'panpour-back',
    pixelSpriteUrl: 'panpour-pixel',
    fallbackUrls: ['panpour-fallback'],
    moves: [status],
  });

  const zacian = createPokemon({
    id: 888,
    name: 'Zacian Coroado',
    ability: 'intrepid-sword',
    types: ['fairy', 'steel'],
    gender: 'genderless',
    hp: 300,
    maxHP: 300,
    attackStat: 140,
    defenseStat: 110,
    spAttackStat: 80,
    spDefenseStat: 110,
    speedStat: 140,
    spriteUrl: 'zacian-art',
    backSpriteUrl: 'zacian-back',
    pixelSpriteUrl: 'zacian-pixel',
    fallbackUrls: ['zacian-fallback'],
    moves: [attack],
  });

  const opponent = createPokemon({
    id: 416,
    name: 'Vespiquen',
    ability: 'pressure',
    types: ['bug', 'flying'],
    gender: 'female',
    hp: 800,
    maxHP: 800,
    attackStat: 90,
    defenseStat: 130,
    spAttackStat: 80,
    spDefenseStat: 130,
    speedStat: 40,
    spriteUrl: 'vesp-art',
    backSpriteUrl: 'vesp-back',
    pixelSpriteUrl: 'vesp-pixel',
    fallbackUrls: ['vesp-fallback'],
    moves: [attack, status, gastroAcid],
    ...opponentOverrides,
  });

  return { attack, status, gastroAcid, zoroark, panpour, zacian, opponent };
};

const applyEntry = (state: BattleState): LogEntry[] => {
  const logs: LogEntry[] = [];
  Effects.handleEntryAbilities(state.currentPokemon1!, state.currentPokemon2, false, logs, state);
  Effects.handleEntryAbilities(state.currentPokemon2!, state.currentPokemon1, false, logs, state);
  return logs;
};

const buildInitialState = (teams: IllusionTeams, options: { entry?: boolean } = {}): BattleState => {
  const state = createBattleState([teams.zoroark, teams.panpour, teams.zacian], [teams.opponent], {
    prngState: createBattlePRNGState(SEED),
  });
  if (options.entry !== false) applyEntry(state);
  return state;
};

const runTurn = (
  state: BattleState,
  p1Action: Action | undefined,
  p2Action: Action | undefined,
  seed = SEED,
) => runCoordinatorTurn({
  seed,
  initialState: state,
  p1Action,
  p2Action,
  config: CONFIG,
  preservePrngState: true,
});

const expectOriginalZoroark = (pokemon: Pokemon): void => {
  expect(pokemon.name).toBe('Zoroark de Hisui');
  expect(pokemon.spriteUrl).toBe('zoro-art');
  expect(pokemon.backSpriteUrl).toBe('zoro-back');
  expect(pokemon.pixelSpriteUrl).toBe('zoro-pixel');
  expect(pokemon.fallbackUrls).toEqual(['zoro-fallback']);
  expect(pokemon.gender).toBe('male');
  expect(pokemon.illusionData).toBeUndefined();
};

const expectDisguisedAsZacian = (pokemon: Pokemon): void => {
  expect(pokemon.name).toBe('Zacian Coroado');
  expect(pokemon.spriteUrl).toBe('zacian-art');
  expect(pokemon.backSpriteUrl).toBe('zacian-back');
  expect(pokemon.pixelSpriteUrl).toBe('zacian-pixel');
  expect(pokemon.fallbackUrls).toEqual(['zacian-fallback']);
  expect(pokemon.gender).toBe('genderless');
  expect(pokemon.illusionData).toMatchObject({
    originalName: 'Zoroark de Hisui',
    originalSprite: 'zoro-art',
    originalBackSprite: 'zoro-back',
    originalPixelSprite: 'zoro-pixel',
    originalFallbackUrls: ['zoro-fallback'],
    originalGender: 'male',
  });
};

describe('Ilusão (Illusion)', () => {
  it('ao entrar, copia nome, gênero e os três sprites do último aliado saudável', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);

    expectDisguisedAsZacian(state.currentPokemon1!);
    expectDisguisedAsZacian(state.team1[0]);
  });

  it('escolhe o último aliado saudável (ignora desmaiados) e não ativa sem aliado saudável', () => {
    const teams = buildTeams();
    teams.panpour.isFainted = true;
    const state = createBattleState([teams.zoroark, teams.panpour, teams.zacian], [teams.opponent], {
      prngState: createBattlePRNGState(SEED),
    });
    applyEntry(state);
    expectDisguisedAsZacian(state.currentPokemon1!);

    const aloneTeams = buildTeams();
    aloneTeams.panpour.isFainted = true;
    aloneTeams.zacian.isFainted = true;
    const aloneState = createBattleState([aloneTeams.zoroark, aloneTeams.panpour, aloneTeams.zacian], [aloneTeams.opponent], {
      prngState: createBattlePRNGState(SEED),
    });
    applyEntry(aloneState);
    expectOriginalZoroark(aloneState.currentPokemon1!);
  });

  it('dano direto de um golpe quebra a Ilusão e restaura nome, gênero e sprites', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);
    expectDisguisedAsZacian(state.currentPokemon1!);

    const turn = runTurn(
      state,
      createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[0], 2),
    );

    expect(turn.finalState.currentPokemon1!.hp).toBeLessThan(300);
    expectOriginalZoroark(turn.finalState.currentPokemon1!);
    expectOriginalZoroark(turn.finalState.team1[0]);
    expect(turn.steps.flatMap(step => step.logs).map(entry => entry.message))
      .toContain('A ilusão de Zoroark de Hisui desapareceu!');
  });

  it('golpe de status não quebra a Ilusão', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);

    const turn = runTurn(
      state,
      createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );

    expect(turn.finalState.currentPokemon1!.hp).toBe(300);
    expectDisguisedAsZacian(turn.finalState.currentPokemon1!);
  });

  it('Substituto absorvendo o golpe não quebra a Ilusão', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);
    state.currentPokemon1!.statusEffects['substitute'] = { turns: -1, hp: 200 };

    const turn = runTurn(
      state,
      createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[0], 2),
    );

    expect(turn.finalState.currentPokemon1!.hp).toBe(300);
    expect(turn.finalState.currentPokemon1!.statusEffects['substitute'].hp).toBeLessThan(200);
    expectDisguisedAsZacian(turn.finalState.currentPokemon1!);
  });

  it('trocar de lugar desfaz a Ilusão e restaura a identidade real na reserva', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);
    expectDisguisedAsZacian(state.currentPokemon1!);

    const turn = runTurn(
      state,
      createSwitchAction(state.currentPokemon1!, state.team1[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );

    expect(turn.finalState.currentPokemon1!.name).toBe('Panpour');
    expectOriginalZoroark(turn.finalState.team1[0]);
  });

  it('ao voltar para o campo, reaplica a Ilusão com os dados originais e quebra para Zoroark, não para o disfarce', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);

    const switchOut = runTurn(
      state,
      createSwitchAction(state.currentPokemon1!, state.team1[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );
    expectOriginalZoroark(switchOut.finalState.team1[0]);

    const switchIn = runTurn(
      switchOut.finalState,
      createSwitchAction(switchOut.finalState.currentPokemon1!, switchOut.finalState.team1[0], 1),
      createMoveAction(switchOut.finalState.currentPokemon2!, switchOut.finalState.currentPokemon2!.moves[1], 2),
    );
    expectDisguisedAsZacian(switchIn.finalState.currentPokemon1!);

    const damaged = runTurn(
      switchIn.finalState,
      createMoveAction(switchIn.finalState.currentPokemon1!, switchIn.finalState.currentPokemon1!.moves[1], 1),
      createMoveAction(switchIn.finalState.currentPokemon2!, switchIn.finalState.currentPokemon2!.moves[0], 2),
    );
    expectOriginalZoroark(damaged.finalState.currentPokemon1!);
    expectOriginalZoroark(damaged.finalState.team1[0]);
  });

  it('desmaiar por dano residual revela o Zoroark antes da mensagem de desmaio', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);
    state.currentPokemon1!.hp = 1;
    state.currentPokemon1!.statusEffects['burn'] = { turns: -1 };

    const turn = runTurn(
      state,
      createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );

    expect(turn.finalState.currentPokemon1!.isFainted).toBe(true);
    expectOriginalZoroark(turn.finalState.currentPokemon1!);
    const messages = turn.steps.flatMap(step => step.logs).map(entry => entry.message);
    expect(messages).toContain('Zoroark de Hisui desmaiou!');
    expect(messages).not.toContain('Zacian Coroado desmaiou!');
  });

  it('Ácido Gástrico suprime a habilidade e desfaz a Ilusão', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);

    const turn = runTurn(
      state,
      createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[2], 2),
    );

    expect(turn.finalState.currentPokemon1!.statusEffects['gastro-acid']).toBeDefined();
    expectOriginalZoroark(turn.finalState.currentPokemon1!);
  });

  it('não ativa ao entrar com Gás Neutralizante já em campo', () => {
    const teams = buildTeams({ ability: 'neutralizing-gas' });
    const state = createBattleState([teams.zoroark, teams.panpour, teams.zacian], [teams.opponent], {
      currentPokemon1: teams.panpour,
      prngState: createBattlePRNGState(SEED),
    });
    // O Panpour começa em campo; o Zoroark entra por troca com o gás já ativo.
    const turn = runTurn(
      state,
      createSwitchAction(state.currentPokemon1!, state.team1[0], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );

    expect(turn.finalState.currentPokemon1!.ability).toBe('illusion');
    expectOriginalZoroark(turn.finalState.currentPokemon1!);
  });

  it('reproduz o mesmo estado, hash e PRNG no replay com Ilusão', () => {
    const teams = buildTeams();
    const state = buildInitialState(teams);
    const switchOut = runTurn(
      state,
      createSwitchAction(state.currentPokemon1!, state.team1[1], 1),
      createMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[1], 2),
    );
    const switchIn = runTurn(
      switchOut.finalState,
      createSwitchAction(switchOut.finalState.currentPokemon1!, switchOut.finalState.team1[0], 1),
      createMoveAction(switchOut.finalState.currentPokemon2!, switchOut.finalState.currentPokemon2!.moves[1], 2),
    );

    const replayState = buildInitialState(teams);
    const replayedSwitchOut = runTurn(
      replayState,
      createSwitchAction(replayState.currentPokemon1!, replayState.team1[1], 1),
      createMoveAction(replayState.currentPokemon2!, replayState.currentPokemon2!.moves[1], 2),
    );
    const replayedSwitchIn = runTurn(
      replayedSwitchOut.finalState,
      createSwitchAction(replayedSwitchOut.finalState.currentPokemon1!, replayedSwitchOut.finalState.team1[0], 1),
      createMoveAction(replayedSwitchOut.finalState.currentPokemon2!, replayedSwitchOut.finalState.currentPokemon2!.moves[1], 2),
    );

    expect(replayedSwitchIn.finalState.currentPokemon1!.name).toBe('Zacian Coroado');
    expect(replayedSwitchIn.finalState.currentPokemon1!.illusionData?.originalName).toBe('Zoroark de Hisui');
    expect(replayedSwitchIn.randomDraws).toBe(switchIn.randomDraws);
    expect(hashBattleReplayState(replayedSwitchIn.finalState)).toBe(hashBattleReplayState(switchIn.finalState));
  });
});
