
import { BattleState, Pokemon, LogEntry } from '../../types';
import * as Effects from '../effectHandlers';
import { log } from './utils';
import * as NaturalCure from './handlers/abilities/natural_cure';
import * as Forecast from './handlers/abilities/forecast';
import * as ZeroToHero from './handlers/abilities/zero_to_hero';
import * as JawLock from './handlers/moves/jawLock';
import * as Illusion from './handlers/abilities/illusion';
import * as Hazards from './handlers/hazards';
import { acquireBattleDraft, rehydratePokemon, releaseBattleDraft } from './stateTransactions';
import { syncBattleFaintCounts } from './handlers/moves/lastRespects';
import { BattlePRNG } from '../../utils/prng';

export function performSwitch(
  currentState: BattleState,
  requestedPokemon: Pokemon,
  playerNum: 1 | 2,
  weatherEnabled: boolean,
  isBatonPass: boolean = false, // Novo parâmetro
  prng?: BattlePRNG
): { newState: BattleState, logs: LogEntry[] } {
  const draft = acquireBattleDraft(currentState);
  try {
    syncBattleFaintCounts(draft.state);
    const random = prng ? prng.attachTo(draft.state) : BattlePRNG.fromBattleState(draft.state);
    const newPokemon = rehydratePokemon(draft.state, requestedPokemon, playerNum);
    const result = performSwitchDraft(draft.state, newPokemon, playerNum, weatherEnabled, isBatonPass, random);
    // Hazards/habilidades de entrada podem desmaiar o recém-chegado.
    syncBattleFaintCounts(result.newState);
    return result;
  } finally {
    releaseBattleDraft(draft);
  }
}

