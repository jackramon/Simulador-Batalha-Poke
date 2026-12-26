import { describe, expect, it } from 'vitest';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from '../integration/coordinator.helpers';
import { ABILITY_EFFECTS } from '../../data/abilities';
import { handleBerserk } from '../../services/engine/handlers/abilities/berserk';
import {
  appendReplayCheckpoint,
  assertReplayCheckpoint,
  createBattleReplay,
  hashBattleReplayState,
  REPLAY_ENGINE_REVISION,
} from '../../services/replayLogic';
import type { LogEntry } from '../../types';

const strongMove = createMove({ power: 100, type: 'normal', damageClass: 'physical' });
const physicalMove = createMove({ power: 40, type: 'normal', damageClass: 'physical' });

describe('Frenesi (Berserk)', () => {
    it('expõe a habilidade no dicionário', () => {
        expect(ABILITY_EFFECTS['berserk']).toMatchObject({
            name: 'Frenesi',
            type: 'onHit',
        });
    });

    it('emite log em português ao cruzar metade do HP máximo', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante' });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 40,
            maxHP: 100,
        });
        const logs: LogEntry[] = [];

        const triggered = handleBerserk(defender, attacker, physicalMove, 60, logs);

        expect(triggered).toBe(true);
        expect(defender.statStages.spAttack).toBe(1);
        expect(logs[0].message).toBe('O Frenesi de Defensor aumentou seu Atq. Especial!');
    });

    it('aumenta o Atq. Especial quando o golpe cruza metade do HP máximo', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante', spAttackStat: 100 });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            moves: [physicalMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 77,
            initialState: state,
            p1Action: createMoveAction(attacker, physicalMove, 1),
            p2Action: undefined,
            config: createBattleConfig({
                forceAccuracyOutcome: 'hit',
                fixedRoll: 90,
            }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(1);
    });

    it('não ativa quando o golpe mantém o HP acima da metade', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante' });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 90,
            maxHP: 100,
            moves: [physicalMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 78,
            initialState: state,
            p1Action: createMoveAction(attacker, physicalMove, 1),
            p2Action: undefined,
            config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 90 }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(0);
    });

    it('não ativa por dano indireto', () => {
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            statusEffects: { burn: { turns: 3 } },
        });
        const other = createPokemon({ id: 1, name: 'Atacante' });
        const state = createBattleState([other], [defender]);

        const result = runCoordinatorTurn({
            seed: 79,
            initialState: state,
            p1Action: undefined,
            p2Action: undefined,
            config: createBattleConfig({ weatherEnabled: true }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(0);
    });

    it('ativa antes da restauração de uma Sitrus Berry', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante' });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            heldItem: 'sitrus-berry',
            moves: [strongMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 80,
            initialState: state,
            p1Action: createMoveAction(attacker, strongMove, 1),
            p2Action: undefined,
            config: createBattleConfig({
                forceAccuracyOutcome: 'hit',
                fixedRoll: 90,
                itemsEnabled: true,
            }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(1);
    });

    it('não ativa com Sheer Force', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante', ability: 'sheer-force' });
        const poisonMove = createMove({
            name: 'poison-jab',
            displayName: 'Jogo Venenoso',
            power: 40,
            type: 'poison',
            damageClass: 'physical',
            effect: { status: 'poison', chance: 100 },
        });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            moves: [physicalMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 81,
            initialState: state,
            p1Action: createMoveAction(attacker, poisonMove, 1),
            p2Action: undefined,
            config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 90 }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(0);
    });

    it('não ativa sob Gás Neutralizante', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante', ability: 'neutralizing-gas' });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            moves: [physicalMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 82,
            initialState: state,
            p1Action: createMoveAction(attacker, physicalMove, 1),
            p2Action: undefined,
            config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 90 }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(0);
    });

    it('mantém replay determinístico com Frenesi ativado', () => {
        const seed = 90001;
        const config = createBattleConfig({
            forceAccuracyOutcome: 'hit',
            fixedRoll: 90,
        });
        const createTeams = () => {
            const attacker = createPokemon({ id: 1, name: 'Atacante' });
            const defender = createPokemon({
                id: 2,
                name: 'Defensor',
                ability: 'berserk',
                hp: 60,
                maxHP: 100,
                moves: [physicalMove],
            });
            return { attacker, defender, state: createBattleState([attacker], [defender]) };
        };

        const { attacker, defender, state } = createTeams();
        const live = runCoordinatorTurn({
            seed,
            initialState: state,
            p1Action: createMoveAction(attacker, physicalMove, 1),
            p2Action: undefined,
            config,
        });

        expect(live.finalState.currentPokemon2?.statStages.spAttack).toBe(1);

        const replay = createBattleReplay(state, config, seed);
        const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
        expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

        const replayStart = createTeams();
        const replayed = runCoordinatorTurn({
            seed,
            initialState: replayStart.state,
            p1Action: createMoveAction(replayStart.attacker, physicalMove, 1),
            p2Action: undefined,
            config,
        });

        const checkpoint = withCheckpoint.checkpoints!.find(entry => entry.turn === 1)!;
        expect(hashBattleReplayState(replayed.finalState)).toBe(checkpoint.stateHash);
        expect(replayed.randomDraws).toBe(checkpoint.prngState.cursor);
        expect(REPLAY_ENGINE_REVISION).toBe('4.6.10');
    });

    it('respeita o teto de +6 no Atq. Especial', () => {
        const attacker = createPokemon({ id: 1, name: 'Atacante' });
        const defender = createPokemon({
            id: 2,
            name: 'Defensor',
            ability: 'berserk',
            hp: 60,
            maxHP: 100,
            statStages: createStatStages({ spAttack: 5 }),
            moves: [physicalMove],
        });
        const state = createBattleState([attacker], [defender]);

        const result = runCoordinatorTurn({
            seed: 83,
            initialState: state,
            p1Action: createMoveAction(attacker, physicalMove, 1),
            p2Action: undefined,
            config: createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 90 }),
        });

        expect(result.finalState.currentPokemon2?.statStages.spAttack).toBe(6);
    });
});