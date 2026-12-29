import React from 'react';
import { Pokemon, SideHazards, BattleAnimationState } from '../types';
import { TYPE_COLORS } from '../data/types';
import { getMoveAnimation } from './animations/moveAnimations';
import { hidesSpriteWhileCharging } from '../services/engine/twoTurn';
import { getStatusAnimation } from './animations/statusRegistry';
import { getDamageAnimation } from './animations/general/damage';
import { getPhysicalAttackAnimation } from './animations/general/physicalAttack';
import { getSpecialAttackAnimation } from './animations/general/specialAttack';
import { getExitAnimation } from './animations/transitions/exit';
import { getEntryAnimation } from './animations/transitions/entry';
import { Screens } from './animations/field/Screens';
import { Hazards } from './animations/field/Hazards';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { useSpriteAnchor } from './animations/useSpriteAnchor';
import { formatPercentVariable } from './animations/spriteGeometry';
import { usePokemonTransition, PokeballThrow } from './animations/SwitchTransition';
import { useFaintSequence } from './animations/FaintTransition';
import { useStatChangeMonitor } from './animations/sceneHooks';
import { WeatherLayer } from './animations/WeatherLayer';
import { WeatherForeground } from './animations/WeatherForeground';
import { ElectricTerrainField } from './animations/ElectricTerrainField';
import { GrassyTerrainField } from './animations/GrassyTerrainField';
import { MistyTerrainBackdrop, MistyTerrainFrontier } from './animations/MistyTerrainField';
import { PsychicTerrainField } from './animations/PsychicTerrainField';
import { BattleHud } from './animations/BattleHud';
import { TeraEffect } from './animations/TeraEffect';
import { MegaEffect } from './animations/MegaEffect';
import { AttackEffect } from './animations/AttackEffect';
import { ImpactEffect } from './animations/ImpactEffect';
import { getAttackDescriptor } from './animations/attackEffects';
import {
    getSceneRootClass,
    getSpriteClass,
    getStageClass,
    resolveAttackKind,
    type AttackVisualKind,
} from './animations/battleSceneStyles';

import './animations/battleScene.css';

interface BattleSceneProps {
    p1: Pokemon | null;
    p2: Pokemon | null;
    weather: string;
    /** Turnos restantes do clima: posiciona o sol (só apresentação; opcional para compatibilidade). */
    weatherTurns?: number;
    terrain: string;
    animationState: BattleAnimationState | null;
    isMaximized: boolean;
    onToggleMaximize: () => void;
    team1: Pokemon[];
    team2: Pokemon[];
    p1Hazards?: SideHazards;
    p2Hazards?: SideHazards;
    critical?: boolean;
    /**
     * Sinal explícito de primeiro envio da batalha (UX-13): quando verdadeiro
     * na montagem, os dois primeiros Pokémon são lançados das Pokébolas.
     * Remontagens (toggle de tamanho, reabertura) devem passar falso.
     */
    saltoInicial?: boolean;
}

type Side = 'p1' | 'p2';

interface ResolvedAnimation {
    className?: string;
    style?: React.CSSProperties;
}

const STATUS_ANIMATION_TYPES = new Set([
    'poison',
    'burn',
    'paralysis',
    'sleep',
    'freeze',
    'confusion',
    'infatuation',
    'flinch',
]);

/**
 * Classificação visual de apoio no chão (UX-12): terrestres ficam encostados
 * na própria sombra, sem flutuação; aéreos (Voador, Levitação ou golpe de
 * dois turnos que tira o sprite de cena) permanecem elevados com sombra difusa projetada. A decisão é
 * apenas de apresentação — nenhum valor é consumido pelo motor.
 */
const isAerialPokemon = (pokemon: Pokemon): boolean =>
    pokemon.types.includes('flying') || pokemon.ability === 'levitate' || pokemon.ability === 'eelevate'
    || hidesSpriteWhileCharging(pokemon.chargingMove);

