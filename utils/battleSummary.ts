import { BattleState, Pokemon } from '../types';
import { isCriticalHitLog, isFaintLog, isMissLog, readDamageLog } from './battleLogEvents';

export interface PokemonHighlight {
  pokemon: Pokemon;
  label: string;
  value: string;
}

export interface BattleSummaryData {
  totalTurns: number;
  totalDamage: number;
  critCount: number;
  missCount: number;
  faintCount: number;
  team1Fainted: number;
  team2Fainted: number;
  team1AvgHpPercent: number;
  team2AvgHpPercent: number;
  mostUsedMove: { displayName: string; count: number } | null;
  hero: PokemonHighlight | null;
  mostResilient: PokemonHighlight | null;
  leastEffective: PokemonHighlight | null;
  mostActive: PokemonHighlight | null;
}

function getTotalMovesUsed(pokemon: Pokemon): number {
  return pokemon.moves.reduce((sum, m) => sum + (m.maxUses - m.uses), 0);
}

function getHpPercent(pokemon: Pokemon): number {
  return pokemon.maxHP > 0 ? (pokemon.hp / pokemon.maxHP) * 100 : 0;
}

const TURN_START_PATTERN = /^--- Início do Turno \d+ ---$/;
const SEND_PATTERN = /^(Você|O oponente) enviou (.+)!$/;
const SWITCH_PATTERN = /^(Jogador|Oponente) trocou para (.+)!$/;

/** Nome sem o prefixo "Mega " para casar logs antigos (ex.: "Beedrill" → "Mega Beedrill"). */
function stripMegaPrefix(name: string): string {
  return name.replace(/^Mega\s+/i, '').trim();
}

/** Compara nomes de log com o nome final do Pokémon, tolerando formas renomeadas. */
function namesReferToSamePokemon(pokemonName: string, logName: string): boolean {
  if (pokemonName === logName) return true;
  const pokemonBase = stripMegaPrefix(pokemonName);
  const logBase = stripMegaPrefix(logName);
  if (!pokemonBase || !logBase) return false;
  if (pokemonBase === logBase) return true;
  return pokemonBase.startsWith(`${logBase} `) || logBase.startsWith(`${pokemonBase} `);
}

function resolveLoggedPokemon(team: Pokemon[], logName: string, aliases: Map<string, Pokemon>): Pokemon | null {
  const cached = aliases.get(logName);
  if (cached && team.includes(cached)) return cached;
  const found = team.find(pokemon => pokemon.name === logName)
    ?? team.find(pokemon => namesReferToSamePokemon(pokemon.name, logName))
    ?? null;
  if (found) aliases.set(logName, found);
  return found;
}

/**
 * Conta os turnos em que cada Pokémon ficou em campo, lendo o histórico da batalha.
 * `turnsActive` do motor é um contador de mecânica (Fake Out, Slow Start) que zera
 * ao sair de campo — inclusive na troca após desmaio —, então não representa o
 * tempo total em campo. Aqui cada turno conta uma vez para cada Pokémon que esteve
 * em campo em qualquer momento daquele turno (inclusive quem entrou no meio dele).
 */
function trackFieldTurns(state: BattleState): { counts: Map<Pokemon, number>; turnMarkers: number } {
  const counts = new Map<Pokemon, number>();
  const aliases = new Map<string, Pokemon>();
  const teams: Record<1 | 2, Pokemon[]> = { 1: state.team1, 2: state.team2 };
  const active: Record<1 | 2, Pokemon | null> = { 1: null, 2: null };
  let participants = new Set<Pokemon>();
  let inTurn = false;
  let turnMarkers = 0;

  const addTurn = (set: Set<Pokemon>) => {
    set.forEach(pokemon => counts.set(pokemon, (counts.get(pokemon) ?? 0) + 1));
  };

  for (const entry of state.logs) {
    const message = entry.message;
    if (TURN_START_PATTERN.test(message)) {
      if (inTurn) addTurn(participants);
      inTurn = true;
      turnMarkers += 1;
      participants = new Set<Pokemon>();
      if (active[1]) participants.add(active[1]);
      if (active[2]) participants.add(active[2]);
      continue;
    }

    const sendMatch = SEND_PATTERN.exec(message);
    const switchMatch = sendMatch ? null : SWITCH_PATTERN.exec(message);
    if (!sendMatch && !switchMatch) continue;

    const side: 1 | 2 = sendMatch
      ? (sendMatch[1] === 'Você' ? 1 : 2)
      : (switchMatch![1] === 'Jogador' ? 1 : 2);
    const logName = (sendMatch ? sendMatch[2] : switchMatch![2]).trim();
    const resolved = resolveLoggedPokemon(teams[side], logName, aliases);
    if (!resolved) continue;

    active[side] = resolved;
    if (inTurn) participants.add(resolved);
  }

  if (inTurn) addTurn(participants);
  return { counts, turnMarkers };
}

