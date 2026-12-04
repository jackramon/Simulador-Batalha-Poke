import { Pokemon, Move } from '../../../../types';

/**
 * Lógica para a habilidade Pele Milagrosa (Wonder Skin).
 * Regra Oficial: golpes de STATUS usados CONTRA o portador têm a precisão efetiva limitada a 50%.
 * Não altera golpes de dano, golpes que o portador usa em si mesmo ou no campo, nem precisão
 * infinita (que continua acertando). Mold Breaker/Teravolt/Turboblaze, Mycelium Might e
 * supressões (Gás Neutralizante/Ácido Gástrico) são resolvidos pelo chamador em `ignoresAbilities`.
 */
export function modifyAccuracy(
    accuracy: number | '∞',
    move: Move,
    defender: Pokemon,
    ignoresAbilities: boolean,
    targetsDefender: boolean = true
): number | '∞' {
    if (accuracy === '∞' || ignoresAbilities || defender.isFainted) {
        return accuracy;
    }

    // Só vale para golpes de status que tenham o portador como alvo.
    if (!targetsDefender || defender.ability !== 'wonder-skin' || move.damageClass !== 'status') {
        return accuracy;
    }

    // A precisão efetiva nunca sobe: apenas é limitada a 50%.
    if (typeof accuracy !== 'number' || accuracy <= 50) {
        return accuracy;
    }

    return 50;
}
