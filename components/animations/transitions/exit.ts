import { CSSProperties } from 'react';

/** Recolhimento (saída) do Pokémon na troca: fade + escala + deslocamento. */
export const getExitAnimation = (isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: isPlayer ? 'switch-exit-p1' : 'switch-exit-p2', style: {} };
};
