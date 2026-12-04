import type { BattleState, LogEntry, Move, Pokemon } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import { log } from '../../utils';
import * as Klutz from '../abilities/klutz';
import * as Unnerve from '../abilities/unnerve';
import { consumeHeldItem } from './consumeHeldItem';

const LEPPA_RESTORE = 10;

/**
 * Fruta Leppa (Leppa Berry).
 * Regra oficial: quando o uso de um golpe deixa o PP em 0, o portador recupera
 * até 10 PP desse golpe e consome a fruta. A verificação ocorre depois do consumo
 * de PP, portanto também vale no erro de precisão. Um golpe que já começa com 0 PP
 * não ativa a fruta, e a restauração nunca ultrapassa `maxUses`.
 */
export function restoreAfterPPUse(
  pokemon: Pokemon,
  move: Move,
  ppBeforeUse: number,
  logs: LogEntry[],
  state?: BattleState,
): boolean {
  if (pokemon.isFainted || pokemon.hp <= 0) return false;
  if (pokemon.heldItem !== 'leppa-berry') return false;
  if (ppBeforeUse <= 0 || move.uses !== 0) return false;
  if (Klutz.isItemSuppressed(pokemon, state)) return false;
  if (Unnerve.isOpponentUnnerved(pokemon, state)) return false;

  const maxUses = move.maxUses > 0 ? move.maxUses : LEPPA_RESTORE;
  move.uses = Math.min(maxUses, LEPPA_RESTORE);

  const itemName = ITEMS_DATA['leppa-berry']?.name || 'Fruta Leppa';
  consumeHeldItem(pokemon, logs, state);
  log(logs, `${pokemon.name} comeu sua ${itemName} e recuperou PP de ${move.displayName}!`, 'text-green-600 font-bold');

  return true;
}
