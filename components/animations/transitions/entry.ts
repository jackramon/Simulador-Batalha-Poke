import { CSSProperties } from 'react';

/** Aparição (entrada) do Pokémon na troca: fade + escala a partir do ponto de envio. */
export const getEntryAnimation = (_isPlayer: boolean): { className: string; style: CSSProperties } => {
    return { className: 'switch-enter', style: {} };
};
