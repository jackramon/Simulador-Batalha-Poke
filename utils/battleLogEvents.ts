import type {
  BattleLogEvent,
  BattleLogStatus,
  BattleMoveClass,
  BattleState,
  LogEntry,
  Move,
  Pokemon,
} from '../types';
import { BATTLE_MESSAGES } from '../data/battleMessages';

/**
 * Fonte única dos metadados semânticos dos logs consumidos pelas animações
 * (`TurnAnimator`) e pelo resumo da batalha (`utils/battleSummary.ts`).
 *
 * Regra: o texto e a cor impressos continuam idênticos ao legado — o evento é
 * um campo opcional adicional. Consumidores devem priorizar o evento e só cair
 * na interpretação de texto (regex) quando ele estiver ausente, o que mantém
 * logs antigos funcionando sem reescrever batalhas gravadas.
 */

const pushLog = (logs: LogEntry[], message: string, color: string, event: BattleLogEvent): void => {
  logs.push({ message, color, event });
};

/** Normaliza `Move.damageClass` (string vinda da PokeAPI) para o conjunto fechado de classes. */
export const normalizeMoveClass = (damageClass: string | undefined): BattleMoveClass => {
  if (damageClass === 'physical' || damageClass === 'special') return damageClass;
  return 'status';
};

// ── Escritores ────────────────────────────────────────────────────────────────

export interface MoveUsedLogOptions {
  prefix?: string;
  bold?: boolean;
}

/** Uso de golpe (texto legado inalterado) com a classe física/especial/status do golpe. */
export function logMoveUsed(
  logs: LogEntry[],
  attacker: Pokemon,
  move: Move,
  state: BattleState,
  options: MoveUsedLogOptions = {},
): void {
  const isP1 = attacker === state.currentPokemon1;
  const color = isP1
    ? options.bold ? 'text-green-800 font-bold' : 'text-green-800'
    : options.bold ? 'text-red-800 font-bold' : 'text-red-800';
  pushLog(
    logs,
    BATTLE_MESSAGES.USED_MOVE(attacker.name, move.displayName, options.prefix ?? ''),
    color,
    {
      kind: 'move-used',
      actorId: attacker.id,
      actorName: attacker.name,
      moveName: move.name,
      moveClass: normalizeMoveClass(move.damageClass),
      moveType: move.type,
    },
  );
}

/** Dano direto de um golpe de acerto único. */
export function logDirectDamage(logs: LogEntry[], target: Pokemon, amount: number, critical = false): void {
  pushLog(logs, BATTLE_MESSAGES.DAMAGE_DEALT(amount), 'text-red-700 font-bold', {
    kind: 'damage',
    targetId: target.id,
    targetName: target.name,
    amount,
    critical,
    variant: 'single',
  });
}

/** Acerto crítico (linha própria do log legado). */
export function logCriticalHit(logs: LogEntry[], target: Pokemon): void {
  pushLog(logs, BATTLE_MESSAGES.CRITICAL_HIT(), 'text-red-600 font-black text-lg', {
    kind: 'critical-hit',
    targetId: target.id,
  });
}

/** Um acerto individual de um golpe de múltiplos acertos. */
export function logMultiHitDamage(
  logs: LogEntry[],
  target: Pokemon,
  hit: number,
  amount: number,
  critical: boolean,
): void {
  pushLog(
    logs,
    BATTLE_MESSAGES.MULTI_HIT_DAMAGE(hit, amount, critical),
    critical ? 'text-red-600 font-bold' : 'text-gray-700 font-medium',
    { kind: 'damage', targetId: target.id, targetName: target.name, amount, critical, variant: 'multi-hit-partial' },
  );
}

/** Total de um golpe de múltiplos acertos. */
export function logMultiHitTotal(logs: LogEntry[], target: Pokemon, hits: number, totalDamage: number): void {
  pushLog(logs, BATTLE_MESSAGES.TOTAL_HIT_COUNT(hits, totalDamage), 'text-gray-800 font-black text-lg', {
    kind: 'damage',
    targetId: target.id,
    targetName: target.name,
    amount: totalDamage,
    critical: false,
    variant: 'multi-hit-total',
  });
}

const RESIDUAL_MESSAGES: Record<'poison' | 'toxic' | 'burn', (name: string, amount: number) => string> = {
  burn: (name, amount) => `${name} sofreu ${amount} de dano devido a Queimadura!`,
  poison: (name, amount) => `${name} sofreu ${amount} de dano devido a Veneno!`,
  toxic: (name, amount) => `${name} sofreu ${amount} de dano devido a Veneno Tóxico!`,
};

/** Dano residual de status (queimadura, veneno, veneno tóxico). */
export function logResidualDamage(
  logs: LogEntry[],
  target: Pokemon,
  amount: number,
  source: 'poison' | 'toxic' | 'burn',
): void {
  pushLog(logs, RESIDUAL_MESSAGES[source](target.name, amount), 'text-red-500 italic text-xs', {
    kind: 'residual-damage',
    targetId: target.id,
    targetName: target.name,
    amount,
    source,
  });
}

const RECOIL_COLORS: Record<'struggle' | 'damage' | 'self-sacrifice', string> = {
  struggle: 'text-red-500 font-bold',
  damage: 'text-red-500',
  'self-sacrifice': 'text-red-600',
};

