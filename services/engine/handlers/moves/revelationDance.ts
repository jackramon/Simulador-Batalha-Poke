import { Pokemon } from '../../../../types';

/**
 * Lógica para o movimento Dança da Revelação (Revelation Dance).
 * Efeito oficial: o golpe assume o tipo do usuário. Terastallizado, o tipo
 * do usuário é o tipo Tera.
 */
export function getEffectiveType(attacker: Pokemon): string {
    if (attacker.isTerastallized && attacker.teraType) return attacker.teraType;
    return attacker.types[0] ?? 'normal';
}
