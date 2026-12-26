import { createBattleState, createMove, createPokemon } from '../factories';
import { handleForecast, resetCastformForm } from '../../services/engine/handlers/abilities/forecast';
import { performSwitch } from '../../services/engine/switching';
import { handleEntryAbilities } from '../../services/engine/handlers/abilities/entry';
import type { Pokemon } from '../../types';

// Castform (Previsão/Forecast) — forma canônica por clima.
// Regra oficial (Bulbapedia, Gen V+): começa Normal fora de batalha,
// muda em campo conforme o clima, reverte ao sair e quando a habilidade
// é suprimida/perdida. Nomes exibidos: Castform / Castform Forma
// Ensolarada / Castform Forma Chuvosa / Castform Forma de Neve.

const SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';

export function makeCastform(overrides: Partial<Pokemon> = {}): Pokemon {
  return createPokemon({
    id: 351,
    name: 'Castform',
    speciesId: 'castform',
    ability: 'forecast',
    types: ['normal'],
    hp: 140,
    maxHP: 145,
    spriteUrl: `${SPRITE_BASE}other/official-artwork/351.png`,
    backSpriteUrl: `${SPRITE_BASE}back/351.png`,
    pixelSpriteUrl: `${SPRITE_BASE}351.png`,
    gender: 'male',
    moves: [
      createMove({ name: 'tackle', displayName: 'Investida', power: 40, type: 'normal' }),
      createMove({ name: 'rain-dance', displayName: 'Dança da Chuva', power: 0, isStatus: true, damageClass: 'status', type: 'water' }),
    ],
    ...overrides,
  });
}

export function makeDummy(overrides: Partial<Pokemon> = {}): Pokemon {
  return createPokemon({
    id: 2,
    name: 'Tester',
    ability: 'synchronize',
    types: ['normal'],
    hp: 100,
    maxHP: 100,
    moves: [createMove({ name: 'scratch', displayName: 'Arranhar', power: 40, type: 'normal' })],
    ...overrides,
  });
}

export type WeatherKind = 'none' | 'sun' | 'rain' | 'sand' | 'snow' | 'hail';

export function applyForecast(pokemon: Pokemon, weather: WeatherKind) {
  const opponent = makeDummy({ id: 999, name: 'Oponente' });
  const state = createBattleState([pokemon], [opponent], { weather, weatherTurns: 5 });
  const logs: { message: string; color: string }[] = [];
  const changed = handleForecast(pokemon, state, logs);
  return { state, logs, changed, opponent };
}

export function switchIn(pokemon: Pokemon, weather: WeatherKind, opponentAbility = 'synchronize') {
  const reserve = makeDummy({ id: 3, name: 'Reserva' });
  const opponent = makeDummy({ id: 999, name: 'Oponente', ability: opponentAbility });
  const state = createBattleState([reserve, pokemon], [opponent], { weather, weatherTurns: 5 });
  const result = performSwitch(state, pokemon, 1, true);
  return { state: result.newState, logs: result.logs, reserve, opponent };
}

export function driveWeatherChange(pokemon: Pokemon, from: WeatherKind, to: WeatherKind) {
  const opponent = makeDummy({ id: 999, name: 'Oponente' });
  const state = createBattleState([pokemon], [opponent], { weather: from, weatherTurns: 5 });
  const logs: { message: string; color: string }[] = [];
  handleForecast(pokemon, state, logs);
  state.weather = to;
  const changed = handleForecast(pokemon, state, logs);
  return { state, logs, changed };
}

export function runEntry(pokemon: Pokemon, weather: WeatherKind, opponentAbility = 'synchronize') {
  const opponent = makeDummy({ id: 999, name: 'Oponente', ability: opponentAbility });
  const state = createBattleState([pokemon], [opponent], { weather, weatherTurns: weather === 'none' ? 0 : 5 });
  const logs: { message: string; color: string }[] = [];
  const result = handleEntryAbilities(pokemon, opponent, true, logs, state);
  return { state, logs, result };
}

export { resetCastformForm };
