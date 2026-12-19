import { useEffect, useRef, useState } from 'react';
import type { Pokemon } from '../../types';
import { FAINT_MS } from './animationTimeline';

export interface FaintSequenceState {
    /** Pokémon exibido enquanto o desmaio acontece; `null` depois de concluído. */
    pokemon: Pokemon | null;
    fainting: boolean;
}

/**
 * Desmaio progressivo: mantém o sprite por `FAINT_MS` com a animação de queda e
 * fade (e um "poof" final) e depois o remove por completo — nenhum sprite
 * fantasma fica na cena. Com movimento reduzido a remoção é imediata.
 */
export const useFaintSequence = (
    pokemon: Pokemon | null,
    reducedMotion: boolean,
): FaintSequenceState => {
    const [state, setState] = useState<FaintSequenceState>(() => ({
        pokemon: pokemon && !pokemon.isFainted ? pokemon : null,
        fainting: false,
    }));
    const lastHealthyRef = useRef<Pokemon | null>(pokemon && !pokemon.isFainted ? pokemon : null);

    useEffect(() => {
        if (!pokemon) {
            lastHealthyRef.current = null;
            setState({ pokemon: null, fainting: false });
            return;
        }

        if (!pokemon.isFainted) {
            lastHealthyRef.current = pokemon;
            setState({ pokemon, fainting: false });
            return;
        }

        const previous = lastHealthyRef.current;
        const canAnimate = !reducedMotion
            && previous !== null
            && previous.id === pokemon.id
            && (previous.instanceId === undefined || pokemon.instanceId === undefined || previous.instanceId === pokemon.instanceId);

        if (!canAnimate) {
            lastHealthyRef.current = null;
            setState({ pokemon: null, fainting: false });
            return;
        }

        setState({ pokemon, fainting: true });
        const timer = setTimeout(() => {
            lastHealthyRef.current = null;
            setState({ pokemon: null, fainting: false });
        }, FAINT_MS);

        return () => clearTimeout(timer);
    }, [pokemon, reducedMotion]);

    return state;
};
