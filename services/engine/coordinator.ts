
import { BattleState, Action, BattleConfig, LogEntry, Pokemon } from '../../types';
import * as BattleEngine from './index';
import * as AirLock from './handlers/abilities/air_lock';
import { getSortedActions } from './actions';
import { isSamePokemonInstance, resolvePokemonTarget } from '../../utils/pokemonIdentity';
import { acquireBattleDraft, rehydrateAction, releaseBattleDraft } from './stateTransactions';
import { BattlePRNG } from '../../utils/prng';
import { resolveMegaEvolutionSpriteUrls } from '../megaProfile';

export type TurnPhase = 
  | 'start' 
  | 'before-action' 
  | 'after-action' 
  | 'switch-forced' 
  | 'faint-switch' 
  | 'turn-end' 
  | 'game-over';

export interface TurnStepResult {
  state: BattleState;
  logs: LogEntry[];
  phase: TurnPhase;
  activeActorId?: number; // Para animação de ataque
  targetId?: number;      // Para animação de dano
  actionType?: 'move' | 'switch' | 'item';
  damageDealt?: boolean;
  /**
   * Intenção de Mega Evolução desta ação, só para a animação de transformação
   * no TurnAnimator: espelha as guardas de `executeMove` (config ligada, ainda
   * não Mega/Tera, Mega do lado ainda não usada, alvos vivos) sem aplicar nada
   * — a execução continua acontecendo depois, na ordem normal do turno.
   * Metadado de apresentação do passo: não entra em hash, PRNG nem replay.
   */
  megaEvolution?: {
    playerNum: 1 | 2;
    actorId: number;
    spriteUrl: string;
    backSpriteUrl: string;
    pixelSpriteUrl: string;
  };
  switchPrompt?: {
    player: 1 | 2;
    isBatonPass?: boolean;
    canCancel: boolean;
  };
  winner?: 1 | 2 | 'draw';
}

function log(logs: LogEntry[], message: string, color: string = 'text-gray-700') {
  logs.push({ message, color });
}

export class BattleCoordinator {
  static *runTurn(
    initialState: BattleState,
    p1Action: Action | undefined,
    p2Action: Action | undefined,
    config: BattleConfig
  ): Generator<TurnStepResult, void, Action | undefined> {
    const draft = acquireBattleDraft(initialState);
    try {
      const prng = BattlePRNG.fromBattleState(draft.state);
      const turn = BattleCoordinator.runTurnDraft(draft.state, p1Action, p2Action, config, prng);
      let next = turn.next();

      while (next.done !== true) {
        const resumeAction = yield structuredClone(next.value);
        next = turn.next(resumeAction);
      }
    } finally {
      releaseBattleDraft(draft);
    }
  }

