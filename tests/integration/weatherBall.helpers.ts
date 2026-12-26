import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, runCoordinatorTurn } from './coordinator.helpers';
import { createBattlePRNGState } from '../../utils/prng';
import type { Pokemon } from '../../types';

// Bola Climática (Weather Ball) pelo caminho público do coordenador.
// Oficial: sem clima = Normal/50; sol=Fogo, chuva=Água, areia=Pedra,
// neve/granizo=Gelo, sempre com poder 100 sob clima. Air Lock/Cloud Nine
// suspendem os efeitos do clima (Normal/50) mesmo com weather no estado.
// O boost de clima por tipo (×1,5/×0,5) e o STAB continuam valendo por cima.

export const WEATHER_BALL_SEED = 4697701;

export const weatherBallMove = () =>
  createMove({
    name: 'weather-ball',
    displayName: 'Bola Climática',
    type: 'normal',
    power: 50,
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    uses: 10,
    maxUses: 10,
    priority: 0,
  });

/** Golpe de controle Normal 50 especial (mesmo perfil sem o efeito de clima). */
export const controlMove = () =>
  createMove({
    name: 'swift',
    displayName: 'Golpe Veloz',
    type: 'normal',
    power: 50,
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    uses: 35,
    maxUses: 35,
    priority: 0,
  });

const fixedTypeMove = (name: string, displayName: string, type: string) =>
  createMove({
    name,
    displayName,
    type,
    power: 100,
    accuracy: 100,
    isStatus: false,
    damageClass: 'special',
    uses: 15,
    maxUses: 15,
    priority: 0,
  });

export const fire100Move = () => fixedTypeMove('flamethrower', 'Lança-Chamas', 'fire');
export const water100Move = () => fixedTypeMove('hydro-pump', 'Jato', 'water');

export const makeWeatherBallUser = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 351,
    name: 'Castform Forma Ensolarada',
    speciesId: 'castform',
    ability: 'forecast',
    types: ['fire'],
    hp: 300,
    maxHP: 300,
    attackStat: 100,
    defenseStat: 100,
    spAttackStat: 160,
    spDefenseStat: 100,
    speedStat: 140,
    level: 50,
    moves: [weatherBallMove()],
    ...overrides,
  });

export const makeWeatherBallTarget = (overrides: Partial<Pokemon> = {}): Pokemon =>
  createPokemon({
    id: 260,
    name: 'Blaziken',
    ability: 'blaze',
    types: ['fire', 'fighting'],
    hp: 500,
    maxHP: 500,
    attackStat: 100,
    defenseStat: 100,
    spAttackStat: 100,
    spDefenseStat: 100,
    speedStat: 60,
    level: 50,
    moves: [createMove({ name: 'tackle', displayName: 'Investida', power: 40, type: 'normal', accuracy: 100, uses: 35, maxUses: 35 })],
    ...overrides,
  });

export type WeatherKind = 'none' | 'sun' | 'rain' | 'sand' | 'snow' | 'hail';

export function runWeatherBallTurn(
  weather: WeatherKind,
  {
    userOverrides = {},
    targetOverrides = {},
    move = weatherBallMove(),
    seed = WEATHER_BALL_SEED,
    weatherTurns = 5,
  }: {
    userOverrides?: Partial<Pokemon>;
    targetOverrides?: Partial<Pokemon>;
    move?: ReturnType<typeof weatherBallMove>;
    seed?: number;
    weatherTurns?: number;
  } = {},
) {
  const user = makeWeatherBallUser(userOverrides);
  if (!user.moves.some((m) => m.name === move.name)) user.moves = [move];
  const target = makeWeatherBallTarget(targetOverrides);
  const state = createBattleState([user], [target], {
    weather,
    weatherTurns: weather === 'none' ? 0 : weatherTurns,
    prngState: createBattlePRNGState(seed),
  });
  const config = createBattleConfig({
    weatherEnabled: true,
    terrainEnabled: false,
    itemsEnabled: false,
    terastallizationEnabled: false,
    forceAccuracyOutcome: 'hit',
    fixedRoll: 92.5,
  });
  const turn = runCoordinatorTurn({
    seed,
    initialState: state,
    p1Action: { type: 'move', data: move, user, playerNum: 1 },
    p2Action: { type: 'move', data: target.moves[0], user: target, playerNum: 2 },
    config,
  });
  const logs = turn.steps.flatMap((step) => step.logs.map((entry) => entry.message));
  // Dano DIRETO do golpe (primeira entrada "Causou N de dano"), nunca o HP
  // final: areia/granizo aplicam dano residual no fim do turno e o clima
  // espontâneo pode trocar a forma/atributos entre o golpe e a leitura.
  const direct = logs.map((message) => message.match(/Causou (\d+) de dano!/)).find(Boolean);
  const damage = direct ? Number(direct[1]) : 0;
  return { turn, logs, damage, user, target, state };
}
