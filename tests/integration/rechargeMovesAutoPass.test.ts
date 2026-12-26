import { describe, expect, it } from 'vitest';
import { RECHARGE_MOVES } from '../../data/moves/categories';
import { createRechargeActionData } from '../../services/engine/temporaryActions';
import { createBattleState, createMove, createPokemon } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

/** Todos os golpes de RECHARGE_MOVES: dano no turno 1 e passada automática no turno 2. */
describe('RECHARGE_MOVES — turno de descanso pelo caminho público', () => {
  const config = createBattleConfig({
    opponentMode: 'manual',
    weatherEnabled: false,
    terrainEnabled: false,
    forceAccuracyOutcome: 'hit',
    fixedRoll: 100,
  });

  it('cada golpe da lista marca mustRecharge no turno 1 e limpa sem dano na ação recharge do turno 2', () => {
    expect(RECHARGE_MOVES.length).toBeGreaterThan(0);

    for (const moveName of RECHARGE_MOVES) {
      const p1 = createPokemon({
        id: 1,
        name: 'Atacante',
        hp: 300,
        maxHP: 300,
        spAttackStat: 180,
        speedStat: 120,
        moves: [createMove({ name: moveName, displayName: moveName, power: 150, type: 'normal', damageClass: 'special', accuracy: 100 })],
      });
      const p2 = createPokemon({ id: 2, name: 'Alvo', hp: 600, maxHP: 600, defenseStat: 80, spDefenseStat: 80, speedStat: 80 });
      const initial = createBattleState([p1], [p2], { turn: 1 });
      const move = p1.moves[0];

      const first = runCoordinatorTurn({
        seed: 4242,
        initialState: initial,
        p1Action: createMoveAction(p1, move, 1),
        config,
      });
      expect(first.finalState.currentPokemon2!.hp, moveName).toBeLessThan(600);
      expect(first.finalState.currentPokemon1!.mustRecharge, moveName).toBe(true);

      const hpBeforeRecharge = first.finalState.currentPokemon2!.hp;
      const second = runCoordinatorTurn({
        seed: 4243,
        initialState: first.finalState,
        p1Action: createMoveAction(first.finalState.currentPokemon1!, createRechargeActionData() as any, 1),
        config,
      });
      expect(second.finalState.currentPokemon2!.hp, moveName).toBe(hpBeforeRecharge);
      expect(second.finalState.currentPokemon1!.mustRecharge, moveName).toBe(false);
      expect(second.steps.some(step => step.phase === 'after-action' && step.damageDealt), moveName).toBe(false);
      expect(second.steps.some(step => step.logs.some(log => log.message.includes('precisa recarregar!'))), moveName).toBe(true);
    }
  });
});
