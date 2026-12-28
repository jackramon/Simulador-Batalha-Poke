import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, BattleState, Pokemon } from '../../types';

const { fetchRawMock, moveDetailsMock } = vi.hoisted(() => ({
  fetchRawMock: vi.fn(),
  moveDetailsMock: vi.fn(),
}));
vi.mock('../../services/api/client', () => ({
  fetchRawPokemonData: fetchRawMock,
  fetchMoveDetails: moveDetailsMock,
  POKEAPI_NAME_MAP: {},
}));

import { decideAIAction } from '../../services/aiLogic';
import { decideLLMAction } from '../../services/llmAiLogic';
import { fetchTeam } from '../../services/api/factory';
import { exportShowdownTeam, parseShowdownTeam } from '../../services/showdownParser';
import { REPLAY_FORMAT_VERSION } from '../../services/replayLogic';
import { computeBattleSummary } from '../../utils/battleSummary';
import { isFaintLog, readDamageLog } from '../../utils/battleLogEvents';
import { isSamePokemonInstance, restoreActivePokemonIdentity } from '../../utils/pokemonIdentity';
import { createBattlePRNGState } from '../../utils/prng';
import { createBagItem, createBattleState, createMove, createPlayerInventory, createPokemon, createSideHazards } from '../factories';
import { createBattleConfig } from './coordinator.helpers';
import { firstLivingReserve, matrixItemAction, matrixMoveAction, matrixSwitchAction, playMatrixTurn, runMatrixBattle } from './matrixHarness';

// ── Matriz final de integração (4.6.3.3) ────────────────────────────────────
// Todos os fluxos rodam sem internet: o cliente de API é mockado por
// identificador determinístico e o fetch global é proibido fora dos mocks.

const TYPES = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'];
const ABILITIES = ['blaze', 'torrent', 'overgrow', 'static', 'synchronize'];
const MOVES_API = ['tackle', 'ember', 'water-gun', 'vine-whip', 'thunder-shock', 'quick-attack'];

const hashString = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const createSpeciesPayload = (identifier: string | number) => {
  const slug = String(identifier).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const hash = hashString(slug);
  const primary = TYPES[hash % TYPES.length];
  const secondary = TYPES[(hash >> 5) % TYPES.length];
  const types = primary === secondary ? [{ type: { name: primary } }] : [{ type: { name: primary } }, { type: { name: secondary } }];
  return {
    id: typeof identifier === 'number' ? identifier : 1 + (hash % 1025),
    name: slug,
    species: { name: slug },
    weight: 50 + (hash % 400),
    types,
    stats: [
      { base_stat: 45 + (hash % 100), stat: { name: 'hp' } },
      { base_stat: 40 + ((hash >> 3) % 120), stat: { name: 'attack' } },
      { base_stat: 40 + ((hash >> 7) % 120), stat: { name: 'defense' } },
      { base_stat: 40 + ((hash >> 11) % 120), stat: { name: 'special-attack' } },
      { base_stat: 40 + ((hash >> 15) % 120), stat: { name: 'special-defense' } },
      { base_stat: 30 + ((hash >> 19) % 120), stat: { name: 'speed' } },
    ],
    abilities: ABILITIES.map(name => ({ ability: { name } })),
    held_items: [],
    cries: { latest: '', legacy: '' },
    sprites: {
      front_default: `front-${slug}.png`,
      back_default: `back-${slug}.png`,
      front_shiny: `front-shiny-${slug}.png`,
      back_shiny: `back-shiny-${slug}.png`,
      other: { 'official-artwork': { front_default: `art-${slug}.png`, front_shiny: `art-shiny-${slug}.png` } },
    },
    moves: MOVES_API.slice(0, 2).map((name, index) => ({
      move: { name, url: `https://pokeapi.co/api/v2/move/${name}/` },
      version_group_details: [{ move_learn_method: { name: index % 2 === 0 ? 'level-up' : 'machine' } }],
    })),
  };
};

const createMovePayload = (slug: string) => {
  const hash = hashString(slug);
  return {
    name: slug,
    displayName: slug,
    power: 30 + (hash % 90),
    type: TYPES[hash % TYPES.length],
    accuracy: 100,
    isStatus: false,
    damageClass: hash % 3 === 0 ? 'special' : 'physical',
    description: '',
    uses: 0,
    maxUses: 0,
    pp: 20,
    priority: 0,
  };
};

