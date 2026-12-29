import type { BattleState, Pokemon } from '../../../../types';
import { getPokemonPlayerNum } from '../../../../utils/pokemonIdentity';

/**
 * Última Homenagem (Last Respects): golpe Fantasma físico de poder base 50.
 * Poder = 50 + 50 × (vezes que um Pokémon do time do usuário desmaiou NESTA
 * batalha), com teto de 100 desmaios (poder 5050).
 *
 * O contador é acumulado por lado no `BattleState` (`p1FaintCount` /
 * `p2FaintCount`), sincronizado nas fronteiras públicas do motor
 * (`executeMove`, `performSwitch`, `processTurnEnd`, `executeItemAction`)
 * pela transição de `isFainted`: cada desmaio conta uma vez, reviver não
 * diminui e desmaiar de novo conta outra vez. Pokémon já desmaiados ao
 * semear o contador (início da batalha ou estado legado restaurado) são
 * marcados como contados na semeadura, sem incrementar.
 */
export const LAST_RESPECTS_BASE_POWER = 50;
export const LAST_RESPECTS_POWER_PER_FAINT = 50;
export const LAST_RESPECTS_MAX_FAINTS = 100;

const sanitizeFaintCount = (value: number | undefined): number => {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(LAST_RESPECTS_MAX_FAINTS, Math.floor(value)));
};

/** Poder atual para uma quantidade de desmaios do próprio time (teto de 100). */
export function getLastRespectsPower(faintCount: number): number {
  return LAST_RESPECTS_BASE_POWER + LAST_RESPECTS_POWER_PER_FAINT * sanitizeFaintCount(faintCount);
}

/** Quantidade acumulada de desmaios do lado do Pokémon informado. */
export function getFaintCountForPokemon(state: BattleState | undefined, pokemon: Pokemon): number {
  if (!state) return 0;
  return getPokemonPlayerNum(state, pokemon) === 1
    ? sanitizeFaintCount(state.p1FaintCount)
    : sanitizeFaintCount(state.p2FaintCount);
}

/** Poder atual do golpe para o atacante dentro do estado informado. */
export function getLastRespectsPowerForAttacker(state: BattleState | undefined, attacker: Pokemon): number {
  return getLastRespectsPower(getFaintCountForPokemon(state, attacker));
}

/**
 * Sincroniza os contadores com as transições de desmaio das equipes.
 * Idempotente: a marca `lastRespectsFaintCounted` de cada Pokémon garante
 * um incremento por desmaio e é limpa quando ele volta a ficar de pé, de
 * modo que um novo desmaio conte novamente. A primeira sincronização apenas
 * semeia a marca nos já desmaiados, sem contar o desmaio pré-batalha.
 * Não consome PRNG.
 */
export function syncBattleFaintCounts(state: BattleState): void {
  state.p1FaintCount = sanitizeFaintCount(state.p1FaintCount);
  state.p2FaintCount = sanitizeFaintCount(state.p2FaintCount);
  const teams = [state.team1 ?? [], state.team2 ?? []];

  if (state.lastRespectsSeeded !== true) {
    state.lastRespectsSeeded = true;
    teams.flat().forEach(pokemon => {
      if (pokemon.isFainted) pokemon.lastRespectsFaintCounted = true;
      else delete pokemon.lastRespectsFaintCounted;
    });
    return;
  }

  teams.forEach((team, index) => {
    for (const pokemon of team) {
      if (pokemon.isFainted) {
        if (!pokemon.lastRespectsFaintCounted) {
          pokemon.lastRespectsFaintCounted = true;
          if (index === 0) {
            state.p1FaintCount = Math.min(LAST_RESPECTS_MAX_FAINTS, (state.p1FaintCount ?? 0) + 1);
          } else {
            state.p2FaintCount = Math.min(LAST_RESPECTS_MAX_FAINTS, (state.p2FaintCount ?? 0) + 1);
          }
        }
      } else if (pokemon.lastRespectsFaintCounted) {
        delete pokemon.lastRespectsFaintCounted;
      }
    }
  });
}
