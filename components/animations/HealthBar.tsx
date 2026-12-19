import React, { useEffect, useRef, useState } from 'react';
import {
    HP_ANIM_MS,
    HP_DROP_DELAY_MS,
    HP_GHOST_DELAY_MS,
    HP_GHOST_MS,
    HP_TICK_MS,
    interpolateHp,
} from './animationTimeline';

export interface AnimatedHealthBarProps {
    hp: number;
    maxHp: number;
    reducedMotion?: boolean;
    /** Muda quando o Pokémon muda: evita animar a barra do Pokémon anterior. */
    identity?: string | number;
}

interface HpView {
    displayed: number;
    ghost: number;
}

const clampHp = (value: number, maxHp: number): number => {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(maxHp, value));
};

const percentOf = (value: number, maxHp: number): number => {
    if (maxHp <= 0) return 0;
    return Math.max(0, Math.min(100, (value / maxHp) * 100));
};

/**
 * Barra de HP com descida progressiva e "ghost bar" atrasada.
 *
 * A largura é controlada por estado (sem `transition: width`), então uma perda
 * de HP nunca anima para cima por transição CSS equivocada. Em cura ou troca de
 * Pokémon os valores saltam direto para o alvo; com movimento reduzido não há
 * intervalos nem atrasos pendentes.
 */
export const AnimatedHealthBar: React.FC<AnimatedHealthBarProps> = ({
    hp,
    maxHp,
    reducedMotion = false,
    identity,
}) => {
    const targetHp = clampHp(hp, maxHp);
    const safeMax = Number.isFinite(maxHp) ? Math.max(0, maxHp) : 0;
    const [view, setView] = useState<HpView>(() => ({ displayed: targetHp, ghost: targetHp }));
    const displayedRef = useRef(targetHp);
    const ghostRef = useRef(targetHp);
    const identityRef = useRef<string | number | undefined>(identity);

    useEffect(() => {
        const sameIdentity = identityRef.current === identity;
        identityRef.current = identity;
        const fromDisplayed = displayedRef.current;
        const fromGhost = ghostRef.current;
        const snap = () => {
            displayedRef.current = targetHp;
            ghostRef.current = targetHp;
            setView({ displayed: targetHp, ghost: targetHp });
        };

        // Cura, troca de Pokémon ou movimento reduzido: sem animação de descida.
        if (reducedMotion || !sameIdentity || targetHp >= fromDisplayed) {
            snap();
            return;
        }

        let elapsed = 0;
        let ghostElapsed = 0;
        let finished = false;
        const timer = setInterval(() => {
            elapsed += HP_TICK_MS;
            ghostElapsed += HP_TICK_MS;

            const dropProgress = Math.min(1, Math.max(0, (elapsed - HP_DROP_DELAY_MS) / HP_ANIM_MS));
            const ghostProgress = Math.min(1, Math.max(0, (ghostElapsed - HP_GHOST_DELAY_MS) / HP_GHOST_MS));

            const nextDisplayed = dropProgress >= 1 ? targetHp : interpolateHp(fromDisplayed, targetHp, dropProgress);
            const nextGhost = ghostProgress >= 1 ? targetHp : interpolateHp(fromGhost, targetHp, ghostProgress);

            displayedRef.current = nextDisplayed;
            ghostRef.current = Math.max(nextDisplayed, nextGhost);
            setView({ displayed: displayedRef.current, ghost: ghostRef.current });

            if (dropProgress >= 1 && ghostProgress >= 1) {
                finished = true;
                clearInterval(timer);
            }
        }, HP_TICK_MS);

        return () => {
            if (!finished) clearInterval(timer);
        };
    }, [targetHp, safeMax, reducedMotion, identity]);

    const displayed = clampHp(view.displayed, safeMax);
    const ghost = clampHp(Math.max(displayed, view.ghost), safeMax);
    const fillPercent = percentOf(displayed, safeMax);
    const ghostPercent = percentOf(ghost, safeMax);
    const tone = fillPercent > 50 ? 'high' : fillPercent > 20 ? 'mid' : 'low';
    const shownNumber = Math.round(displayed);

    return (
        <div className="hp-block">
            <div
                className={`hp-track hp-track--${tone}`}
                data-hp-bar=""
                role="progressbar"
                aria-label="Pontos de vida"
                aria-valuemin={0}
                aria-valuemax={safeMax}
                aria-valuenow={shownNumber}
            >
                <div className="hp-ghost" data-hp-ghost="" style={{ width: `${ghostPercent}%` }} />
                <div className={`hp-fill hp-fill--${tone}`} data-hp-fill="" style={{ width: `${fillPercent}%` }} />
            </div>
            <span className="hp-numbers" data-hp-text="">
                {shownNumber}/{safeMax}
            </span>
        </div>
    );
};
