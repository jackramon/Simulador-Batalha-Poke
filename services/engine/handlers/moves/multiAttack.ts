import { Pokemon } from '../../../../types';

const PLATE_TYPES: Record<string, string> = {
    'flame-plate': 'fire', 'splash-plate': 'water', 'zap-plate': 'electric',
    'meadow-plate': 'grass', 'icicle-plate': 'ice', 'fist-plate': 'fighting',
    'toxic-plate': 'poison', 'earth-plate': 'ground', 'sky-plate': 'flying',
    'mind-plate': 'psychic', 'insect-plate': 'bug', 'stone-plate': 'rock',
    'spooky-plate': 'ghost', 'draco-plate': 'dragon', 'dread-plate': 'dark',
    'iron-plate': 'steel', 'pixie-plate': 'fairy',
};

// Memórias do Silvally (mesmos tipos do mapa do Sistema RKS).
const MEMORY_TYPES: Record<string, string> = {
    'fighting-memory': 'fighting', 'flying-memory': 'flying', 'poison-memory': 'poison',
    'ground-memory': 'ground', 'rock-memory': 'rock', 'bug-memory': 'bug',
    'ghost-memory': 'ghost', 'steel-memory': 'steel', 'fire-memory': 'fire',
    'water-memory': 'water', 'grass-memory': 'grass', 'electric-memory': 'electric',
    'psychic-memory': 'psychic', 'ice-memory': 'ice', 'dragon-memory': 'dragon',
    'dark-memory': 'dark', 'fairy-memory': 'fairy',
};

/**
 * Lógica para o movimento Ataque Múltiplo (Multi-Attack).
 * Efeito oficial: o tipo é o da Placa ou Memória segurada; sem item
 * apropriado, é Normal. Poder fixo de 120.
 */
export function getEffectiveType(attacker: Pokemon): string {
    const item = attacker.heldItem ?? '';
    return PLATE_TYPES[item] ?? MEMORY_TYPES[item] ?? 'normal';
}
