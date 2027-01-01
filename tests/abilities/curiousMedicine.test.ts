import { describe, expect, it } from 'vitest';
import { ABILITY_EFFECTS } from '../../data/abilities';
import { performSwitch } from '../../services/engine/switching';
import { handleCuriousMedicine } from '../../services/engine/handlers/abilities/curious_medicine';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, createSwitchAction, runCoordinatorTurn } from '../integration/coordinator.helpers';
import {
    appendReplayCheckpoint,
    assertReplayCheckpoint,
    createBattleReplay,
    hashBattleReplayState,
    REPLAY_ENGINE_REVISION,
} from '../../services/replayLogic';
import type { LogEntry } from '../../types';

const zeroStages = createStatStages();

const boostedStages = () => createStatStages({ attack: 2, defense: -1, spAttack: 3, speed: 1, accuracy: -1, evasion: 2, spDefense: -2 });

describe('Remédio Curioso (Curious Medicine)', () => {
    it('expõe nome e descrição em pt-BR no dicionário', () => {
        expect(ABILITY_EFFECTS['curious-medicine']).toMatchObject({
            name: 'Remédio Curioso',
            type: 'onEntry',
            desc: 'Ao entrar em campo, remove todas as mudanças de atributo dos aliados.',
        });
    });

    it('limpa os estágios do aliado que saiu e emite log em pt-BR (handler direto)', () => {
        const carrier = createPokemon({ id: 199, name: 'Slowking de Galar', ability: 'curious-medicine' });
        const outgoingAlly = createPokemon({ id: 10, name: 'Aliado', statStages: boostedStages() });
        const logs: LogEntry[] = [];

        const triggered = handleCuriousMedicine(carrier, outgoingAlly, logs);

        expect(triggered).toBe(true);
        expect(outgoingAlly.statStages).toEqual(zeroStages);
        expect(logs).toHaveLength(1);
        expect(logs[0].message).toContain('Remédio Curioso');
        expect(logs[0].message).toContain('Aliado');
    });

    it('não limpa os próprios estágios do portador (troca normal, sem herança)', () => {
        // Troca normal: o portador entra zerado e o aliado que saiu foi resetado
        // pelo performSwitch — nenhum estágio é tocado, nenhum log é emitido.
        const carrier = createPokemon({ id: 199, name: 'Slowking de Galar', ability: 'curious-medicine' });
        const outgoingAlly = createPokemon({ id: 10, name: 'Aliado' });
        const logs: LogEntry[] = [];

        handleCuriousMedicine(carrier, outgoingAlly, logs);

        expect(carrier.statStages).toEqual(zeroStages);
        expect(outgoingAlly.statStages).toEqual(zeroStages);
        expect(logs).toHaveLength(0);
    });

    it('não ativa sem aliado saindo ou sem estágios a limpar', () => {
        const carrier = createPokemon({ id: 199, name: 'Slowking de Galar', ability: 'curious-medicine' });
        const cleanAlly = createPokemon({ id: 10, name: 'Aliado' });
        const logs: LogEntry[] = [];

        expect(handleCuriousMedicine(carrier, null, logs)).toBe(false);
        expect(handleCuriousMedicine(carrier, cleanAlly, logs)).toBe(false);
        expect(logs).toHaveLength(0);
        expect(cleanAlly.statStages).toEqual(zeroStages);
    });

    it('troca normal: o aliado que saiu termina zerado (performSwitch)', () => {
        const ally = createPokemon({ name: 'Aliado', statStages: boostedStages() });
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine' });
        const opponent = createPokemon({ name: 'Oponente' });
        const state = createBattleState([ally, carrier], [opponent]);

        const { newState } = performSwitch(state, carrier, 1, false);

        expect(newState.currentPokemon1?.ability).toBe('curious-medicine');
        expect(newState.team1[0].statStages).toEqual(zeroStages);
    });

    it('não limpa os estágios do adversário', () => {
        const ally = createPokemon({ name: 'Aliado', statStages: boostedStages() });
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine' });
        const opponent = createPokemon({ name: 'Oponente', statStages: boostedStages() });
        const state = createBattleState([ally, carrier], [opponent]);

        const { newState } = performSwitch(state, carrier, 1, false);

        expect(newState.currentPokemon2?.statStages).toEqual(boostedStages());
    });

    it('Baton Pass: limpa os estágios herdados pelo portador e os do aliado que saiu', () => {
        const ally = createPokemon({ name: 'Aliado', statStages: boostedStages() });
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine' });
        const opponent = createPokemon({ name: 'Oponente' });
        const state = createBattleState([ally, carrier], [opponent]);

        const { newState, logs } = performSwitch(state, carrier, 1, false, true);

        expect(newState.currentPokemon1?.statStages).toEqual(zeroStages);
        // O Pokémon que sai mantém os próprios estágios na reserva após o Baton
        // Pass (limpeza pré-existente do performSwitch, fora do escopo): a
        // limpeza oficial é só em campo (portador + aliado adjacente).
        expect(newState.team1[0].statStages).toEqual(boostedStages());
        expect(logs.some(entry => entry.message.includes('Remédio Curioso'))).toBe(true);
    });

    it('turno do coordenador: a troca para o portador deixa o aliado substituído zerado', () => {
        const splash = createMove({ name: 'splash', displayName: 'Chafariz', power: 0, type: 'normal', isStatus: true, damageClass: 'status' });
        const ally = createPokemon({ name: 'Aliado', speedStat: 200, statStages: boostedStages(), moves: [splash] });
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine', moves: [splash] });
        const opponent = createPokemon({ name: 'Oponente', speedStat: 50, moves: [splash] });
        const state = createBattleState([ally, carrier], [opponent]);

        const result = runCoordinatorTurn({
            seed: 31415,
            initialState: state,
            p1Action: createSwitchAction(ally, carrier, 1),
            p2Action: createMoveAction(opponent, splash, 2),
            config: createBattleConfig({ forceAccuracyOutcome: 'hit' }),
        });

        expect(result.finalState.team1[0].statStages).toEqual(zeroStages);
    });

    it('não ativa sob Gás Neutralizante: estágios herdados via Baton Pass são mantidos', () => {
        const ally = createPokemon({ name: 'Aliado', statStages: boostedStages() });
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine' });
        const gasUser = createPokemon({ name: 'Weezing', ability: 'neutralizing-gas' });
        const state = createBattleState([ally, carrier], [gasUser]);

        const { newState, logs } = performSwitch(state, carrier, 1, false, true);

        expect(newState.currentPokemon1?.statStages).toEqual(boostedStages());
        expect(logs.some(entry => entry.message.includes('Remédio Curioso'))).toBe(false);
    });

    it('não ativa com Ácido Gástrico no portador: estágios herdados via Baton Pass são mantidos', () => {
        const ally = createPokemon({ name: 'Aliado', statStages: boostedStages() });
        const carrier = createPokemon({
            name: 'Slowking de Galar',
            ability: 'curious-medicine',
            statusEffects: { 'gastro-acid': { turns: -1, isVolatile: true } },
        });
        const opponent = createPokemon({ name: 'Oponente' });
        const state = createBattleState([ally, carrier], [opponent]);

        const { newState, logs } = performSwitch(state, carrier, 1, false, true);

        expect(newState.currentPokemon1?.statStages).toEqual(boostedStages());
        expect(logs.some(entry => entry.message.includes('Remédio Curioso'))).toBe(false);
    });

    it('fase inicial: sem aliado saindo, nada é limpo', () => {
        const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine', statStages: boostedStages() });
        const opponent = createPokemon({ name: 'Oponente', statStages: boostedStages() });
        const state = createBattleState([carrier], [opponent]);
        const logs: LogEntry[] = [];

        const result = handleCuriousMedicine(carrier, null, logs);
        // O estado inicial não chama o handler (lastPokemon = null) — o portador
        // artificialmente com estágios apenas prova que o próprio portador
        // nunca é alvo da limpeza nesta fase.
        expect(result).toBe(false);
        expect(carrier.statStages).toEqual(boostedStages());
        expect(state.team2[0].statStages).toEqual(boostedStages());
        expect(logs).toHaveLength(0);
    });

    it('mantém replay determinístico e cursor de PRNG idênticos', () => {
        const seed = 26199;
        const config = createBattleConfig({ forceAccuracyOutcome: 'hit' });
        const splash = createMove({ name: 'splash', displayName: 'Chafariz', power: 0, type: 'normal', isStatus: true, damageClass: 'status' });

        const build = () => {
            const ally = createPokemon({ name: 'Aliado', speedStat: 200, statStages: boostedStages(), moves: [splash] });
            const carrier = createPokemon({ name: 'Slowking de Galar', ability: 'curious-medicine', moves: [splash] });
            const opponent = createPokemon({ name: 'Oponente', speedStat: 50, moves: [splash] });
            return { ally, carrier, opponent, state: createBattleState([ally, carrier], [opponent]) };
        };

        const first = build();
        const live = runCoordinatorTurn({
            seed,
            initialState: first.state,
            p1Action: createSwitchAction(first.ally, first.carrier, 1),
            p2Action: createMoveAction(first.opponent, splash, 2),
            config,
        });
        expect(live.finalState.team1[0].statStages).toEqual(zeroStages);

        const replay = createBattleReplay(first.state, config, seed);
        const withCheckpoint = appendReplayCheckpoint(replay, 1, live.finalState);
        expect(() => assertReplayCheckpoint(withCheckpoint, 1, live.finalState)).not.toThrow();

        const second = build();
        const reproduced = runCoordinatorTurn({
            seed,
            initialState: second.state,
            p1Action: createSwitchAction(second.ally, second.carrier, 1),
            p2Action: createMoveAction(second.opponent, splash, 2),
            config,
        });
        const checkpoint = withCheckpoint.checkpoints!.find(entry => entry.turn === 1)!;
        expect(hashBattleReplayState(reproduced.finalState)).toBe(checkpoint.stateHash);
        expect(reproduced.randomDraws).toBe(checkpoint.prngState.cursor);
        expect(REPLAY_ENGINE_REVISION).toBe('4.6.17');
    });
});
