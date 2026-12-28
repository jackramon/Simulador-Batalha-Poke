import { Pokemon } from '../../../../types';

const DRIVE_TYPES: Record<string, string> = {
    'burn-drive': 'fire',
    'douse-drive': 'water',
    'shock-drive': 'electric',
    'chill-drive': 'ice',
};

/**
 * Lógica para o movimento Techno Explosão (Techno Blast).
 * Efeito oficial: o tipo é o do Drive segurado e o poder é 120 com Drive
 * (100 sem). Consumido por resolveEffectiveType (pipeline) e pela rota por
 * nome em calculateBasePower — a leitura do tipo pelo poder precisa da rota
 * por nome porque o pipeline já reescreve move.type para o tipo efetivo.
 */
export function getEffectiveType(attacker: Pokemon): string {
    return DRIVE_TYPES[attacker.heldItem ?? ''] ?? 'normal';
}

export function getPower(attacker: Pokemon): number {
    return DRIVE_TYPES[attacker.heldItem ?? ''] ? 120 : 100;
}