export function computeBattleSummary(state: BattleState): BattleSummaryData {
  const allPokemon = [...state.team1, ...state.team2];

  // ── Dano total, críticos, falhas e desmaios ─────────────────────────
  // Cada log é lido individualmente: o metadado semântico (`LogEntry.event`)
  // prevalece e a interpretação por regex só vale para logs antigos sem
  // metadados. Dano residual, recuo e acertos parciais de multi-golpe não
  // entram como dano direto — igual ao resumo legado.
  let totalDamage = 0;
  let critCount = 0;
  let missCount = 0;
  let faintCount = 0;
  for (const entry of state.logs) {
    const damage = readDamageLog(entry);
    if (damage?.countsAsDirectDamage) totalDamage += damage.amount;
    if (isCriticalHitLog(entry)) critCount += 1;
    if (isMissLog(entry)) missCount += 1;
    if (isFaintLog(entry)) faintCount += 1;
  }

  // ── Stats por time ─────────────────────────────────────────────────
  const team1Fainted = state.team1.filter(p => p.isFainted).length;
  const team2Fainted = state.team2.filter(p => p.isFainted).length;
  const avg = (team: Pokemon[]) =>
    team.length > 0
      ? team.reduce((s, p) => s + getHpPercent(p), 0) / team.length
      : 0;
  const team1AvgHpPercent = avg(state.team1);
  const team2AvgHpPercent = avg(state.team2);

  // ── Tempo em campo e total de turnos ────────────────────────────────
  const fieldTracking = trackFieldTurns(state);
  // `turnsActive` fica como piso/fallback (estado sem marcadores de turno nos logs).
  const fieldTurnsFor = (pokemon: Pokemon) =>
    Math.max(fieldTracking.counts.get(pokemon) ?? 0, pokemon.turnsActive ?? 0);
  // `state.turn` já aponta para o próximo turno (começa em 1 e incrementa no fim
  // de cada turno), então o total jogado é o número de marcadores ou turn - 1.
  const totalTurns = fieldTracking.turnMarkers > 0
    ? fieldTracking.turnMarkers
    : Math.max(0, state.turn - 1);

  // ── Golpe mais usado ────────────────────────────────────────────────
  const moveCounts: Record<string, { displayName: string; count: number }> = {};
  allPokemon.forEach(p =>
    p.moves.forEach(m => {
      const used = m.maxUses - m.uses;
      if (used > 0) {
        if (!moveCounts[m.name]) moveCounts[m.name] = { displayName: m.displayName, count: 0 };
        moveCounts[m.name].count += used;
      }
    })
  );
  const mostUsedMove = Object.values(moveCounts).sort((a, b) => b.count - a.count)[0] ?? null;

  // ── Herói da batalha ────────────────────────────────────────────────
  // Do time vencedor: Pokémon com mais golpes usados (maior contribuição ofensiva).
  // Empate: menor HP% restante (lutou mais duramente).
  let hero: PokemonHighlight | null = null;
  if (state.winner && state.winner !== 'draw') {
    const winTeam = state.winner === 1 ? state.team1 : state.team2;
    const heroP = [...winTeam].sort((a, b) => {
      const diff = getTotalMovesUsed(b) - getTotalMovesUsed(a);
      return diff !== 0 ? diff : getHpPercent(a) - getHpPercent(b);
    })[0];
    if (heroP) {
      const movesUsed = getTotalMovesUsed(heroP);
      hero = {
        pokemon: heroP,
        label: '⭐ Herói da Batalha',
        value: `${movesUsed} ${movesUsed === 1 ? 'golpe usado' : 'golpes usados'}`,
      };
    }
  }

  // ── Mais resistente ─────────────────────────────────────────────────
  // Pokémon sobrevivente de qualquer time com maior % de HP restante.
  const survivors = allPokemon.filter(p => !p.isFainted);
  const resilientP = survivors.sort((a, b) => getHpPercent(b) - getHpPercent(a))[0] ?? null;
  const mostResilient: PokemonHighlight | null = resilientP
    ? {
        pokemon: resilientP,
        label: '🛡️ Mais Resistente',
        value: `${Math.round(getHpPercent(resilientP))}% de HP restante`,
      }
    : null;

  // ── Menos efetivo ───────────────────────────────────────────────────
  // Do time PERDEDOR: Pokémon com maior % de HP restante
  // (ficou intacto enquanto o time foi derrotado = menor contribuição).
  // Em empate de HP (ex.: time inteiro desmaiado), vence quem usou menos
  // golpes e ficou menos tempo em campo. Em empate da batalha não há destaque.
  let leastEffective: PokemonHighlight | null = null;
  if (state.winner && state.winner !== 'draw') {
    const loseTeam = state.winner === 1 ? state.team2 : state.team1;
    const leastP = [...loseTeam].sort((a, b) => {
      const hpDiff = getHpPercent(b) - getHpPercent(a);
      if (hpDiff !== 0) return hpDiff;
      const movesDiff = getTotalMovesUsed(a) - getTotalMovesUsed(b);
      if (movesDiff !== 0) return movesDiff;
      return fieldTurnsFor(a) - fieldTurnsFor(b);
    })[0];
    if (leastP) {
      leastEffective = {
        pokemon: leastP,
        label: '😴 Menos Efetivo',
        value: leastP.isFainted
          ? 'Desmaiou'
          : `${Math.round(getHpPercent(leastP))}% de HP — não precisou lutar`,
      };
    }
  }

  // ── Mais ativo (turnos acumulados em campo) ─────────────────────────
  const mostActiveP = [...allPokemon].sort((a, b) => fieldTurnsFor(b) - fieldTurnsFor(a))[0] ?? null;
  let mostActive: PokemonHighlight | null = null;
  if (mostActiveP) {
    const turnsInField = fieldTurnsFor(mostActiveP);
    mostActive = {
      pokemon: mostActiveP,
      label: '⚡ Mais Ativo',
      value: `${turnsInField} ${turnsInField === 1 ? 'turno' : 'turnos'} em campo`,
    };
  }

  return {
    totalTurns,
    totalDamage,
    critCount,
    missCount,
    faintCount,
    team1Fainted,
    team2Fainted,
    team1AvgHpPercent,
    team2AvgHpPercent,
    mostUsedMove,
    hero,
    mostResilient,
    leastEffective,
    mostActive,
  };
}
