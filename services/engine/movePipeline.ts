
import { BattleState, Pokemon, Move, BattleConfig, LogEntry, Action } from '../../types';
import { calculateTypeEffectiveness, calculateHitChance, isContactMove } from '../battleUtils';
import { log } from './utils';
import {
    logCriticalHit,
    logDirectDamage,
    logFaint,
    logMiss,
    logMultiHitDamage,
    logMultiHitTotal,
} from '../../utils/battleLogEvents';
import { BATTLE_MESSAGES } from '../../data/battleMessages';
import { RECHARGE_MOVES, SOUND_MOVES } from '../../data/moves';

import * as DamageUtils from './handlers/damageUtils';
import * as MoveEffects from './handlers/moveEffects';
import * as MagicReflection from './handlers/magicReflection';
import * as Effects from '../effectHandlers';

import * as AbilityStatus from './handlers/abilities/status';
import * as CriticalAbility from './handlers/abilities/critical';
import * as SkillLink from './handlers/abilities/skill_link';
import * as Merciless from './handlers/abilities/merciless';
import * as Sturdy from './handlers/abilities/sturdy';
import * as Electromorphosis from './handlers/abilities/electromorphosis';
import * as Dancer from './handlers/abilities/dancer';
import * as Klutz from './handlers/abilities/klutz';
import * as Illusion from './handlers/abilities/illusion';
import * as AirLock from './handlers/abilities/air_lock';
import * as Dazzling from './handlers/abilities/dazzling';
import * as MyceliumMight from './handlers/abilities/mycelium_might';
import * as MoldBreaker from './handlers/abilities/mold_breaker';
import * as GoodAsGold from './handlers/abilities/good_as_gold';
import * as WonderSkin from './handlers/abilities/wonder_skin';
import * as Magician from './handlers/abilities/magician';
import * as ToxicChain from './handlers/abilities/toxic_chain';
import * as Berserk from './handlers/abilities/berserk';
import * as Refrigerate from './handlers/abilities/refrigerate';
import * as Pixilate from './handlers/abilities/pixilate';
import * as LiquidVoice from './handlers/abilities/liquid_voice';
import * as Normalize from './handlers/abilities/normalize';
import * as NeutralizingGas from './handlers/abilities/neutralizing_gas';
import * as HungerSwitch from './handlers/abilities/hunger_switch';
import * as WonderGuard from './handlers/abilities/wonder_guard';
import * as GulpMissile from './handlers/abilities/gulp_missile';
import * as UnseenFist from './handlers/abilities/unseen_fist';
import * as Infiltrator from './handlers/abilities/infiltrator';
import * as FuryCutter from './handlers/moves/furyCutter';
import * as EchoedVoice from './handlers/moves/echoedVoice';
import * as HiddenPower from './handlers/moves/hiddenPower';
import * as WeatherBall from './handlers/moves/weatherBall';
import * as TerrainPulse from './handlers/moves/terrainPulse';
import * as FrostBreath from './handlers/moves/frostBreath';
import * as Rollout from './handlers/moves/rollout';
import * as HyperDrill from './handlers/moves/hyperDrill';
import * as ScreenBreak from './handlers/moves/screenBreak';
import * as RedCard from './handlers/items/redCard';
import * as EjectButton from './handlers/items/ejectButton';
import * as FocusSash from './handlers/items/focusSash';
import * as WeaknessPolicy from './handlers/items/weaknessPolicy';
import * as AirBalloon from './handlers/items/airBalloon';
import * as SafetyGoggles from './handlers/items/safetyGoggles';
import * as FalseSwipe from './handlers/moves/falseSwipe';
import * as SupercellSlam from './handlers/moves/supercellSlam';
import * as Endure from './handlers/moves/endure';
import * as SilkTrap from './handlers/moves/silkTrap';
import * as TeraBlast from './handlers/moves/teraBlast';
import * as TeraStarstorm from './handlers/moves/teraStarstorm';
import * as NaturalGift from './handlers/moves/naturalGift';
import * as MoongeistBeam from './handlers/moves/moongeistBeam';
import * as TechnoBlast from './handlers/moves/technoBlast';
import * as MultiAttack from './handlers/moves/multiAttack';
import * as RevelationDance from './handlers/moves/revelationDance';
import * as SpikyShield from './handlers/moves/spikyShield';
import * as MindBlown from './handlers/moves/mindBlown';
import * as SteelBeam from './handlers/moves/steelBeam';
import * as Chloroblast from './handlers/moves/chloroblast';
import * as GaleWings from './handlers/abilities/gale_wings';
import * as Prankster from './handlers/abilities/prankster';
import * as GrassyGlide from './handlers/moves/grassyGlide';
import AudioManager from '../audio/AudioManager';
import { BattlePRNG } from '../../utils/prng';