/** Sorteio determinístico da geração de equipe (pré-seed, fora do PRNG de batalha). */
const withDeterministicTeamRandom = async <T>(operation: () => Promise<T>): Promise<T> => {
  let state = 20261205;
  const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  });
  try {
    return await operation();
  } finally {
    spy.mockRestore();
  }
};

fetchRawMock.mockImplementation((identifier: string | number) => createSpeciesPayload(identifier));
moveDetailsMock.mockImplementation((url: string) => createMovePayload(String(url).split('/').filter(Boolean).pop() ?? 'tackle'));

let fetchMock: ReturnType<typeof vi.fn>;
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fetchMock = vi.fn(() => {
    throw new Error('Chamada externa proibida na matriz de integração.');
  });
  vi.stubGlobal('fetch', fetchMock);
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  // Matriz: zero erros de console em todos os fluxos (useTurnManager:205).
  expect(consoleError).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const battleConfig = (overrides = {}) => createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5, ...overrides });

interface TeamPair { team1: Pokemon[]; team2: Pokemon[]; }

const matrixState = (teams: TeamPair, seed: number, overrides: Partial<BattleState> = {}): BattleState =>
  createBattleState(structuredClone(teams.team1), structuredClone(teams.team2), {
    prngState: createBattlePRNGState(seed),
    ...overrides,
  });

const randomTeam = (count: number, playerNum: 1 | 2): Promise<Pokemon[]> =>
  withDeterministicTeamRandom(() => fetchTeam(count, 'random', '', true, false, false, true, playerNum));

const builderTeam = (input: string, playerNum: 1 | 2): Promise<Pokemon[]> =>
  withDeterministicTeamRandom(() => fetchTeam(3, 'builder', input, true, false, false, true, playerNum));

const firstDamagingMove = (pokemon: Pokemon) =>
  pokemon.moves.find(move => !move.isStatus && move.power > 0) ?? pokemon.moves[0];

/**
 * Decisão da IA local. O PRNG da simulação é ramificado a partir do estado real
 * (fonte controlada), sem criar um estado novo: `decideAIAction` só avança o
 * cursor da própria simulação, então o cursor da batalha não se move.
 */
const decideFor = (state: BattleState, playerNum: 1 | 2): Action => {
  const bot = playerNum === 1 ? state.currentPokemon1! : state.currentPokemon2!;
  const opponent = playerNum === 1 ? state.currentPokemon2! : state.currentPokemon1!;
  const botTeam = playerNum === 1 ? state.team1 : state.team2;
  const opponentTeam = playerNum === 1 ? state.team2 : state.team1;
  const action = decideAIAction(bot, opponent, botTeam, opponentTeam, state.weather, true, undefined, false, false, state, false, false, playerNum);
  // Sem tieBreaker: o coordenador sorteia (igual a handlePlayerAction no app).
  return action;
};

const aiMoveAction = (state: BattleState, playerNum: 1 | 2): Action => {
  const user = playerNum === 1 ? state.currentPokemon1! : state.currentPokemon2!;
  const chosen = decideFor(state, playerNum);
  const move = user.moves.find(candidate => candidate.name === (chosen.data as { name?: string }).name) ?? firstDamagingMove(user);
  return matrixMoveAction(user, move, playerNum);
};


/** Substituição determinística após desmaio, sem sorteio. */
const faintSubstitute = (current: BattleState, player: 1 | 2) => player === 2
  ? matrixSwitchAction(current.currentPokemon2!, firstLivingReserve(current, 2)!, 2)
  : undefined;

