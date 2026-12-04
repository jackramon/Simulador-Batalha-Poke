import type { BattleState, LogEntry, Pokemon } from '../../../../types';
import { ITEMS_DATA } from '../../../../data/items';
import * as Unburden from '../abilities/unburden';
import * as CheekPouch from '../abilities/cheek_pouch';
import * as CudChew from '../abilities/cud_chew';
import * as Symbiosis from '../abilities/symbiosis';

/**
 * Consumo único do item segurado.
 *
 * Mantém as três propriedades mecânicas do portador em sincronia (`heldItem`,
 * `consumedItem` e `hadItem`) e dispara os efeitos que dependem de um item consumido.
 * Não verifica supressões: cada item decide sua condição de ativação antes de chamar.
 */
export function consumeHeldItem(
  pokemon: Pokemon,
  logs: LogEntry[],
  state?: BattleState,
): boolean {
  const item = pokemon.heldItem;
  if (!item) return false;

  pokemon.heldItem = null;
  pokemon.consumedItem = item;
  pokemon.hadItem = true;

  Unburden.triggerUnburden(pokemon, logs);

  if (ITEMS_DATA[item]?.category === 'berry') {
    CheekPouch.handleCheekPouch(pokemon, logs as { message: string; color: string }[]);
    CudChew.setupCudChew(pokemon, item, state);
  }

  Symbiosis.handleSymbiosis(pokemon, logs as { message: string; color: string }[], state);

  return true;
}