/** Recuo (dano no próprio atacante). Nunca conta como dano direto do golpe. */
export function logRecoil(
  logs: LogEntry[],
  attacker: Pokemon,
  amount: number,
  source: 'struggle' | 'damage' | 'self-sacrifice',
  color?: string,
): void {
  const message = source === 'struggle'
    ? BATTLE_MESSAGES.STRUGGLE_RECOIL(attacker.name, amount)
    : source === 'damage'
      ? BATTLE_MESSAGES.RECOIL_DAMAGE(attacker.name, amount)
      : BATTLE_MESSAGES.SACRIFICE_RECOIL(attacker.name, amount);
  pushLog(logs, message, color ?? RECOIL_COLORS[source], {
    kind: 'recoil',
    actorId: attacker.id,
    actorName: attacker.name,
    amount,
    source,
  });
}

/** Falha de precisão do golpe. */
export function logMiss(logs: LogEntry[], attacker: Pokemon): void {
  pushLog(logs, BATTLE_MESSAGES.MISS(), 'text-gray-500 italic', {
    kind: 'miss',
    actorId: attacker.id,
    actorName: attacker.name,
  });
}

/** Desmaio (mensagem canônica `${nome} desmaiou!`). */
export function logFaint(logs: LogEntry[], pokemon: Pokemon, color = 'text-red-900 font-bold'): void {
  pushLog(logs, BATTLE_MESSAGES.FAINTED(pokemon.name), color, {
    kind: 'faint',
    targetId: pokemon.id,
    targetName: pokemon.name,
  });
}

/** Impedimento de movimento por status (paralisia, sono, congelamento, confusão, paixão, recuo). */
export function logStatusBlock(
  logs: LogEntry[],
  target: Pokemon,
  status: BattleLogStatus,
  message: string,
  color: string,
): void {
  pushLog(logs, message, color, {
    kind: 'status-block',
    targetId: target.id,
    targetName: target.name,
    status,
  });
}

// ── Leitores (evento primeiro; texto apenas como fallback legado) ─────────────

export interface DamageLogInfo {
  amount: number;
  /** Só dano direto entra no total: acertos parciais de multi-golpe não somam. */
  countsAsDirectDamage: boolean;
  critical: boolean;
}

const SIMPLE_DAMAGE_PATTERN = /Causou (\d+) de dano!/;
const MULTI_TOTAL_DAMAGE_PATTERN = /causou (\d+) de dano total!/;

/** Interpreta um log como dano, priorizando o evento estruturado. */
export function readDamageLog(entry: LogEntry): DamageLogInfo | null {
  if (entry.event) {
    if (entry.event.kind !== 'damage') return null;
    return {
      amount: entry.event.amount,
      countsAsDirectDamage: entry.event.variant !== 'multi-hit-partial',
      critical: entry.event.variant === 'single' && entry.event.critical,
    };
  }

  const simple = SIMPLE_DAMAGE_PATTERN.exec(entry.message);
  if (simple) return { amount: parseInt(simple[1], 10), countsAsDirectDamage: true, critical: false };

  const multi = MULTI_TOTAL_DAMAGE_PATTERN.exec(entry.message);
  if (multi) return { amount: parseInt(multi[1], 10), countsAsDirectDamage: true, critical: false };

  return null;
}

/** Acerto crítico contabilizável (linha própria; críticos de multi-golpe não contam, como no legado). */
export function isCriticalHitLog(entry: LogEntry): boolean {
  if (entry.event) return entry.event.kind === 'critical-hit';
  return entry.message.includes('Um acerto crítico!');
}

/** Falha de precisão contabilizável. */
export function isMissLog(entry: LogEntry): boolean {
  if (entry.event) return entry.event.kind === 'miss';
  return entry.message.includes('O ataque falhou!');
}

/** Desmaio contabilizável (`${nome} desmaiou!`). */
export function isFaintLog(entry: LogEntry): boolean {
  if (entry.event) return entry.event.kind === 'faint';
  return entry.message.includes('desmaiou!');
}

export interface StatusBlockAnimation {
  type: BattleLogStatus;
  targetId: number;
}

/** Impedimento de movimento em forma pronta para animação (apenas metadados). */
export function readStatusBlockLog(entry: LogEntry): StatusBlockAnimation | null {
  if (entry.event?.kind !== 'status-block') return null;
  return { type: entry.event.status, targetId: entry.event.targetId };
}

export interface ResidualAnimation {
  type: 'poison' | 'burn';
  targetId: number;
}

/** Dano residual em forma pronta para animação (apenas metadados). */
export function readResidualAnimationLog(entry: LogEntry): ResidualAnimation | null {
  if (entry.event?.kind !== 'residual-damage') return null;
  const { source, targetId } = entry.event;
  if (source === 'poison' || source === 'toxic') return { type: 'poison', targetId };
  if (source === 'burn') return { type: 'burn', targetId };
  return null;
}

/** Primeiro uso de golpe do passo (metadados). */
export function findMoveUsedEvent(logs: LogEntry[]): Extract<BattleLogEvent, { kind: 'move-used' }> | null {
  for (const entry of logs) {
    if (entry.event?.kind === 'move-used') return entry.event;
  }
  return null;
}

/** Primeiro dano direto do passo (metadados), ignorando acertos parciais de multi-golpe. */
export function findDirectDamageEvent(logs: LogEntry[]): Extract<BattleLogEvent, { kind: 'damage' }> | null {
  for (const entry of logs) {
    if (entry.event?.kind === 'damage' && entry.event.variant !== 'multi-hit-partial') return entry.event;
  }
  return null;
}