export const BattleScene: React.FC<BattleSceneProps> = ({
    p1,
    p2,
    weather,
    weatherTurns,
    terrain,
    animationState,
    isMaximized,
    onToggleMaximize,
    team1,
    team2,
    p1Hazards,
    p2Hazards,
    critical,
    saltoInicial = false,
}) => {
    const reducedMotion = usePrefersReducedMotion();
    const transP1 = usePokemonTransition(p1, reducedMotion, saltoInicial);
    const transP2 = usePokemonTransition(p2, reducedMotion, saltoInicial);
    const faintP1 = useFaintSequence(transP1.activePokemon, reducedMotion);
    const faintP2 = useFaintSequence(transP2.activePokemon, reducedMotion);
    const statAnimP1 = useStatChangeMonitor(transP1.activePokemon, reducedMotion);
    const statAnimP2 = useStatChangeMonitor(transP2.activePokemon, reducedMotion);

    const isCritical = critical === true || animationState?.critical === true;

    const resolveVisual = (side: Side): { pokemon: Pokemon | null; fainting: boolean } => {
        const trans = side === 'p1' ? transP1 : transP2;
        const faint = side === 'p1' ? faintP1 : faintP2;

        if (trans.phase === 'exiting') {
            const leaving = trans.leavingPokemon;
            return { pokemon: leaving && !leaving.isFainted ? leaving : null, fainting: false };
        }
        if (trans.phase === 'static' || trans.phase === 'entering') {
            if (faint.pokemon) return { pokemon: faint.pokemon, fainting: faint.fainting };
            const active = trans.activePokemon;
            return { pokemon: active && !active.isFainted ? active : null, fainting: false };
        }
        return { pokemon: null, fainting: false };
    };

    const visualP1 = resolveVisual('p1');
    const visualP2 = resolveVisual('p2');

    // Apoio geométrico (UX-14): mede a pegada do PNG atual de cada terrestre e
    // entrega variáveis CSS normalizadas para o contêiner (base opaca + pé).
    const isMirroredP1 = (pokemon: Pokemon | null): boolean =>
        !!pokemon && !!pokemon.backSpriteUrl && !pokemon.backSpriteUrl.includes('/back/');
    const p1SpriteUrl = visualP1.pokemon ? visualP1.pokemon.backSpriteUrl : null;
    const p2SpriteUrl = visualP2.pokemon ? visualP2.pokemon.pixelSpriteUrl : null;
    const p1Grounded = !!visualP1.pokemon && !isAerialPokemon(visualP1.pokemon);
    const p2Grounded = !!visualP2.pokemon && !isAerialPokemon(visualP2.pokemon);
    const p1Anchor = useSpriteAnchor(p1SpriteUrl, isMirroredP1(visualP1.pokemon), p1Grounded);
    const p2Anchor = useSpriteAnchor(p2SpriteUrl, false, p2Grounded);

    const getTeraStyle = (pokemon: Pokemon | null): React.CSSProperties => {
        if (pokemon?.isTerastallized && pokemon.teraType) {
            const color = TYPE_COLORS[pokemon.teraType];
            return { filter: `saturate(1.12) contrast(1.06) drop-shadow(0 0 2px ${color}) drop-shadow(0 0 5px ${color}) drop-shadow(0 0 10px ${color})` };
        }
        return {};
    };

    const resolveAnimation = (
        pokemon: Pokemon | null,
        isPlayer: boolean,
        phase: string,
        animationType: string | null,
        moveClass: string | undefined,
        chargePhase?: 'charge' | 'release' | null,
    ): ResolvedAnimation => {
        if (!pokemon) return {};

        if (phase === 'exiting') return getExitAnimation(isPlayer);
        if (phase === 'entering') return getEntryAnimation(isPlayer);

        if (!animationType) {
            // Movimento de dois turnos armado (UX-15): o sprite permanece no estado
            // contínuo do golpe (oculto no céu/buraco/água ou brilhando) até liberar.
            const persistent = pokemon.chargingMove ? getMoveAnimation(pokemon, null, isPlayer) : {};
            if (persistent.style) return persistent;
            if (reducedMotion) return {};
            if (persistent.className) return persistent;
            // Idle: apenas aéreos flutuam; terrestres ficam apoiados na sombra (UX-12).
            if (!isAerialPokemon(pokemon)) return {};
            return { className: isPlayer ? 'animate-idle-float' : 'animate-idle-float-delay' };
        }

        if (reducedMotion) return {};

        if (STATUS_ANIMATION_TYPES.has(animationType)) {
            return getStatusAnimation(animationType as Parameters<typeof getStatusAnimation>[0], isPlayer);
        }

        if (animationType === 'attack') {
            const moveAnim = getMoveAnimation(pokemon, 'attack', isPlayer, chargePhase);
            if (moveAnim.className || moveAnim.style) return moveAnim;
            // Armação de golpe de dois turnos não tem animação genérica de ataque
            // (o dano só existe no turno de liberação).
            if (chargePhase === 'charge') return {};
            return moveClass === 'physical'
                ? getPhysicalAttackAnimation(isPlayer)
                : getSpecialAttackAnimation(isPlayer);
        }

        if (animationType === 'damage') {
            return getDamageAnimation(isCritical);
        }

        return {};
    };

    const renderSprite = (side: Side, pokemon: Pokemon | null, fainting: boolean, hazards?: SideHazards) => {
        if (!pokemon) return null;
        const trans = side === 'p1' ? transP1 : transP2;
        const statAnim = side === 'p1' ? statAnimP1 : statAnimP2;
        const isPlayer = side === 'p1';
        const animType = animationState?.id === pokemon.id ? animationState.type : null;
        const isActor = animType === 'attack';
        const moveClass = animationState?.moveClass ?? (isActor ? pokemon.selectedMove?.damageClass : undefined);
        const attackKind: AttackVisualKind = isActor ? resolveAttackKind(animType, moveClass) : null;
        const chargePhase = animationState?.id === pokemon.id ? animationState.chargePhase : undefined;
        const anim = resolveAnimation(pokemon, isPlayer, trans.phase, animType, moveClass, chargePhase);
        const baseSpriteUrl = isPlayer ? pokemon.backSpriteUrl : pokemon.pixelSpriteUrl;
        // Mega Evolução (só visual): a imagem só troca no pico do casulo, na
        // fase burst, para a URL pré-carregada pelo TurnAnimator — antes disso
        // (feixes/casulo) o sprite base continua, virando silhueta no casulo.
        const megaPhase = animType === 'mega' ? (animationState?.megaPhase ?? null) : null;
        // Troca no pico do casulo (burst) e se mantém no ataque seguinte, até o
        // motor aplicar a evolução e o estado já trazer a sprite Mega.
        const megaSwapped = !!animationState?.megaSpriteUrls
            && (megaPhase === 'burst' || (animType === 'attack' && animationState.megaPhase === 'burst'));
        const spriteUrl = megaSwapped
            ? (isPlayer ? animationState!.megaSpriteUrls!.backSpriteUrl : animationState!.megaSpriteUrls!.pixelSpriteUrl)
            : baseSpriteUrl;
        const spriteMirrored = isPlayer && !!spriteUrl && !spriteUrl.includes('/back/');

        // Apoio terrestre × elevação aérea (UX-12): decide base, sombra e idle.
        const aerial = isAerialPokemon(pokemon);
        const grounded = !aerial;
        const anchor = isPlayer ? p1Anchor : p2Anchor;
        const anchorReady = grounded && anchor.status === 'ready'
            && anchor.baseFromBottom !== undefined && anchor.footX !== undefined;
        const anchorVars: Record<string, string> = anchorReady
            ? {
                '--sprite-base-from-bottom': formatPercentVariable(anchor.baseFromBottom!),
                '--sprite-foot-x': formatPercentVariable(anchor.footX!),
            }
            : {};

        const className = [
            getSpriteClass({
                side,
                phase: trans.phase,
                attackKind,
                animationClass: anim.className,
                fainting,
            }),
            grounded ? 'scene-sprite--grounded' : 'scene-sprite--aerial',
            megaPhase === 'cocoon' ? 'mega-sprite-cocoon' : '',
            fainting ? 'scene-faint' : '',
            hidesSpriteWhileCharging(pokemon.chargingMove) ? 'scene-sprite--airborne' : '',
        ].filter(Boolean).join(' ');

        return (
            <div
                key={`${side}-${pokemon.instanceId ?? pokemon.id}`}
                className={className}
                style={{ ...anim.style, ...anchorVars } as React.CSSProperties}
                data-sprite={side}
                data-transition-phase={trans.phase}
                data-animation={animType ?? 'idle'}
                data-attack-kind={attackKind ?? undefined}
                data-faint-phase={fainting ? 'fainting' : undefined}
                data-mega-phase={megaPhase ?? undefined}
                data-grounded={grounded ? 'true' : undefined}
                data-grounded-anchor={grounded ? (anchorReady ? 'measured' : 'pending') : undefined}
            >
                {/* O wrapper carrega o deslocamento e a respiração (origem no pé);
                    a imagem mantém o espelhamento com origem no próprio centro. */}
                <span className="scene-sprite-art">
                    <img
                        key={spriteUrl}
                        src={spriteUrl}
                        alt={pokemon.name ?? 'Pokémon'}
                        className={`scene-sprite-img${megaPhase === 'cocoon' ? ' mega-silhouette' : ''}`}
                        style={{
                            imageRendering: 'pixelated',
                            transform: spriteMirrored ? 'scaleX(-1)' : undefined,
                            ...getTeraStyle(pokemon),
                        }}
                    />
                    <MegaEffect phase={megaPhase} variant="scene" />
                    <TeraEffect
                        active={pokemon.isTerastallized}
                        teraType={pokemon.teraType}
                        spriteUrl={spriteUrl}
                        variant="scene"
                        mirrored={spriteMirrored}
                    />
                </span>
                <Screens hazards={hazards} />
                <Hazards hazards={hazards} />
                {fainting && <span className="faint-poof" aria-hidden="true" />}
                {statAnim.animClass && (
                    <div key={`stat-${side}-${statAnim.key}`} className={statAnim.animClass} />
                )}
            </div>
        );
    };

    // Atacante da animação corrente (para o efeito de ataque especial).
    const actorSide: Side | null = (() => {
        if (animationState?.type !== 'attack') return null;
        if (p1 && animationState.id === p1.id) return 'p1';
        if (p2 && animationState.id === p2.id) return 'p2';
        return null;
    })();

    const chargePhase = animationState?.type === 'attack' ? animationState.chargePhase : undefined;

    const attackDescriptor = (() => {
        if (!actorSide) return null;
        const actor = actorSide === 'p1' ? p1 : p2;
        const moveClass = animationState?.moveClass ?? actor?.selectedMove?.damageClass;
        const moveType = animationState?.moveType ?? actor?.selectedMove?.type;
        const moveName = animationState?.moveName ?? actor?.selectedMove?.name;
        if (!moveClass && !animationState?.moveName && !actor?.selectedMove) return null;
        return getAttackDescriptor({ moveClass, moveType, moveName });
    })();

    const damagedP2 = animationState?.type === 'damage' && visualP2.pokemon && animationState.id === visualP2.pokemon.id;
    const damagedP1 = animationState?.type === 'damage' && visualP1.pokemon && animationState.id === visualP1.pokemon.id;

    const hudP2 = transP2.phase === 'static' ? visualP2.pokemon : null;
    const hudP1 = transP1.phase === 'static' ? visualP1.pokemon : null;

    return (
        <div className={getSceneRootClass(isMaximized)} data-battle-scene-root="">
            <div
                className={getStageClass(isMaximized)}
                data-battle-scene=""
                data-maximized={isMaximized ? 'true' : 'false'}
                data-weather={weather}
                data-weather-turns={weatherTurns}
                data-terrain={terrain}
                data-motion={reducedMotion ? 'reduced' : 'full'}
                data-scene-active={animationState ? 'true' : 'false'}
            >
                {/* 1. Cenário e clima */}
                <div data-scene-layer="scenery" className="scene-layer scene-scenery">
                    <div className="scene-sky" />
                    <div className="scene-horizon" />
                    <div className="scene-hills" />
                    <WeatherLayer weather={weather} isMaximized={isMaximized} reducedMotion={reducedMotion} weatherTurns={weatherTurns} />
                </div>

                {/* 2. Chão */}
                <div data-scene-layer="ground" className="scene-layer scene-ground">
                    <div className="scene-terrain-tint" />
                    <div className="scene-ground-surface" />
                    <ElectricTerrainField terrain={terrain} reducedMotion={reducedMotion} />
                    <GrassyTerrainField terrain={terrain} reducedMotion={reducedMotion} />
                    <MistyTerrainBackdrop terrain={terrain} reducedMotion={reducedMotion} />
                    <PsychicTerrainField terrain={terrain} reducedMotion={reducedMotion} />
                </div>

                {/* 3. Pokémon */}
                <div data-scene-layer="pokemon" className="scene-layer scene-pokemon-layer">
                    {renderSprite('p2', visualP2.pokemon, visualP2.fainting, p2Hazards)}
                    {renderSprite('p1', visualP1.pokemon, visualP1.fainting, p1Hazards)}
                </div>

                {/* 4. Efeitos */}
                <div data-scene-layer="effects" className="scene-layer scene-effects-layer" aria-hidden="true">
                    {/* Névoa frontal do Campo de Névoa Mística: à frente dos Pokémon,
                        suave (opacidade baixa), atrás da HUD/controles e dos efeitos de golpe */}
                    <MistyTerrainFrontier terrain={terrain} reducedMotion={reducedMotion} />
                    {/* Chuva de tempestade (gotas e relâmpagos) à frente dos Pokémon e atrás da HUD/controles */}
                    <WeatherForeground weather={weather} reducedMotion={reducedMotion} />
                    {transP2.phase === 'throwing' && <PokeballThrow side="p2" reducedMotion={reducedMotion} />}
                    {transP1.phase === 'throwing' && <PokeballThrow side="p1" reducedMotion={reducedMotion} />}

                    {/* Armação de golpe de dois turnos (UX-15): sem efeito de ataque nem
                        faísca de contato — o impacto só existe no turno de liberação. */}
                    {animationState?.type === 'attack' && chargePhase !== 'charge' && attackDescriptor && (
                        <AttackEffect
                            descriptor={attackDescriptor}
                            isPlayer={actorSide === 'p1'}
                            reducedMotion={reducedMotion}
                        />
                    )}

                    {animationState?.type === 'attack' && chargePhase !== 'charge' && attackDescriptor?.kind === 'physical' && actorSide && (
                        <div
                            className={`attack-contact attack-contact--${actorSide === 'p1' ? 'p2' : 'p1'}`}
                            data-attack-contact=""
                            aria-hidden="true"
                        >
                            <span className="attack-contact-spark" />
                        </div>
                    )}

                    {animationState?.type === 'damage' && (
                        <div
                            className={`scene-damage-flash ${isCritical ? 'scene-damage-flash--crit' : ''}`}
                            data-damage-flash=""
                            data-critical={isCritical ? 'true' : 'false'}
                        />
                    )}

                    {damagedP2 && (
                        <div className="impact-anchor impact-anchor--p2">
                            <ImpactEffect critical={isCritical} moveType={animationState?.moveType} reducedMotion={reducedMotion} />
                        </div>
                    )}
                    {damagedP1 && (
                        <div className="impact-anchor impact-anchor--p1">
                            <ImpactEffect critical={isCritical} moveType={animationState?.moveType} reducedMotion={reducedMotion} />
                        </div>
                    )}
                </div>

                {/* 5. HUD integrada — somente no modo maximizado; no compacto os cards abaixo já exibem HP, status, nome, nível, velocidade e time */}
                <div
                    data-scene-layer="hud"
                    className="scene-layer scene-hud-layer"
                    aria-hidden={!isMaximized}
                >
                    {isMaximized && hudP2 && (
                        <BattleHud
                            pokemon={hudP2}
                            team={team2}
                            isPlayer={false}
                            weather={weather}
                            terrain={terrain}
                            opponentAbility={visualP1.pokemon?.ability}
                            reducedMotion={reducedMotion}
                        />
                    )}
                    {isMaximized && hudP1 && (
                        <BattleHud
                            pokemon={hudP1}
                            team={team1}
                            isPlayer
                            weather={weather}
                            terrain={terrain}
                            opponentAbility={visualP2.pokemon?.ability}
                            reducedMotion={reducedMotion}
                        />
                    )}
                </div>

                {/* 6. Controles */}
                <div data-scene-layer="controls" className="scene-layer scene-controls-layer">
                    {isMaximized ? (
                        <button
                            type="button"
                            onClick={onToggleMaximize}
                            aria-label="Minimizar cena de batalha"
                            title="Minimizar"
                            data-scene-btn="minimize"
                            className="scene-btn scene-btn--minimize"
                        >
                            <span aria-hidden="true">✕</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onToggleMaximize}
                            aria-label="Ampliar cena de batalha"
                            title="Maximizar Tela de Batalha"
                            data-scene-btn="maximize"
                            className="scene-btn scene-btn--maximize"
                        >
                            <span aria-hidden="true">⛶</span> Ampliar
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default BattleScene;
