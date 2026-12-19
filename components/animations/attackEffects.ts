/**
 * Mapa declarativo dos efeitos de ataque.
 *
 * O tipo do golpe orienta cor/forma do projétil ou feixe; golpes específicos
 * podem sobrescrever o descritor por nome sem espalhar `if (move.name === ...)`
 * pelo componente principal. Nada aqui consome PRNG.
 */

export type AttackEffectKind = 'physical' | 'orb' | 'projectile' | 'beam';
export type AttackEffectShape = 'body' | 'orb' | 'blob' | 'shard' | 'beam';

export interface AttackEffectDescriptor {
    kind: AttackEffectKind;
    /** Categoria visual (usada em `data-move-type` e na paleta). */
    type: string;
    color: string;
    coreColor: string;
    particleColor: string;
    shape: AttackEffectShape;
}

const define = (
    kind: AttackEffectKind,
    type: string,
    color: string,
    coreColor: string,
    particleColor: string,
    shape: AttackEffectShape,
): AttackEffectDescriptor => ({ kind, type, color, coreColor, particleColor, shape });

/** Paleta e formato por tipo elemental (categorias principais + genéricos). */
export const SPECIAL_ATTACK_EFFECTS: Record<string, AttackEffectDescriptor> = {
    fire: define('projectile', 'fire', '#f97316', '#fff7ed', '#dc2626', 'orb'),
    water: define('projectile', 'water', '#38bdf8', '#e0f2fe', '#0369a1', 'blob'),
    grass: define('projectile', 'grass', '#4ade80', '#f0fdf4', '#15803d', 'orb'),
    electric: define('beam', 'electric', '#facc15', '#fefce8', '#f59e0b', 'beam'),
    ice: define('projectile', 'ice', '#7dd3fc', '#ffffff', '#0ea5e9', 'shard'),
    dark: define('orb', 'dark', '#6d28d9', '#1e1b4b', '#a855f7', 'orb'),
    psychic: define('beam', 'psychic', '#e879f9', '#fdf4ff', '#a21caf', 'beam'),
    dragon: define('beam', 'dragon', '#6366f1', '#eef2ff', '#4338ca', 'beam'),
    normal: define('orb', 'normal', '#e2e8f0', '#ffffff', '#94a3b8', 'orb'),
    // Tipos fora do núcleo continuam com fallback coerente (sem virar "normal" sem cor).
    poison: define('projectile', 'poison', '#a855f7', '#f3e8ff', '#7e22ce', 'blob'),
    ghost: define('orb', 'dark', '#6d28d9', '#1e1b4b', '#a855f7', 'orb'),
    fairy: define('projectile', 'fairy', '#f9a8d4', '#fff1f2', '#db2777', 'orb'),
    fighting: define('orb', 'fighting', '#f97316', '#fff7ed', '#b91c1c', 'orb'),
    ground: define('projectile', 'ground', '#d97706', '#fef3c7', '#92400e', 'blob'),
    rock: define('projectile', 'rock', '#a8a29e', '#f5f5f4', '#57534e', 'shard'),
    steel: define('orb', 'steel', '#94a3b8', '#f8fafc', '#475569', 'orb'),
    flying: define('beam', 'flying', '#93c5fd', '#eff6ff', '#3b82f6', 'beam'),
    bug: define('projectile', 'bug', '#a3e635', '#f7fee7', '#4d7c0f', 'orb'),
};

/** Overrides por golpe: preservam a identidade visual já conhecida. */
export const MOVE_EFFECT_OVERRIDES: Record<string, AttackEffectDescriptor> = {
    'energy-ball': define('orb', 'grass', '#4ade80', '#ffffff', '#16a34a', 'orb'),
    'shadow-ball': define('orb', 'dark', '#9333ea', '#1a1a1a', '#581c87', 'orb'),
    'sludge-bomb': define('projectile', 'poison', '#a855f7', '#4a044e', '#7e22ce', 'blob'),
    'solar-beam': define('beam', 'grass', '#fde047', '#ffffff', '#f59e0b', 'beam'),
    'solar-blade': define('beam', 'grass', '#fde047', '#ffffff', '#f59e0b', 'beam'),
    'aura-sphere': define('orb', 'fighting', '#fb923c', '#fff7ed', '#c2410c', 'orb'),
    'ice-beam': define('beam', 'ice', '#7dd3fc', '#ffffff', '#0ea5e9', 'beam'),
    'thunderbolt': define('beam', 'electric', '#facc15', '#fef08a', '#f59e0b', 'beam'),
    'thunder-shock': define('beam', 'electric', '#facc15', '#fef08a', '#f59e0b', 'beam'),
    'flamethrower': define('projectile', 'fire', '#f97316', '#fff7ed', '#dc2626', 'orb'),
    'water-pulse': define('projectile', 'water', '#38bdf8', '#e0f2fe', '#0369a1', 'blob'),
};

const FALLBACK_DESCRIPTOR = SPECIAL_ATTACK_EFFECTS.normal;

const PHYSICAL_DESCRIPTOR: AttackEffectDescriptor = define(
    'physical',
    'normal',
    '#f8fafc',
    '#ffffff',
    '#94a3b8',
    'body',
);

export interface AttackDescriptorInput {
    moveClass?: string;
    moveType?: string;
    moveName?: string;
}

/**
 * Resolve o efeito visual de um golpe.
 * - físico → corpo do atacante avança (sem projétil);
 * - status → sem efeito de ataque;
 * - especial → override por nome ou paleta por tipo (fallback genérico normal).
 */
export const getAttackDescriptor = ({ moveClass, moveType, moveName }: AttackDescriptorInput): AttackEffectDescriptor | null => {
    if (moveClass === 'status') return null;
    if (moveClass === 'physical') return PHYSICAL_DESCRIPTOR;

    if (moveName && MOVE_EFFECT_OVERRIDES[moveName]) {
        return MOVE_EFFECT_OVERRIDES[moveName];
    }
    const type = (moveType || 'normal').toLowerCase();
    const byType = SPECIAL_ATTACK_EFFECTS[type];
    if (byType) return byType;
    return { ...FALLBACK_DESCRIPTOR, type: 'normal' };
};