function performSwitchDraft(
  currentState: BattleState,
  newPokemon: Pokemon,
  playerNum: 1 | 2,
  weatherEnabled: boolean,
  isBatonPass: boolean,
  prng: BattlePRNG
): { newState: BattleState, logs: LogEntry[] } {
  const logs: LogEntry[] = [];
  const state = currentState;
  
  const oldPokemon = playerNum === 1 ? state.currentPokemon1 : state.currentPokemon2;
  let lastPokemonSnapshot: Pokemon | null = null;
  
  if (oldPokemon) {
      // Ilusão acaba ao sair de campo: restaura a identidade real na reserva
      // antes de qualquer efeito de saída ou de uma futura reentrada.
      Illusion.breakIllusion(oldPokemon, logs, { silent: true });

      // Trava de Mandíbula acabou para o parceiro: ninguém continua preso sozinho.
      // A limpeza usa o `sourceId` guardado pelo handler; o `cant-escape` do Pokémon que
      // sai é volátil e ainda será removido pela limpeza padrão abaixo.
      JawLock.clearJawLockPartner(state, oldPokemon, logs);

      // Captura um instantâneo do Pokémon antes de resetar os status temporários
      lastPokemonSnapshot = {
          ...oldPokemon,
          statStages: { ...oldPokemon.statStages }
      };

    // Gatilho Do Zero ao Herói ao sair
    ZeroToHero.handleSwitchOut(oldPokemon, logs);

    // LÓGICA DE TRANSFERÊNCIA DE EFEITOS DE CAMPO (SLOT-BASED)
    // O Desejo só passa para o substituto. Desejo Fatal / Visão do Futuro NÃO
    // são mais `statusEffects` do Pokémon: vivem no estado por posição
    // (p1/p2PendingDelayedAttack) e ficam no campo independentemente da troca
    // — quem entrou na posição apanha, e nada acompanha quem sai.
    if (oldPokemon.statusEffects['wish']) {
        newPokemon.statusEffects['wish'] = { ...oldPokemon.statusEffects['wish'] };
        delete oldPokemon.statusEffects['wish'];
    }
    // Resíduo de saves/replays antigos: nunca deixar o marcador cru no Pokémon.
    delete oldPokemon.statusEffects['doom-desire'];
    delete oldPokemon.statusEffects['future-sight'];
    delete newPokemon.statusEffects['doom-desire'];
    delete newPokemon.statusEffects['future-sight'];

    // Dança Lunar (Lunar Dance): o usuário desmaiou para curar o substituto
    // por completo — HP e PP restaurados e condições de status removidas.
    if (oldPokemon.statusEffects['lunar-dance']) {
        newPokemon.hp = newPokemon.maxHP;
        for (const move of newPokemon.moves ?? []) {
            move.uses = move.maxUses;
            move.pp = move.maxUses;
        }
        for (const status of ['burn', 'poison', 'toxic', 'paralysis', 'sleep', 'freeze']) {
            delete newPokemon.statusEffects[status];
        }
        delete oldPokemon.statusEffects['lunar-dance'];
        log(logs, `${newPokemon.name} foi totalmente curado pela Dança Lunar!`, 'text-green-600 font-bold italic');
    }

    // LÓGICA DE BATON PASS vs TROCA NORMAL
    if (isBatonPass) {
        // Herda Stat Stages
        newPokemon.statStages = { ...oldPokemon.statStages };
        
        // Herda Status Voláteis Específicos
        const inheritableStatus = [
            'substitute', 'confusion', 'leech-seed', 'focus-energy', 
            'curse', 'ingrain', 'aqua-ring', 'magnet-rise', 
            'gastro-acid', 'power-trick', 'heal-block', 'embargo',
            'perish-song'
        ];

        Object.keys(oldPokemon.statusEffects).forEach(status => {
            const effect = oldPokemon.statusEffects[status];
            if (effect.batonPassable || inheritableStatus.includes(status)) {
                newPokemon.statusEffects[status] = { ...effect };
            }
        });

        log(logs, `${oldPokemon.name} passou seus atributos para ${newPokemon.name}!`, 'text-blue-600 font-bold');

    } else {
        // Reset padrão (Troca normal)
        oldPokemon.statStages = { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 };
    }
    
    // Reseta estados temporários de combate (Baton Pass não passa tudo, ex: infatuation, protect counter)
    oldPokemon.isFlinched = false;
    oldPokemon.turnsActive = 0;
    oldPokemon.chargingMove = null;
    oldPokemon.mustRecharge = false;
    oldPokemon.lockedMove = null;
    // Desativação (Disable) não passa pela troca, nem por Baton Pass: os contadores
    // pertencem ao Pokémon que sai e precisam ser limpos para não voltarem com ele.
    delete oldPokemon.disabledMoves;
    oldPokemon.protectCounter = 0; // Reset ao sair
    oldPokemon.movesUsed = []; 
    oldPokemon.lastMoveUsed = null;
    
    // Limpeza de Status (Mesmo com Baton Pass, os que não foram copiados devem ser limpos do antigo)
    // No caso do Baton Pass, copiamos PARA o novo. O antigo pode ser limpo normalmente pois vai pra reserva.
    
    // Reset de Toxic Counter do antigo
    if (oldPokemon.statusEffects.toxic) {
        oldPokemon.statusEffects.toxic.turns = 0;
    }

    // Limpeza de Voláteis do ANTIGO
    const persistentEffects = [
        'burn', 'poison', 'toxic', 'paralysis', 'sleep', 'freeze', 
        'disguise-busted', 'zero-to-hero-activated', 'zero-to-hero-transformed'
    ];
    Object.keys(oldPokemon.statusEffects).forEach(status => {
        const effect = oldPokemon.statusEffects[status];
        if (effect.isVolatile || !persistentEffects.includes(status)) {
            delete oldPokemon.statusEffects[status];
        }
    });

    // Gatilho modular de habilidades ao sair (Switch Out)
    NaturalCure.handleNaturalCure(oldPokemon, logs);

    // Castform (Previsão): fora de campo volta sempre à forma base Normal.
    // A reentrada já chama handleForecast via handleEntryAbilities, então
    // voltar sob sol/chuva/neve entra direto na forma do clima.
    Forecast.resetCastformForm(oldPokemon, logs);

    if (oldPokemon.ability === 'regenerator' && !oldPokemon.isFainted) {
       const heal = Math.floor(oldPokemon.maxHP / 3);
       oldPokemon.hp = Math.min(oldPokemon.maxHP, oldPokemon.hp + heal);
       log(logs, `${oldPokemon.name} recuperou vida ao sair (Regenerador)!`, 'text-green-500');
    }
  }

  if (playerNum === 1) state.currentPokemon1 = newPokemon;
  else state.currentPokemon2 = newPokemon;

  log(logs, `${playerNum === 1 ? 'Jogador' : 'Oponente'} trocou para ${newPokemon.name}!`, playerNum === 1 ? 'text-green-700' : 'text-red-700');

  // HAZARDS CHECK
  const sideHazards = playerNum === 1 ? state.p1Hazards : state.p2Hazards;
  Hazards.checkEntryHazards(newPokemon, sideHazards, logs, state);

  if (!newPokemon.isFainted) {
      const opponent = playerNum === 1 ? state.currentPokemon2 : state.currentPokemon1;
      
      const effectRes = Effects.handleEntryAbilities(newPokemon, opponent, weatherEnabled, logs, state, lastPokemonSnapshot, prng);

      Effects.applyEntryWeather(state, effectRes.weather, weatherEnabled, newPokemon.heldItem);
  }

  return { newState: state, logs };
}