export interface MovePipelineContext {
    state: BattleState;
    attacker: Pokemon;
    defender: Pokemon;
    move: Move;
    config: BattleConfig;
    logs: LogEntry[];
    defenderAction?: Action;
    prng: BattlePRNG;
    // Calculated Properties
    effectiveType: string;
    isGasActive: boolean;
    isWeatherSuppressed: boolean;
    effectiveWeather: string;
    ignoresAbilities: boolean;
    // Output Flags
    damageDealt: boolean;
    switchRequested: boolean;
    defenderSwitchRequested: boolean;
    isBatonPass: boolean;
    fainted: boolean;
}

export function initializeContext(
    state: BattleState,
    attacker: Pokemon,
    defender: Pokemon,
    move: Move,
    config: BattleConfig,
    logs: LogEntry[],
    defenderAction?: Action,
    prng?: BattlePRNG
): MovePipelineContext {
    const random = prng ? prng.attachTo(state) : BattlePRNG.fromBattleState(state);
    const isWeatherSuppressed = AirLock.isWeatherSuppressed(state);
    const effectiveWeather = isWeatherSuppressed ? 'none' : state.weather;
    const isGasActive = NeutralizingGas.isGasActive(state);
    
    // Initial ignoresAbilities check (can be updated later by Moongeist Beam etc)
    const ignoresAbilities = MoldBreaker.suppressesAbilities(attacker.ability) || 
                             MyceliumMight.shouldIgnoreAbilities(attacker, move);

    return {
        state, attacker, defender, move, config, logs, defenderAction, prng: random,
        effectiveType: move.type,
        isGasActive,
        isWeatherSuppressed,
        effectiveWeather,
        ignoresAbilities,
        damageDealt: false,
        switchRequested: false,
        defenderSwitchRequested: false,
        isBatonPass: false,
        fainted: false
    };
}

export function checkAccuracyStep(ctx: MovePipelineContext): boolean {
    const { move, attacker, defender, effectiveWeather, state, logs, config } = ctx;

    // Expectimax Override
    if (config.forceAccuracyOutcome === 'hit') return false;
    if (config.forceAccuracyOutcome === 'miss') {
        logMiss(logs, attacker);
        attacker.lastMoveFailed = true;
        if (move.name === 'fury-cutter') FuryCutter.resetStreak(attacker);
        if (move.name === 'echoed-voice') EchoedVoice.resetStreak(attacker);
        if (move.name === 'rollout') Rollout.resetRollout(attacker);
        return true;
    }

    const baseHitChance = calculateHitChance(move, attacker, defender, effectiveWeather, state.gravity);

    // Pele Milagrosa (Wonder Skin): golpes de status direcionados ao portador caem para 50% de
    // precisão efetiva. A regra vive no handler; aqui só resolvemos alvo e supressões.
    const wonderSkinSuppressed = !NeutralizingGas.canAbilityTrigger(defender, state);
    const hitChance = WonderSkin.modifyAccuracy(
        baseHitChance,
        move,
        defender,
        ctx.ignoresAbilities || wonderSkinSuppressed,
        targetsOpponent(attacker, move),
    );

    if (hitChance !== '∞' && ctx.prng.next() * 100 > (hitChance as number)) {
        logMiss(logs, attacker);
        
        attacker.lastMoveFailed = true;

        if (move.name === 'fury-cutter') FuryCutter.resetStreak(attacker);
        if (move.name === 'echoed-voice') EchoedVoice.resetStreak(attacker);
        if (move.name === 'rollout') Rollout.resetRollout(attacker);

        if (move.name === 'high-jump-kick' || move.name === 'jump-kick' || move.name === 'supercell-slam') {
            SupercellSlam.handleCrashDamage(attacker, logs, state);
            if (attacker.hp === 0) attacker.isFainted = true;
        }
        
        if (move.name === 'mind-blown') {
            MindBlown.handleMindBlownRecoil(attacker, logs, state);
            if (attacker.hp === 0) attacker.isFainted = true;
        }

        if (move.name === 'steel-beam') {
            SteelBeam.handleSteelBeamRecoil(attacker, logs, state);
            if (attacker.hp === 0) attacker.isFainted = true;
        }

        if (move.name === 'chloroblast') {
            Chloroblast.handleChloroblastRecoil(attacker, logs, state);
            if (attacker.hp === 0) attacker.isFainted = true;
        }
        
        // Return TRUE to abort pipeline (missed)
        return true; 
    }

    return false; // Proceed
}