  private static *runTurnDraft(
    initialState: BattleState,
    p1Action: Action | undefined,
    p2Action: Action | undefined,
    config: BattleConfig,
    prng: BattlePRNG
  ): Generator<TurnStepResult, void, Action | undefined> {
    let state = initialState;
    const stepLogs: LogEntry[] = [];
    p1Action = p1Action ? rehydrateAction(state, p1Action) : undefined;
    p2Action = p2Action ? rehydrateAction(state, p2Action) : undefined;
    const originalActions = [p1Action, p2Action].filter((a): a is Action => !!a);

    // --- FASE 1: INÍCIO DO TURNO ---
    log(stepLogs, `--- Início do Turno ${state.turn} ---`, 'text-blue-900 font-bold bg-blue-100 p-1 rounded text-center mb-2 mt-4');
    
    // Reset de flags de turno
    [state.currentPokemon1, state.currentPokemon2].forEach(p => {
        if (p) {
            p.movedThisTurn = false;
            // Identifica qual ação pertence a este pokemon
            const action = isSamePokemonInstance(p, p1Action?.user) ? p1Action : (isSamePokemonInstance(p, p2Action?.user) ? p2Action : null);
            p.selectedMove = action?.type === 'move' ? action.data : null;
        }
    });

    yield {
      state,
      logs: [...stepLogs],
      phase: 'start'
    };
    
    // Limpa logs locais para os próximos passos
    stepLogs.length = 0;

    // --- FASE 2: ORDENAÇÃO E EXECUÇÃO DE AÇÕES ---
    originalActions.forEach(a => {
        if (a.tieBreaker === undefined) a.tieBreaker = prng.next();
    });
    let pendingActions = [...originalActions];

    // Loop de execução (respeitando Speed dinâmico)
    while (pendingActions.length > 0 && state.isBattleInProgress) {
        // Golpes de quem desmaiou ou já saiu do campo não podem continuar na fila.
        pendingActions = pendingActions.filter(act => {
            if (act.user.isFainted && act.type !== 'item') return false;
            if (act.type !== 'move') return true;
            const active = act.playerNum === 1 ? state.currentPokemon1 : state.currentPokemon2;
            return isSamePokemonInstance(active, act.user);
        });
        
        if (pendingActions.length === 0) break;

        // Reordena baseado na velocidade atual (dynamic speed tiers)
        const sortedPending = getSortedActions(pendingActions, state, prng);
        const currentAction = sortedPending[0];
        
        // Remove da fila
        pendingActions = pendingActions.filter(a => a !== currentAction);

        // --- SUB-FASE: PREPARAÇÃO VISUAL (Animação de Ataque) ---
        if (currentAction.type === 'move') {
             const megaUser = currentAction.playerNum === 1 ? state.currentPokemon1 : state.currentPokemon2;
             const megaTarget = currentAction.playerNum === 1 ? state.currentPokemon2 : state.currentPokemon1;
             const megaUsed = currentAction.playerNum === 1 ? state.p1MegaUsed : state.p2MegaUsed;
             const willMegaEvolve = !!currentAction.shouldMegaEvolve
                 && config.megaEvolutionEnabled
                 && !!megaUser
                 && !megaUser.isMega
                 && !megaUser.isTerastallized
                 && !megaUser.isFainted
                 && !megaUsed
                 && !!megaTarget
                 && !megaTarget.isFainted;
             yield {
                 state,
                 logs: [],
                 phase: 'before-action',
                 activeActorId: currentAction.user.id,
                 actionType: 'move',
                 ...(willMegaEvolve && megaUser ? {
                     megaEvolution: {
                         playerNum: currentAction.playerNum,
                         actorId: currentAction.user.id,
                         ...resolveMegaEvolutionSpriteUrls(megaUser),
                     },
                 } : {}),
             };
        }

        // --- SUB-FASE: EXECUÇÃO ---
        let executionLogs: LogEntry[] = [];
        let moveDidDamage = false;
        let switchRequested = false;
        let defenderSwitchRequested = false;
        let isBatonPass = false;
        let targetId: number | undefined;

        if (currentAction.type === 'switch') {
            const res = BattleEngine.performSwitch(
                state, 
                currentAction.data, 
                currentAction.playerNum, 
                config.weatherEnabled,
                false,
                prng
            );
            state = res.newState;
            executionLogs = res.logs;
        } 
        else if (currentAction.type === 'item') {
            const team = currentAction.playerNum === 1 ? state.team1 : state.team2;
            const target = resolvePokemonTarget(
                team,
                currentAction.data.targetInstanceId,
                currentAction.data.targetId
            );
            
            if (target) {
                const actionType = currentAction.data.isGive ? 'give' : 'use';
                const res = BattleEngine.executeItemAction(
                    state, 
                    currentAction.user, 
                    target, 
                    currentAction.data.itemId, 
                    actionType, 
                    executionLogs, 
                    currentAction.playerNum,
                    currentAction.data.moveName
                );
                state = res.newState;
            }
        } 
        else if (currentAction.type === 'move') {
            const target = currentAction.playerNum === 1 ? state.currentPokemon2 : state.currentPokemon1;
            
            if (target && !target.isFainted) {
                targetId = target.id;
                // Ação oposta para referência (Sucker Punch, etc)
                const defenderAction = originalActions.find(a => a.playerNum !== currentAction.playerNum);
                
                const res = BattleEngine.executeMove(
                    state, 
                    currentAction.user, 
                    target, 
                    currentAction.data, 
                    config, 
                    defenderAction, 
                    false, 
                    currentAction.shouldTerastallize,
                    false, // isSleepTalkTriggered
                    currentAction.shouldMegaEvolve, // shouldMegaEvolve
                    prng
                );

                state = res.newState;
                executionLogs = res.logs;
                // --- CORREÇÃO DE ANIMAÇÃO DE DANO PREMATURO ---
                // Agora confiamos na flag explícita da engine em vez de heurística
                moveDidDamage = !!res.damageDealt;
                
                const activeAttacker = currentAction.playerNum === 1 ? state.currentPokemon1 : state.currentPokemon2;
                const activeDefender = currentAction.playerNum === 1 ? state.currentPokemon2 : state.currentPokemon1;
                switchRequested = !!res.switchRequested && !res.fainted && isSamePokemonInstance(activeAttacker, currentAction.user);
                defenderSwitchRequested = !!res.defenderSwitchRequested && !res.fainted && isSamePokemonInstance(activeDefender, target);
                isBatonPass = !!res.isBatonPass;
                
                currentAction.user.movedThisTurn = true;
            }
        }

        // --- SUB-FASE: RESULTADO DA AÇÃO ---
        yield {
            state,
            logs: executionLogs,
            phase: 'after-action',
            activeActorId: currentAction.user.id,
            targetId: targetId,
            damageDealt: moveDidDamage,
            actionType: currentAction.type
        };

        // --- SUB-FASE: CHECAGEM DE TROCA FORÇADA (Mid-Turn) ---
        let forcedSwitch: { player: 1 | 2; user: Pokemon; isBatonPass?: boolean } | undefined;
        if (switchRequested) {
            const team = currentAction.playerNum === 1 ? state.team1 : state.team2;
            if (team.some(p => !p.isFainted && p !== currentAction.user)) {
                forcedSwitch = { player: currentAction.playerNum, user: currentAction.user, isBatonPass };
            }
        }

        if (!forcedSwitch && defenderSwitchRequested) {
            const defenderNum = currentAction.playerNum === 1 ? 2 : 1;
            const defTeam = defenderNum === 1 ? state.team1 : state.team2;
            const defActive = defenderNum === 1 ? state.currentPokemon1 : state.currentPokemon2;
            if (defActive && defTeam.some(p => !p.isFainted && p !== defActive)) {
                forcedSwitch = { player: defenderNum, user: defActive };
            }
        }

        if (forcedSwitch) {
            const forcedSwitchAction = yield {
                state,
                logs: [],
                phase: 'switch-forced',
                switchPrompt: {
                    player: forcedSwitch.player,
                    isBatonPass: forcedSwitch.isBatonPass,
                    canCancel: false
                }
            };
            const draftForcedSwitchAction = forcedSwitchAction
                ? rehydrateAction(state, forcedSwitchAction)
                : undefined;
            if (draftForcedSwitchAction?.type === 'switch' && draftForcedSwitchAction.playerNum === forcedSwitch.player) {
                const res = BattleEngine.performSwitch(
                    state,
                    draftForcedSwitchAction.data,
                    forcedSwitch.player,
                    config.weatherEnabled,
                    forcedSwitch.isBatonPass,
                    prng
                );
                state = res.newState;
                yield {
                    state,
                    logs: res.logs,
                    phase: 'after-action',
                    activeActorId: forcedSwitch.user.id,
                    actionType: 'switch'
                };
                // A escolha retoma a fila já ordenada deste mesmo turno, sem novo start.
                continue;
            }
            return;
        }

        // Se alguém desmaiou no meio do turno, o loop para para processar a troca
        if (state.currentPokemon1?.isFainted || state.currentPokemon2?.isFainted) {
            break;
        }
    }

    // --- FASE 3: FIM DO TURNO (Efeitos Residuais) ---
    // Só executa se ninguém estiver "preso" em uma troca forçada pendente (já tratado nos returns acima)
    const endLogs: LogEntry[] = [];
    // NOTA: O log de Fim de Turno foi removido para melhorar a fluidez visual. 
    // Os efeitos residuais (clima, status) aparecerão logo após o último golpe, 
    // e o separador será o "Início do Turno X" seguinte.

    const endRes = BattleEngine.processTurnEnd(state, config, prng);
    state = endRes.newState;

    // Combina logs de separador + logs de efeitos
    const finalEndLogs = [...endLogs, ...endRes.logs];

    yield {
        state,
        logs: finalEndLogs,
        phase: 'turn-end'
    };

    // --- FASE 4: VERIFICAÇÃO DE VITÓRIA E DESMAIOS ---
    const winner = this.checkWinner(state);
    if (winner) {
        yield {
            state: { ...state, winner, isBattleInProgress: false, waitingForAction: false },
            logs: [],
            phase: 'game-over',
            winner
        };
        return;
    }

    // Verifica se alguém precisa trocar (Desmaio pós-turno ou mid-turn)
    if (state.currentPokemon1?.isFainted || state.currentPokemon2?.isFainted) {
        yield {
            state,
            logs: [],
            phase: 'faint-switch'
        };
    }
  }

  private static checkWinner(state: BattleState): 1 | 2 | 'draw' | undefined {
      const p1Defeated = state.team1.every(p => p.isFainted);
      const p2Defeated = state.team2.every(p => p.isFainted);

      if (p1Defeated && p2Defeated) return 'draw';
      if (p2Defeated) return 1;
      if (p1Defeated) return 2;
      return undefined;
  }
}
