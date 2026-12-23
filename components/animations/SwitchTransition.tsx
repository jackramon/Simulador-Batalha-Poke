import React, { useEffect, useRef, useState } from 'react';
import type { Pokemon } from '../../types';
import AudioManager from '../../services/audio/AudioManager';
import {
    SWITCH_ENTER_MS,
    SWITCH_EXIT_MS,
    SWITCH_THROW_MS,
} from './animationTimeline';

export type SwitchPhase = 'static' | 'exiting' | 'throwing' | 'entering';

export interface PokemonTransitionState {
    activePokemon: Pokemon | null;
    leavingPokemon: Pokemon | null;
    phase: SwitchPhase;
}

const identityOf = (pokemon: Pokemon | null | undefined): string | number | null =>
    pokemon ? (pokemon.instanceId ?? pokemon.id) : null;

/**
 * Sequência de troca: saída do ativo anterior → arremesso da Pokébola →
 * entrada do novo Pokémon com fade/scale. Com movimento reduzido a transição é
 * imediata e nenhum timer é criado.
 *
 * A montagem inicial depende do sinal explícito `saltoInicial` (UX-13):
 * - com o sinal, o primeiro Pokémon da batalha ainda não foi enviado — a
 *   montagem começa em `throwing` (sprite invisível) e segue para `entering`
 *   (fade/scale + grito) e `static`;
 * - sem o sinal, a montagem é SEMPRE estática (sprite visível, fase
 *   `static`): remontar a cena (alternar compacto ↔ maximizado em `App`) ou
 *   reabrir com a batalha já em curso não relança os Pokémon.
 *
 * Se o sinal chegar depois da montagem (mesma identidade já exibida), ele é
 * ignorado: já enviado não se relança. Trocas em batalha e envio após
 * desmaio continuam com a sequência completa atual.
 */
export const usePokemonTransition = (
    pokemon: Pokemon | null,
    reducedMotion: boolean,
    saltoInicial: boolean = false,
): PokemonTransitionState => {
    const initialIdentity = identityOf(pokemon);
    // Estado inicial decidido pelo sinal real de "ainda não enviado", não pela
    // montagem: só o primeiro envio da batalha começa em `throwing`.
    const primeiroEnvioPendente =
        saltoInicial && !reducedMotion && !!pokemon && !pokemon.isFainted;
    const [activePokemon, setActivePokemon] = useState<Pokemon | null>(() =>
        (primeiroEnvioPendente ? null : (pokemon && !pokemon.isFainted ? pokemon : null)),
    );
    const [leavingPokemon, setLeavingPokemon] = useState<Pokemon | null>(null);
    const [phase, setPhase] = useState<SwitchPhase>(() =>
        (primeiroEnvioPendente ? 'throwing' : 'static'),
    );

    const identityRef = useRef<string | number | null>(initialIdentity);
    const pokemonRef = useRef<Pokemon | null>(pokemon);
    pokemonRef.current = pokemon;

    // Gatilho: mudança real de Pokémon inicia a sequência.
    useEffect(() => {
        const identity = identityOf(pokemon);
        const previousIdentity = identityRef.current;

        if (identity === previousIdentity) {
            // Mesmo Pokémon: apenas sincroniza HP/status/isFainted silenciosamente.
            if (pokemon && pokemon !== activePokemon && phase !== 'exiting' && phase !== 'throwing') {
                setActivePokemon(pokemon);
            } else if (pokemon && pokemon !== activePokemon && phase === 'static' && !activePokemon) {
                setActivePokemon(pokemon);
            }
            return;
        }

        identityRef.current = identity;

        if (reducedMotion) {
            setLeavingPokemon(null);
            setActivePokemon(pokemon && !pokemon.isFainted ? pokemon : null);
            setPhase('static');
            return;
        }

        if (!pokemon) {
            setLeavingPokemon(null);
            setActivePokemon(null);
            setPhase('static');
            return;
        }

        if (activePokemon && !activePokemon.isFainted) {
            setLeavingPokemon(activePokemon);
            setPhase('exiting');
        } else {
            // Sem ativo saudável para recolher (primeiro envio ou pós-desmaio).
            setLeavingPokemon(null);
            setActivePokemon(null);
            setPhase('throwing');
        }
    }, [pokemon, activePokemon, phase, reducedMotion]);

    // Timers da sequência (não reiniciam a cada atualização de HP).
    useEffect(() => {
        if (reducedMotion) {
            if (phase !== 'static') {
                setLeavingPokemon(null);
                setActivePokemon(pokemonRef.current && !pokemonRef.current.isFainted ? pokemonRef.current : null);
                setPhase('static');
            }
            return;
        }

        let timer: ReturnType<typeof setTimeout> | undefined;

        if (phase === 'exiting') {
            timer = setTimeout(() => {
                setLeavingPokemon(null);
                setActivePokemon(null);
                setPhase('throwing');
            }, SWITCH_EXIT_MS);
        } else if (phase === 'throwing') {
            timer = setTimeout(() => {
                const next = pokemonRef.current;
                if (!next || next.isFainted) {
                    setPhase('static');
                    return;
                }
                setActivePokemon(next);
                setPhase('entering');
            }, SWITCH_THROW_MS);
        } else if (phase === 'entering') {
            timer = setTimeout(() => {
                setPhase('static');
            }, SWITCH_ENTER_MS);
        }

        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [phase, reducedMotion]);

    // Grito na entrada (sem timer quando movimento reduzido).
    useEffect(() => {
        if (reducedMotion || phase !== 'entering' || !activePokemon?.cries) return;
        const cryUrl = activePokemon.cries?.latest || activePokemon.cries?.legacy;
        if (!cryUrl) return;
        const timer = setTimeout(() => {
            AudioManager.playCry(cryUrl);
        }, 100);
        return () => clearTimeout(timer);
    }, [phase, activePokemon, reducedMotion]);

    return { activePokemon, leavingPokemon, phase };
};

export const PokeballThrow: React.FC<{ side: 'p1' | 'p2'; reducedMotion?: boolean }> = ({
    side,
    reducedMotion = false,
}) => {
    if (reducedMotion) {
        return <span className={`pokeball-flash pokeball-flash--${side}`} data-pokeball-throw={side} aria-hidden="true" />;
    }
    return (
        <span
            className={`pokeball-projectile pokeball-throw pokeball-throw--${side} anim-throw-${side}`}
            data-pokeball-throw={side}
            aria-hidden="true"
        />
    );
};