export function resolveEffectiveType(ctx: MovePipelineContext): MovePipelineContext {
    const { attacker, move, state, effectiveWeather, isGasActive } = ctx;
    
    // Updates base ignore abilities if moved dependent (Moongeist Beam)
    if (MoongeistBeam.ignoresAbilities(move)) {
        ctx.ignoresAbilities = true;
    }

    const baseMoveType = HungerSwitch.getAuraWheelType(attacker, move);
    let effectiveMoveType = baseMoveType;

    if (move.name === 'tera-blast') {
        effectiveMoveType = TeraBlast.getTeraBlastType(attacker);
    }

    if (move.name === 'tera-starstorm') {
        effectiveMoveType = TeraStarstorm.getTeraStarstormType(attacker);
    }
    
    effectiveMoveType = HiddenPower.getEffectiveType(attacker, { ...move, type: effectiveMoveType });

    if (move.name === 'weather-ball') {
        effectiveMoveType = WeatherBall.getEffectiveType(effectiveWeather);
    }

    if (move.name === 'terrain-pulse') {
        effectiveMoveType = TerrainPulse.getEffectiveType(attacker, state.terrain);
    }

    if (move.name === 'revelation-dance') {
        effectiveMoveType = RevelationDance.getEffectiveType(attacker);
    }

    if (move.name === 'multi-attack') {
        effectiveMoveType = MultiAttack.getEffectiveType(attacker);
    }

    if (move.name === 'techno-blast') {
        effectiveMoveType = TechnoBlast.getEffectiveType(attacker);
    }

    if (move.name === 'natural-gift') {
        const consumed = attacker.consumedItem;
        if (consumed) {
            const config = NaturalGift.getNaturalGiftConfig(consumed);
            if (config) {
                effectiveMoveType = config.type;
            }
        }
    }

    if (!isGasActive) {
        effectiveMoveType = LiquidVoice.getModifiedType(attacker, { ...move, type: effectiveMoveType });
        effectiveMoveType = Normalize.getEffectiveMoveType(attacker, { ...move, type: effectiveMoveType }); 
        effectiveMoveType = Refrigerate.getEffectiveMoveType(attacker, { ...move, type: effectiveMoveType });
        effectiveMoveType = Pixilate.getEffectiveMoveType(attacker, { ...move, type: effectiveMoveType });
    }

    // Eletrificar (Electrify) - Tem prioridade sobre as habilidades de mudança de tipo
    if (attacker.statusEffects['electrify']) {
        effectiveMoveType = 'electric';
    }

    // Plasma Fists - Normal moves become Electric
    if (attacker.statusEffects['plasma-fists'] && effectiveMoveType === 'normal') {
        effectiveMoveType = 'electric';
    }

    ctx.effectiveType = effectiveMoveType;
    return ctx;
}

export function preExecutionStep(ctx: MovePipelineContext): void {
    const { move, attacker, defender, state, logs } = ctx;

    if (RECHARGE_MOVES.includes(move.name)) attacker.mustRecharge = true;

    if (['brick-break', 'psychic-fangs', 'raging-bull'].includes(move.name)) {
        ScreenBreak.handleScreenBreak(state, defender, logs);
    }
}

function targetsOpponent(attacker: Pokemon, move: Move): boolean {
    const opponentTargetMoves = [
        'sand-attack', 'baby-doll-eyes', 'attract', 'swagger', 'flatter', 'yawn', 'taunt', 'torment',
        'encore', 'disable', 'roar', 'whirlwind', 'telekinesis', 'strength-sap', 'heal-block',
        'trick', 'switcheroo', 'pain-split', 'skill-swap', 'entrainment', 'simple-beam', 'worry-seed',
        'role-play', 'gastro-acid', 'transform', 'leech-seed', 'embargo', 'spite', 'nightmare',
        'tickle', 'noble-roar', 'play-nice', 'tearful-look', 'confide', 'sweet-scent', 'charm',
        'captivate', 'eerie-impulse', 'feather-dance', 'flash', 'after-you', 'quash', 'toxic-thread',
        'bestow', 'corrosive-gas', 'guard-split', 'guard-swap', 'power-swap', 'venom-drench',
        'reflect-type', 'speed-swap', 'trick-or-treat', 'ion-deluge',
        'spider-web', 'miracle-eye'
    ];
    
    if (opponentTargetMoves.includes(move.name)) return true;

    // Curse só mira o adversário quando usado por um Pokémon do tipo Fantasma.
    if (move.name === 'curse') {
        const isGhost = attacker.isTerastallized ? attacker.teraType === 'ghost' : attacker.types.includes('ghost');
        if (isGhost) return true;
    }
    
    if (move.effect) {
        if (move.effect.status.includes('-down')) return true;
        if (['paralysis', 'burn', 'poison', 'bad-poison', 'sleep', 'freeze', 'confusion', 'toxic'].includes(move.effect.status)) return true;
    }
    
    return false;
}