describe('matriz final de integração e cobertura', () => {
  describe('fluxo 1 — P1 manual × P2 IA local com equipe aleatória', () => {
    let base: TeamPair;

    beforeEach(async () => {
      base = { team1: await randomTeam(2, 1), team2: await randomTeam(2, 2) };
    });

    it('completa um turno manual × IA sem escrita cruzada entre os lados', () => {
      const state = matrixState(base, 4101);
      const p1Before = { hp: state.currentPokemon1!.hp, uses: firstDamagingMove(state.currentPokemon1!).uses };
      const p2Before = { hp: state.currentPokemon2!.hp, uses: firstDamagingMove(state.currentPokemon2!).uses };

      const result = playMatrixTurn(state, battleConfig(), {
        p1: () => matrixMoveAction(state.currentPokemon1!, firstDamagingMove(state.currentPokemon1!), 1),
        p2: () => decideFor(state, 2),
      });

      const p1Used = firstDamagingMove(result.state.team1[0]);
      const p2Move = firstDamagingMove(state.currentPokemon2!);
      const p2Used = result.state.team2[0].moves.find(move => move.name === p2Move.name)!;

      expect(result.state.turn).toBe(2);
      expect(p1Used.uses).toBe(p1Before.uses - 1);
      // A IA local decide o próprio golpe; o PP não pode aumentar e o lado dela só perde HP.
      expect(p2Used.uses).toBeLessThanOrEqual(p2Before.uses);
      expect(result.state.currentPokemon1!.hp).toBeLessThanOrEqual(p1Before.hp);
      expect(result.state.currentPokemon2!.hp).toBeLessThanOrEqual(p2Before.hp);
      expect(result.state.currentPokemon1).toBe(result.state.team1[0]);
      expect(result.state.currentPokemon2).toBe(result.state.team2[0]);
    });

    it('resolve troca voluntária e desmaio com substituição no mesmo fluxo', () => {
      const state = matrixState(base, 4103);
      state.team2[0].hp = 1;
      state.currentPokemon2!.moves = [createMove({ name: 'golpe-fraco', power: 10, uses: 10, maxUses: 10 })];
      const reserve1 = state.team1[1];
      // Golpe forte o bastante para derrubar o ativo de P2 com 1 PV no turno 2.
      reserve1.moves = [createMove({ name: 'golpe-forte', power: 200, uses: 10, maxUses: 10 })];

      const first = playMatrixTurn(state, battleConfig(), {
        p1: () => matrixSwitchAction(state.currentPokemon1!, reserve1, 1),
        p2: () => matrixMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[0], 2),
      });
      expect(first.state.currentPokemon1).toBe(first.state.team1[1]);
      expect(first.state.currentPokemon1!.statStages).toEqual(state.team1[1].statStages);

      const second = playMatrixTurn(first.state, battleConfig(), {
        p1: () => matrixMoveAction(first.state.currentPokemon1!, firstDamagingMove(first.state.currentPokemon1!), 1),
        p2: () => matrixMoveAction(first.state.currentPokemon2!, firstDamagingMove(first.state.currentPokemon2!), 2),
        chooseFaintSwitch: faintSubstitute,
      });

      expect(second.state.team2[0].isFainted).toBe(true);
      expect(second.state.currentPokemon2).toBe(second.state.team2[1]);
      expect(second.state.winner).toBeNull();
      expect(second.logs.some(entry => entry.message.includes('desmaiou'))).toBe(true);
      expect(second.events.filter(event => event.isForcedSwitch && event.actorId === 2)).toHaveLength(1);
    });

    it('consome item do inventário, aplica hazard de entrada e tica o clima uma única vez', () => {
      const state = matrixState(base, 4105, {
        weather: 'rain',
        weatherTurns: 3,
        p2Hazards: createSideHazards({ stealthRock: true }),
        p1Inventory: createPlayerInventory({ items: [createBagItem({ id: 'max-potion', quantity: 1 })] }),
      });
      // PV e stats altos: a cura da poção (+20) permanece visível mesmo depois do
      // golpe fraco do oponente e do tick residual do veneno (1/8 do PV máximo).
      const active1 = state.currentPokemon1!;
      active1.defenseStat = 400;
      active1.spDefenseStat = 400;
      active1.maxHP = 400;
      active1.hp = 200;
      active1.statusEffects = { poison: { turns: 3 } };
      const damaged = active1.hp;
      state.currentPokemon2!.moves = [createMove({ name: 'golpe-fraco', power: 10, uses: 10, maxUses: 10 })];

      const first = playMatrixTurn(state, battleConfig({ weatherEnabled: true }), {
        p1: () => matrixItemAction(active1, 'max-potion', active1.instanceId!, 1),
        p2: () => matrixMoveAction(state.currentPokemon2!, state.currentPokemon2!.moves[0], 2),
      });

      expect(first.state.p1Inventory.items).toEqual([]);
      // A poção cura o dano do próprio turno; veneno e golpe fraco não anulam a cura.
      expect(first.state.currentPokemon1!.hp).toBeGreaterThan(damaged);
      expect(first.state.weatherTurns).toBe(2);
      expect(first.state.p2Hazards.stealthRock).toBe(true);

      const second = playMatrixTurn(first.state, battleConfig({ weatherEnabled: true }), {
        p1: () => matrixMoveAction(first.state.currentPokemon1!, firstDamagingMove(first.state.currentPokemon1!), 1),
        p2: () => {
          const reserve = firstLivingReserve(first.state, 2)!;
          return matrixSwitchAction(first.state.currentPokemon2!, reserve, 2);
        },
      });

      expect(second.state.currentPokemon2).toBe(second.state.team2[1]);
      expect(second.state.currentPokemon2!.hp).toBeLessThan(second.state.currentPokemon2!.maxHP);
      expect(second.state.weatherTurns).toBe(1);
      // Mensagem canônica do Stealth Rock na entrada (hazards.ts:43).
      expect(second.logs.some(entry => entry.message.includes('Pontas de pedra'))).toBe(true);
    });

    it('exporta e reproduz o replay com mesmos checkpoints, hash e cursor', async () => {
      const seed = 4106;
      const build = () => { const state = matrixState(base, seed); state.team2[0].hp = 1; return state; };

      const result = runMatrixBattle({
        seed,
        buildState: build,
        config: battleConfig(),
        turns: [
          {
            p1: s => matrixMoveAction(s.currentPokemon1!, firstDamagingMove(s.currentPokemon1!), 1),
            p2: s => decideFor(s, 2),
            chooseFaintSwitch: (current, player) => player === 2
              ? matrixSwitchAction(current.currentPokemon2!, firstLivingReserve(current, 2)!, 2)
              : undefined,
          },
          {
            p1: s => matrixSwitchAction(s.currentPokemon1!, firstLivingReserve(s, 1)!, 1),
            p2: s => decideFor(s, 2),
          },
        ],
      });

      expect(result.replay.formatVersion).toBe(REPLAY_FORMAT_VERSION);
      expect(result.replay.checkpoints?.map(entry => entry.turn)).toEqual([0, 1, 2]);
      expect(result.live.map(entry => [entry.turn, entry.hash, entry.cursor]))
        .toEqual(result.replayed.map(entry => [entry.turn, entry.hash, entry.cursor]));
      expect(result.liveStates).toHaveLength(2);
    });

    it('mantém o resumo coerente com os logs do fluxo', () => {
      const state = matrixState(base, 4107);
      state.currentPokemon2!.moves = [createMove({ name: 'golpe-fraco', power: 10, uses: 10, maxUses: 10 })];
      let current = state;
      for (let turn = 0; turn < 3; turn += 1) {
        current = playMatrixTurn(current, battleConfig(), {
          p1: () => matrixMoveAction(current.currentPokemon1!, firstDamagingMove(current.currentPokemon1!), 1),
          p2: () => matrixMoveAction(current.currentPokemon2!, current.currentPokemon2!.moves[0], 2),
        }).state;
      }

      const summary = computeBattleSummary(current);
      const expectedDamage = current.logs.reduce((sum, entry) => {
        const damage = readDamageLog(entry);
        return damage?.countsAsDirectDamage ? sum + damage.amount : sum;
      }, 0);

      expect(summary.totalDamage).toBe(expectedDamage);
      expect(summary.totalTurns).toBe(current.turn - 1);
      expect(summary.team1Fainted).toBe(current.team1.filter(pokemon => pokemon.isFainted).length);
      expect(summary.faintCount).toBe(current.logs.filter(entry => isFaintLog(entry)).length);
    });

    it('inicia nova batalha limpa e persiste/retoma sem perder identidade', () => {
      const state = matrixState(base, 4108);
      const first = playMatrixTurn(state, battleConfig(), {
        p1: () => matrixMoveAction(state.currentPokemon1!, firstDamagingMove(state.currentPokemon1!), 1),
        p2: () => decideFor(state, 2),
      });
      const store = new Map<string, string>();
      store.set('poke_sim_battle_state', JSON.stringify(first.state));

      const parsed: BattleState = JSON.parse(store.get('poke_sim_battle_state')!);
      const restored = restoreActivePokemonIdentity(parsed);
      expect(isSamePokemonInstance(restored.currentPokemon1, restored.team1[0])).toBe(true);
      expect(isSamePokemonInstance(restored.currentPokemon2, restored.team2[0])).toBe(true);
      expect(restored.currentPokemon1!.hp).toBe(first.state.currentPokemon1!.hp);
      expect(restored.currentPokemon1!.instanceId).toBe(first.state.currentPokemon1!.instanceId);

      // A batalha anterior não escreve na nova: sprint 5 limpo, sem logs nem cursor herdados.
      const fresh = matrixState(base, 4110);
      expect(fresh.turn).toBe(1);
      expect(fresh.logs).toEqual([]);
      expect(fresh.prngState!.cursor).toBe(0);
      const second = playMatrixTurn(fresh, battleConfig(), {
        p1: () => matrixMoveAction(fresh.currentPokemon1!, firstDamagingMove(fresh.currentPokemon1!), 1),
        p2: () => decideFor(fresh, 2),
      });
      expect(second.state.turn).toBe(2);
      expect(second.state.logs.every(entry => entry.message !== first.state.logs[0]?.message)).toBe(true);
    });
  });

  describe('fluxo 2 — P1 IA × P2 IA com equipe aleatória', () => {
    let base: TeamPair;

    beforeEach(async () => {
      base = { team1: await randomTeam(2, 1), team2: await randomTeam(2, 2) };
    });

    it('decide pelos dois lados, preserva o lado controlado e é determinística', () => {
      const run = () => {
        let state = matrixState(base, 4201);
        const decisions: Array<{ player: 1 | 2; move: string }> = [];
        for (let turn = 0; turn < 2; turn += 1) {
          const p1 = aiMoveAction(state, 1);
          const p2 = aiMoveAction(state, 2);
          decisions.push({ player: 1, move: (p1.data as { name: string }).name });
          decisions.push({ player: 2, move: (p2.data as { name: string }).name });
          state = playMatrixTurn(state, battleConfig(), { p1: () => p1, p2: () => p2 }).state;
        }
        return { state, decisions };
      };

      const firstRun = run();
      const secondRun = run();
      expect(secondRun.decisions).toEqual(firstRun.decisions);
      expect(secondRun.state.turn).toBe(firstRun.state.turn);
      expect(firstRun.state.currentPokemon1).toBe(firstRun.state.team1.find(pokemon => isSamePokemonInstance(firstRun.state.currentPokemon1, pokemon)));
    });

    it('cobre troca e desmaio com substituição e reproduz o replay com hash/cursor iguais', async () => {
      const seed = 4204;
      const build = () => { const state = matrixState(base, seed); state.team2[0].hp = 1; return state; };
      const config = battleConfig();
      const substitute = (current: BattleState, player: 1 | 2) => player === 2
        ? matrixSwitchAction(current.currentPokemon2!, firstLivingReserve(current, 2)!, 2)
        : undefined;

      const result = runMatrixBattle({
        seed,
        buildState: build,
        config,
        turns: [
          {
            p1: s => aiMoveAction(s, 1),
            p2: s => aiMoveAction(s, 2),
            chooseFaintSwitch: substitute,
          },
          {
            p1: s => aiMoveAction(s, 1),
            p2: s => aiMoveAction(s, 2),
          },
        ],
      });

      expect(result.liveStates[0].team2[0].isFainted).toBe(true);
      expect(result.liveStates[0].currentPokemon2).toBe(result.liveStates[0].team2[1]);
      expect(result.live.map(entry => [entry.turn, entry.hash, entry.cursor]))
        .toEqual(result.replayed.map(entry => [entry.turn, entry.hash, entry.cursor]));
    });
  });

  describe('fluxo 3 — P1 manual × P2 IA com importação Showdown', () => {
    const SET_P1 = `Charizard @ Leftovers
Ability: Blaze
Level: 50
Tera Type: Fire
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
- Flamethrower
- Air Slash
- Roost
- Dragon Claw`;
    const SET_P2 = `Blastoise @ Leftovers
Ability: Torrent
Level: 50
EVs: 252 HP / 252 SpD / 4 SpA
Bold Nature
- Water Gun
- Ice Beam
- Roost
- Rapid Spin`;

    it('importa o set Showdown, preserva os dados declarados e batalha contra a IA', async () => {
      const [p1] = await parseShowdownTeam(SET_P1);
      const [p2] = await parseShowdownTeam(SET_P2);

      expect(p1.level).toBe(50);
      expect(p1.teraType).toBe('fire');
      expect(p1.heldItem).toBe('leftovers');
      expect(p1.moves.every(move => move.uses > 0 && move.maxUses > 0)).toBe(true);
      expect(p1.instanceId).toBe('p1-slot-0');

      const state = matrixState({ team1: [p1], team2: [p2] }, 4301);
      // Um único golpe no set importado: o PP gasto fica determinístico.
      state.currentPokemon2!.moves = [state.currentPokemon2!.moves[0]];
      const p2Move = state.currentPokemon2!.moves[0];
      const p2Before = p2Move.uses;

      const result = playMatrixTurn(state, battleConfig(), {
        p1: () => matrixMoveAction(state.currentPokemon1!, firstDamagingMove(state.currentPokemon1!), 1),
        p2: () => decideFor(state, 2),
      });

      const used = result.state.currentPokemon2!.moves.find(move => move.name === p2Move.name)!;
      expect(used.uses).toBe(p2Before - 1);
      expect(result.state.turn).toBe(2);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(moveDetailsMock).toHaveBeenCalled();
    });

    it('exporta o time importado e reimporta sem perda semântica', async () => {
      const [imported] = await parseShowdownTeam(SET_P1);
      const text = exportShowdownTeam([imported]);
      expect(text).toContain('Level: 50');
      expect(text).toContain('Tera Type: Fire');

      const [reimported] = await parseShowdownTeam(text);
      expect(reimported.speciesId).toBe(imported.speciesId);
      expect(reimported.level).toBe(imported.level);
      expect(reimported.teraType).toBe(imported.teraType);
      expect(reimported.maxHP).toBe(imported.maxHP);
      expect(reimported.moves.map(move => move.name)).toEqual(imported.moves.map(move => move.name));
    });
  });

  describe('fluxo 4 — importação/exportação JSON e Team Builder preservados', () => {
    it('preserva a equipe do Construtor na ida e volta por JSON e na batalha', async () => {
      const team1 = await builderTeam('charizard,blastoise', 1);
      const team2 = await builderTeam('pikachu,raichu', 2);
      expect(team1).toHaveLength(2);

      const serialized: Pokemon[] = JSON.parse(JSON.stringify(team1));
      const state = matrixState({ team1: serialized, team2 }, 4401);

      expect(state.team1.map(pokemon => pokemon.instanceId)).toEqual(['p1-slot-0', 'p1-slot-1']);
      expect(state.team1[0].maxHP).toBe(team1[0].maxHP);
      expect(state.team1[0].moves.map(move => [move.name, move.uses, move.maxUses]))
        .toEqual(team1[0].moves.map(move => [move.name, move.uses, move.maxUses]));

      const restored = restoreActivePokemonIdentity(JSON.parse(JSON.stringify(state)));
      expect(isSamePokemonInstance(restored.currentPokemon1, restored.team1[0])).toBe(true);

      const result = playMatrixTurn(state, battleConfig(), {
        p1: () => matrixMoveAction(state.currentPokemon1!, firstDamagingMove(state.currentPokemon1!), 1),
        p2: () => decideFor(state, 2),
      });
      expect(result.state.turn).toBe(2);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('fluxo 5 — IA via LLM mockado, sem provedor externo real', () => {
    it('usa a decisão do LLM mockado dentro do turno e reproduz o mesmo evento no replay', async () => {
      const team1 = await randomTeam(2, 1);
      const team2 = await randomTeam(2, 2);
      const base: TeamPair = { team1, team2 };
      const seed = 4501;
      const state = matrixState(base, seed);
      const chosen = firstDamagingMove(state.currentPokemon2!);

      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
        result: JSON.stringify({
          type: 'move',
          data: { name: chosen.name },
          shouldTerastallize: false,
          shouldMegaEvolve: false,
        }),
      }), { status: 200 }));

      const llmAction = await decideLLMAction(
        state.currentPokemon2!, state.currentPokemon1!, state.team2, state.team1,
        state.weather, true, undefined, false, false, state, false, false,
        'openrouter', 'modelo-local',
      );
      expect(llmAction.type).toBe('move');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe('/api/llm-action');

      const live = playMatrixTurn(state, battleConfig(), {
        p1: s => matrixMoveAction(s.currentPokemon1!, firstDamagingMove(s.currentPokemon1!), 1),
        p2: s => matrixMoveAction(s.currentPokemon2!, s.currentPokemon2!.moves.find(move => move.name === chosen.name)!, 2),
      });
      const liveHp = live.state.currentPokemon1!.hp;

      const result = runMatrixBattle({
        seed,
        buildState: () => matrixState(base, seed),
        config: battleConfig(),
        turns: [{
          p1: s => matrixMoveAction(s.currentPokemon1!, firstDamagingMove(s.currentPokemon1!), 1),
          p2: s => matrixMoveAction(s.currentPokemon2!, s.currentPokemon2!.moves.find(move => move.name === chosen.name)!, 2),
        }],
      });

      expect(result.live).toEqual(result.replayed);
      expect(result.liveStates[0].currentPokemon1!.hp).toBe(liveHp);
      // A reprodução do replay não volta ao provedor: a decisão gravada basta.
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls.map(call => call[0])).toEqual(['/api/llm-action']);
    });
  });

  describe('verificações transversais da matriz', () => {
    it('mantém Tera e Mega exclusivos na mesma ação', () => {
      const base: TeamPair = {
        team1: [createPokemon({
          id: 9, name: 'Testador', types: ['fire'],
          megaProfile: {
            name: 'Mega Testador',
            stats: { hp: 100, attack: 150, defense: 120, spAttack: 120, spDefense: 100, speed: 110 },
            ability: 'speed-boost',
            types: ['fire'],
            spriteUrl: '', backSpriteUrl: '', pixelSpriteUrl: '', weight: 100,
          },
        })],
        team2: [createPokemon({
          id: 10, name: 'Alvo',
          moves: [createMove({ name: 'golpe-alvo', power: 10, uses: 10, maxUses: 10 })],
        })],
      };
      // Moveset explícito: sem golpe o coordenador não monta a ação.
      base.team1[0].moves = [createMove({ name: 'golpe-tester', power: 10, uses: 10, maxUses: 10 })];

      const both = matrixState(base, 5101, { p1MegaUsed: false, p1TeraUsed: false });
      const action = matrixMoveAction(both.currentPokemon1!, both.currentPokemon1!.moves[0], 1);
      action.shouldTerastallize = true;
      action.shouldMegaEvolve = true;

      const bothResult = playMatrixTurn(both, battleConfig({ terastallizationEnabled: true, megaEvolutionEnabled: true }), { p1: () => action });
      expect(bothResult.state.currentPokemon1!.isMega).toBe(true);
      expect(bothResult.state.currentPokemon1!.isTerastallized).toBeFalsy();
      expect(bothResult.state.p1TeraUsed).toBe(false);

      const teraOnly = matrixState(base, 5102, { p1MegaUsed: false, p1TeraUsed: false });
      const teraAction = matrixMoveAction(teraOnly.currentPokemon1!, teraOnly.currentPokemon1!.moves[0], 1);
      teraAction.shouldTerastallize = true;
      teraAction.shouldMegaEvolve = false;

      const teraResult = playMatrixTurn(teraOnly, battleConfig({ terastallizationEnabled: true, megaEvolutionEnabled: true }), { p1: () => teraAction });
      expect(teraResult.state.currentPokemon1!.isTerastallized).toBe(true);
      // Sem pedra/Mega solicitado, o campo permanece indefinido, nunca verdadeiro.
      expect(teraResult.state.currentPokemon1!.isMega).toBeFalsy();
    });
  });
});