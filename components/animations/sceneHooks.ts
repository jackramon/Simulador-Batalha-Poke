import React, { useEffect, useRef, useState } from 'react';
import { Pokemon } from '../../types';

/**
 * Monitora mudanças de estágios de atributo e dispara o feedback visual
 * (boost/queda). Com movimento reduzido não cria timers nem classes.
 */
export const useStatChangeMonitor = (pokemon: Pokemon | null, reducedMotion: boolean) => {
    const [animClass, setAnimClass] = useState<string | null>(null);
    const [key, setKey] = useState(0);
    const prevStatsRef = useRef<number>(0);
    const prevIdRef = useRef<number | null>(null);
    const lastSignatureRef = useRef<string>('');

    const statsSignature = pokemon ? JSON.stringify(pokemon.statStages || {}) : '';

    useEffect(() => {
        if (reducedMotion || !pokemon) {
            setAnimClass(null);
            return;
        }

        const currentSum = Object.values(pokemon.statStages || {}).reduce((a, b) => a + b, 0);
        let timer: ReturnType<typeof setTimeout> | undefined;

        if (prevIdRef.current !== pokemon.id) {
            prevIdRef.current = pokemon.id;
            prevStatsRef.current = currentSum;
            lastSignatureRef.current = statsSignature;
            setAnimClass(null);
            return;
        }

        const trigger = (className: string) => {
            setAnimClass(className);
            setKey(k => k + 1);
            timer = setTimeout(() => setAnimClass(null), 1600);
        };

        if (currentSum > prevStatsRef.current) {
            trigger('anim-stat-boost');
        } else if (currentSum < prevStatsRef.current) {
            trigger('anim-stat-drop');
        } else if (statsSignature !== lastSignatureRef.current) {
            trigger('anim-stat-boost');
        }

        prevStatsRef.current = currentSum;
        lastSignatureRef.current = statsSignature;

        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [pokemon, statsSignature, reducedMotion]);

    return { animClass, key };
};