export function executeStatusMoveStep(ctx: MovePipelineContext): void {
    const { state, attacker, defender, move, logs, effectiveType } = ctx;

    // --- VALE OURO (GOOD AS GOLD) ---
    // Imunidade a golpes de status usados por outros Pokémon que tenham o portador como alvo.
    // Movimentos de campo/lado do campo (hazards, telas, Tailwind) não miram o Pokémon e
    // continuam valendo. Mold Breaker/Teravolt/Turboblaze não contornam esta imunidade
    // (regra oficial); Gás Neutralizante e Ácido Gástrico suprimem a habilidade.
    if (
        targetsOpponent(attacker, move)
        && GoodAsGold.isImmuneToStatusMove(defender, move, NeutralizingGas.isGasActive(state))
    ) {
        log(logs, BATTLE_MESSAGES.GOOD_AS_GOLD_IMMUNE(defender.name), 'text-yellow-600 font-bold italic');
        attacker.lastMoveFailed = true;
        return;
    }

    // --- ÓCULOS DE PROTEÇÃO (SAFETY GOGGLES) ---
    // Imunidade a movimentos de pó/esporo. É item, não habilidade: Mold Breaker não a ignora.
    if (SafetyGoggles.isImmuneToPowderMove(defender, move, state)) {
        log(logs, `${defender.name} está imune ao pó graças aos seus Óculos de Proteção!`, 'text-blue-500 italic font-bold');
        attacker.lastMoveFailed = true;
        return;
    }

    // Quick Guard Check (Moves with priority)
    if (defender.statusEffects['quick-guard']) {
        let p = move.priority || 0;
        if (!NeutralizingGas.isGasActive(state)) {
            p += GaleWings.getPriorityBoost(attacker, move);
            p += Prankster.getPriorityBoost(attacker, move);
            if (move.name === 'grassy-glide') p += GrassyGlide.getPriorityBoost(attacker, state);
        }

        if (p > 0 && !Infiltrator.canInfiltrate(attacker, state) && !['feint', 'phantom-force', 'shadow-force', 'hyperspace-hole', 'hyperspace-fury'].includes(move.name)) {
             log(logs, `A Guarda Rápida de ${defender.name} protegeu-o!`, 'text-blue-500 italic font-bold');
             attacker.lastMoveFailed = true;
             return;
        }
    }

    // Crafty Shield Check
    if (defender.statusEffects['crafty-shield'] && !Infiltrator.canInfiltrate(attacker, state)) {
        log(logs, `O Escudo Astuto de ${defender.name} protegeu-o!`, 'text-pink-500 italic');
        attacker.lastMoveFailed = true;
        return;
    }

    // Substitute Check
    if (defender.statusEffects['substitute']) {
        const isSoundMove = SOUND_MOVES.includes(move.name);
        const bypassesSubstitute = Infiltrator.canInfiltrate(attacker, state) || isSoundMove;
        
        const isOpponentTarget = targetsOpponent(attacker, move);
        
        if (!bypassesSubstitute && isOpponentTarget) {
            log(logs, `O Substitute protegeu ${defender.name} do efeito!`, 'text-gray-500 italic text-[10px]');
            attacker.lastMoveFailed = true;
            return;
        }
    }

    // --- MAGIC REFLECTION CHECK ---
    const ignoresAbilities = ['mold-breaker', 'teravolt', 'turboblaze'].includes(attacker.ability);
    if (MagicReflection.handleMagicReflection(attacker, defender, move, logs, ignoresAbilities)) {
        // Reflected! Execute move with swapped roles
        // Note: We use move.type (base type) to avoid applying attacker's type-changing abilities to the reflected move.
        // Ideally we would recalculate type for defender, but for now base type is safer than attacker's modified type.
        const reflectedRes = MoveEffects.handleStatusMove(state, defender, attacker, { ...move, type: move.type }, logs, ctx.prng);
        
        if (reflectedRes.switchRequested) ctx.defenderSwitchRequested = true;
        if (reflectedRes.defenderSwitchRequested) ctx.switchRequested = true;
        
        attacker.lastMoveFailed = false;
        return;
    }
    // ------------------------------

    const statusRes = MoveEffects.handleStatusMove(state, attacker, defender, { ...move, type: effectiveType }, logs, ctx.prng);
    
    const lastLog = logs[logs.length - 1]?.message || "";
    if (lastLog.includes("Não afetou") || lastLog.includes("Imune") || lastLog.includes("refletiu")) {
        attacker.lastMoveFailed = true;
    } else {
        attacker.lastMoveFailed = false;
    }

    if (statusRes.defenderSwitchRequested) ctx.defenderSwitchRequested = true;
    
    const team = attacker === state.currentPokemon1 ? state.team1 : state.team2;
    if (MoveEffects.checkSelfSwitch(attacker, move, team, logs) || statusRes.switchRequested) {
        ctx.switchRequested = true;
        ctx.isBatonPass = statusRes.isBatonPass || false;
    }

    Effects.checkSchooling(attacker, logs);
    Effects.checkShieldsDown(attacker, logs);
}

export function executeDamageMoveStep(ctx: MovePipelineContext): void {
    const { state, attacker, defender, move, logs, effectiveType, effectiveWeather, isGasActive, ignoresAbilities, defenderAction } = ctx;
    const attackerItemsSuppressed = Klutz.isItemSuppressed(attacker, state);
    
    HyperDrill.handleProtectionBreak(attacker, defender, move, logs);

    const protectStatuses = ['protect', 'detect', 'spiky-shield', 'kings-shield', 'baneful-bunker', 'obstruct', 'silk-trap', 'burning-bulwark', 'quick-guard', 'mat-block'];
    const isProtected = protectStatuses.some(s => defender.statusEffects[s]);

    if (isProtected) {
        // Verifica se Quick Guard bloqueia este movimento específico
        if (defender.statusEffects['quick-guard']) {
            let p = move.priority || 0;
            // Recalcula boost de prioridade para verificar Quick Guard
            if (!isGasActive) {
                p += GaleWings.getPriorityBoost(attacker, move);
                p += Prankster.getPriorityBoost(attacker, move);
                if (move.name === 'grassy-glide') p += GrassyGlide.getPriorityBoost(attacker, state);
            }
            
            // Se prioridade <= 0, Quick Guard não protege (a menos que outro protect esteja ativo)
            if (p <= 0 && !protectStatuses.filter(s => s !== 'quick-guard').some(s => defender.statusEffects[s])) {
                // Passa direto (Quick Guard ignora ataques sem prioridade)
            } else if (p > 0) {
                 // Bloqueado por Quick Guard
                 if (!UnseenFist.canBypassProtection(attacker, move)) {
                     log(logs, `A Guarda Rápida de ${defender.name} protegeu-o!`, 'text-blue-500 italic font-bold');
                     attacker.lastMoveFailed = true;
                     return;
                 }
            }
        }
        
        // Verifica proteção padrão
        const isStandardProtect = protectStatuses.filter(s => s !== 'quick-guard').some(s => defender.statusEffects[s]);
        
        if (isStandardProtect) {
            if (UnseenFist.canBypassProtection(attacker, move)) {
                log(logs, `O Punho Invisível de ${attacker.name} atravessou a proteção!`, 'text-red-600 font-bold');
            } else {
                log(logs, `${defender.name} protegeu-se do ataque!`, 'text-gray-500');
                attacker.lastMoveFailed = true;
                
                if (isContactMove(move)) {
                    SilkTrap.handleContact(defender, attacker, logs);
                    SpikyShield.handleContact(defender, attacker, logs);
                }

                if (move.name === 'high-jump-kick' || move.name === 'jump-kick' || move.name === 'supercell-slam') {
                    SupercellSlam.handleCrashDamage(attacker, logs, state);
                    if (attacker.hp === 0) attacker.isFainted = true;
                }
                // Steel Beam / Mind Blown / Chloroblast recoil on protect
                if (move.name === 'steel-beam') {
                    SteelBeam.handleSteelBeamRecoil(attacker, logs, state);
                    if (attacker.hp === 0) attacker.isFainted = true;
                }
                if (move.name === 'chloroblast') {
                    Chloroblast.handleChloroblastRecoil(attacker, logs, state);
                    if (attacker.hp === 0) attacker.isFainted = true;
                }
                if (move.name === 'mind-blown') {
                    MindBlown.handleMindBlownRecoil(attacker, logs, state);
                    if (attacker.hp === 0) attacker.isFainted = true;
                }
                return;
            }
        }
    }

    // PASS STATE TO SKILL LINK (CRITICAL FIX FOR BEAT UP)
    const hits = SkillLink.getHitCount(attacker, move, state);
    const initialDefenderHp = defender.hp;
    let hitsLanded = 0;
    let totalDamage = 0;
    let hitSubstituteOnLastHit = false;

    for (let i = 0; i < hits; i++) {
        if (i > 0 && ['population-bomb', 'triple-axel', 'triple-kick'].includes(move.name)) {
            if (attacker.ability !== 'skill-link') {
                const subHitChance = calculateHitChance(move, attacker, defender, effectiveWeather, state.gravity);
                if (subHitChance !== '∞' && ctx.prng.next() * 100 > (subHitChance as number)) {
                    break;
                }
            }
        }

        const critStage = CriticalAbility.getCritStage(attacker, move, attackerItemsSuppressed);
        let critChance = 0.0417; 
        if (critStage === 1) critChance = 0.125; 
        else if (critStage === 2) critChance = 0.5; 
        else if (critStage >= 3) critChance = 1.0; 

        let isCrit = ctx.prng.next() < critChance;
        if (Merciless.isCritGuaranteed(attacker, defender)) isCrit = true;
        if (FrostBreath.isCriticalGuaranteed(move.name)) isCrit = true;
        if (attacker.statusEffects['laser-focus']) isCrit = true;
        
        // CORREÇÃO CRÍTICA: Passar state para verificar Lucky Chant
        if (isCrit && CriticalAbility.isImmuneToCritical(defender, ignoresAbilities, state)) isCrit = false;

        // Terastal Estelar não tem tipo defensivo: os tipos originais continuam valendo.
        // O tipo 'stellar' existe apenas ofensivamente (Tera Blast/Tera Starstorm).
        const defenderTypes = defender.isTerastallized && defender.teraType !== 'stellar'
            ? [defender.teraType || 'normal']
            : defender.types;
        const defenderStatus = { ...defender.statusEffects, isTerastallized: defender.isTerastallized };
        const eff = calculateTypeEffectiveness(effectiveType, defenderTypes, defender.ability, attacker.ability, move.name, defenderStatus);

        // Gravidade suprime a levitação (Levitação/Elevação): sem este recálculo, a
        // imunidade seria aplicada no bloco `eff.immunityType` abaixo, antes da
        // correção de aterramento, e o golpe de Terra nunca acertaria sob Gravidade.
        if ((state.gravity || defender.statusEffects['grounded']) && effectiveType === 'ground' && eff.immunityType && (defender.ability === 'levitate' || defender.ability === 'eelevate')) {
            const groundedEff = calculateTypeEffectiveness(effectiveType, defenderTypes, 'none', attacker.ability, move.name, defenderStatus);
            eff.multiplier = groundedEff.multiplier;
            eff.message = groundedEff.message;
            eff.color = groundedEff.color;
            eff.immunityType = groundedEff.immunityType;
        }

        // Balão de Ar: imunidade aos golpes de Terra enquanto intacto.
        if (AirBalloon.blocksGroundMove(defender, effectiveType, move.name, state)) {
            eff.multiplier = 0;
            eff.message = `${defender.name} está imune graças ao seu Balão de Ar!`;
            eff.color = 'text-blue-500 italic';
        }
      
        if (WonderGuard.isImmune(defender, eff.multiplier, { ...move, type: effectiveType }, ignoresAbilities, state)) {
            if (i === 0) log(logs, BATTLE_MESSAGES.WONDER_GUARD_IMMUNE(defender.name), 'text-gray-500 italic');
            hitsLanded = i;
            attacker.lastMoveFailed = true; 
            if (move.name === 'rollout') Rollout.resetRollout(attacker);
            if (move.name === 'high-jump-kick' || move.name === 'jump-kick' || move.name === 'supercell-slam') {
                SupercellSlam.handleCrashDamage(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'steel-beam') {
                SteelBeam.handleSteelBeamRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'chloroblast') {
                Chloroblast.handleChloroblastRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'mind-blown') {
                MindBlown.handleMindBlownRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            break;
        }

        if (eff.immunityType) {
            if (i === 0) MoveEffects.handleImmunityAbility(defender, eff.immunityType, logs);
            hitsLanded = i;
            attacker.lastMoveFailed = true; 
            if (move.name === 'rollout') Rollout.resetRollout(attacker);
            if (move.name === 'high-jump-kick' || move.name === 'jump-kick' || move.name === 'supercell-slam') {
                SupercellSlam.handleCrashDamage(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'steel-beam') {
                SteelBeam.handleSteelBeamRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'chloroblast') {
                Chloroblast.handleChloroblastRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'mind-blown') {
                MindBlown.handleMindBlownRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            break;
        }

        let finalMultiplier = eff.multiplier;
        // Gravidade e o aterramento do Thousand Arrows ('grounded') têm o
        // mesmo efeito: golpe de Terra acerta Voador/Levitação.
        if ((state.gravity || defender.statusEffects['grounded']) && effectiveType === 'ground' && finalMultiplier === 0) {
            const hasLevitation = defender.ability === 'levitate' || defender.ability === 'eelevate';
            if (defender.types.includes('flying') || hasLevitation) {
                const groundedTypes = defenderTypes.filter(t => t !== 'flying');
                if (groundedTypes.length === 0) {
                    finalMultiplier = 1.0;
                } else {
                    const newEff = calculateTypeEffectiveness(effectiveType, groundedTypes, hasLevitation ? 'none' : defender.ability, attacker.ability, move.name, defenderStatus);
                    finalMultiplier = newEff.multiplier;
                }
            }
        }

        if (finalMultiplier === 0) {
            if (i === 0) log(logs, eff.message, eff.color);
            hitsLanded = i;
            attacker.lastMoveFailed = true; 
            if (move.name === 'rollout') Rollout.resetRollout(attacker);
            if (move.name === 'high-jump-kick' || move.name === 'jump-kick' || move.name === 'supercell-slam') {
                SupercellSlam.handleCrashDamage(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'steel-beam') {
                SteelBeam.handleSteelBeamRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'chloroblast') {
                Chloroblast.handleChloroblastRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            if (move.name === 'mind-blown') {
                MindBlown.handleMindBlownRecoil(attacker, logs, state);
                if (attacker.hp === 0) attacker.isFainted = true;
            }
            break;
        }

        let damage = DamageUtils.calculateDamage(attacker, defender, { ...move, type: effectiveType }, state.weather, isCrit, finalMultiplier, i, logs, state, ctx.config.fixedRoll, defenderAction, ctx.prng);
        
        // --- STURDY CHECK (Updated with State) ---
        damage = Sturdy.applySturdy(defender, damage, ignoresAbilities, logs, state);
        damage = Endure.applyEndure(defender, damage, logs);

        const hasSubstitute = !!defender.statusEffects['substitute'];
        const isSoundMove = SOUND_MOVES.includes(move.name);
        const bypassesSubstitute = Infiltrator.canInfiltrate(attacker, state) || isSoundMove;
        // O Substituto absorve o golpe: nada que dependa de atingir o Pokémon deve ativar.
        const hitLandsOnPokemon = !hasSubstitute || bypassesSubstitute;

        // --- FOCUS SASH ---
        // Por acerto: só ativa no golpe que encontra o PV cheio (regra oficial de multi-hit).
        if (hitLandsOnPokemon) {
            damage = FocusSash.applyFocusSash(defender, damage, logs, state);
        }

        if (move.name === 'false-swipe') {
            damage = FalseSwipe.limitDamage(damage, defender.hp);
        }

        let appliedDamage = 0;
        // Captura o HP antes de aplicar o dano para habilidades ativadas no acerto.
        const hpBeforeHit = defender.hp;

        if (!hitLandsOnPokemon) {
            hitSubstituteOnLastHit = true;
            let subHP = defender.statusEffects['substitute'].hp || 0;
            appliedDamage = Math.min(subHP, damage);
            subHP -= damage;
            
            defender.statusEffects['substitute'].hp = subHP;
            log(logs, BATTLE_MESSAGES.SUBSTITUTE_DAMAGED(), 'text-gray-500 text-xs italic');

            if (subHP <= 0) {
                delete defender.statusEffects['substitute'];
                log(logs, BATTLE_MESSAGES.SUBSTITUTE_BROKE(defender.name), 'text-orange-600 font-bold italic');
            }
        } else {
            hitSubstituteOnLastHit = false;
            defender.hp = Math.max(0, defender.hp - damage);
            appliedDamage = hpBeforeHit - defender.hp;
        }

        // --- WEAKNESS POLICY ---
        // Só conta como acerto no Pokémon (Substituto absorvido não ativa) e exige dano real.
        if (hitLandsOnPokemon) {
            WeaknessPolicy.handleWeaknessPolicy(defender, finalMultiplier, appliedDamage, logs, state);
            // O balão estoura ao ser atingido por um movimento de dano aplicável.
            if (appliedDamage > 0) AirBalloon.handleAirBalloonPop(defender, logs);
            // Berserk precisa do HP exatamente após o dano, antes de restauração de itens.
            if (appliedDamage > 0) Berserk.handleBerserk(defender, attacker, move, hpBeforeHit, logs, state);
        }

        // --- SFX HOOK ---
        if (i === 0) {
             if (finalMultiplier >= 2.0) {
                 AudioManager.playSfx('super-effective');
             } else if (finalMultiplier > 0 && finalMultiplier < 1.0) {
                 AudioManager.playSfx('not-very-effective');
             } else {
                 AudioManager.playSfx('hit');
             }
        }
        // ----------------

        Effects.checkConsumableItems(defender, logs, state, ctx.prng);

        hitsLanded++;
        totalDamage += appliedDamage;
        if (appliedDamage > 0) ctx.damageDealt = true;

        if (appliedDamage > 0) {
            defender.statusEffects['avalanche-tracker'] = { turns: 1, sourceMoveName: attacker.id.toString() };
            if (move.damageClass === 'physical') {
                const currentPhysDamage = defender.statusEffects['physical-damage-taken']?.damageAccumulated || 0;
                defender.statusEffects['physical-damage-taken'] = { turns: 1, damageAccumulated: currentPhysDamage + appliedDamage };
            }
            if (move.damageClass === 'special') {
                const currentSpecialDamage = defender.statusEffects['special-damage-taken']?.damageAccumulated || 0;
                defender.statusEffects['special-damage-taken'] = { turns: 1, damageAccumulated: currentSpecialDamage + appliedDamage };
            }
        }

        if (i === 0) log(logs, eff.message, eff.color);
        if (hits > 1) {
            logMultiHitDamage(logs, defender, i + 1, appliedDamage, isCrit);
        } else {
            if (isCrit) logCriticalHit(logs, defender);
            logDirectDamage(logs, defender, appliedDamage);
        }

        MoveEffects.handleRecoil(attacker, move, appliedDamage, i, logs, state);
        MoveEffects.handleOnHit(attacker, defender, move, logs, state, initialDefenderHp, isCrit);
        MoveEffects.handleDrain(attacker, defender, move, appliedDamage, i, logs);

        // Só o dano direto no Pokémon quebra a Ilusão (dano indireto e Substituto não
        // quebram); em golpes múltiplos, quebra já no primeiro acerto que causa dano.
        if (hitLandsOnPokemon && appliedDamage > 0 && Illusion.isUnderIllusion(defender)) {
            Illusion.breakIllusion(defender, logs);
        }

        if (defender.hp === 0 || attacker.hp === 0) break;
    }

    Electromorphosis.consumeChargedEffect(attacker, effectiveType);

    if (hits > 1) logMultiHitTotal(logs, defender, hitsLanded, totalDamage);

    if (hitsLanded > 0) {
        attacker.lastMoveFailed = false;

        MoveEffects.handleLifeOrbRecoil(attacker, move, logs);

        // Habilidades que reagem ao acerto no alvo: valem apenas quando o golpe atingiu o Pokémon.
        // Se o Substituto absorveu, o alvo não foi atingido (nem roubo nem tóxico).
        if (!hitSubstituteOnLastHit) {
            // Mágico (Magician): rouba o item do alvo se o portador estiver sem item.
            Magician.handleMagician(attacker, defender, move, logs, state);
            // Corrente Tóxica (Toxic Chain): 30% de chance de tóxico, com exatamente um draw.
            ToxicChain.handleToxicChain(attacker, defender, move, logs, ctx.prng, state);
        }

        if (EjectButton.handleEjectButton(defender, state, logs)) {
            ctx.defenderSwitchRequested = true;
        }

        RedCard.checkRedCard(defender, attacker, state, logs);
        AbilityStatus.handleCursedBody(attacker, defender, move, logs, ctx.prng);
        const attackerTeam = attacker === state.currentPokemon1 ? state.team1 : state.team2;
        if (MoveEffects.checkSelfSwitch(attacker, move, attackerTeam, logs)) ctx.switchRequested = true;

        if (!defender.isFainted && (defender.ability === 'emergency-exit' || defender.ability === 'wimp-out')) {
            if (defender.hp > 0 && initialDefenderHp > (defender.maxHP / 2) && defender.hp <= (defender.maxHP / 2)) {
                log(logs, BATTLE_MESSAGES.EMERGENCY_EXIT(defender.name), 'text-purple-600 font-bold');
                ctx.defenderSwitchRequested = true;
            }
        }
    }

    const secondaryRes = MoveEffects.handleSecondaryEffects(attacker, defender, move, logs, state, hitSubstituteOnLastHit, ctx.prng);
    if (secondaryRes.defenderSwitchRequested) ctx.defenderSwitchRequested = true;
    
    MoveEffects.handleSelfDestruct(attacker, move, logs);
    MoveEffects.handleContactEffects(attacker, defender, move, hitsLanded, logs, state, ctx.prng);

    GulpMissile.handleGulpMissileFormChange(attacker, move, logs);

    Effects.checkSchooling(attacker, logs);
    Effects.checkSchooling(defender, logs);
    Effects.checkShieldsDown(attacker, logs);
    Effects.checkShieldsDown(defender, logs);

    if (attacker.hp === 0) { 
        if (Illusion.isUnderIllusion(attacker)) Illusion.breakIllusion(attacker, logs);
        attacker.isFainted = true; 
        logFaint(logs, attacker);
        ctx.fainted = true; 
        AudioManager.playSfx('faint'); // SFX Hook
    }
    if (defender.hp === 0) { 
        if (Illusion.isUnderIllusion(defender)) Illusion.breakIllusion(defender, logs);
        defender.isFainted = true; 
        logFaint(logs, defender);
        AudioManager.playSfx('faint'); // SFX Hook
        MoveEffects.handleKnockoutAbilities(attacker, defender, move, logs, initialDefenderHp, state); 
    }
}
