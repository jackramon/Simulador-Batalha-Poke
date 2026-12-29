import React, { useEffect, useRef, useState } from 'react';
import { TYPE_COLORS } from '../../data/types';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import './teraEffect.css';

/**
 * Efeito visual da Terastalização sobre o sprite atual — não existe sprite
 * terastalizado em nenhuma API, então tudo é camada/efeito sobre a imagem que
 * já está na tela (a imagem original nunca é trocada nem recriada aqui, o que
 * preserva animação, shiny e sprites de costas).
 *
 * Componente ÚNICO usado nos dois lugares: o sprite da cena de batalha
 * (`variant="scene"`, com anel no chão) e a imagem central do card
 * (`variant="card"`, coroa menor contida no círculo, partículas discretas).
 * Só apresentação: nenhum timer de batalha, PRNG ou regra é tocado — o único
 * timer é o da classe de transformação, removido ao fim da animação.
 */

/** Id oficial do tipo na PokeAPI; os ícones vivem em `sprites/types/generation-ix/scarlet-violet/Tera/<id>.png` no repositório PokeAPI/sprites. */
export const TERA_TYPE_ICON_IDS: Record<string, number> = {
    normal: 1, fighting: 2, flying: 3, poison: 4, ground: 5, rock: 6, bug: 7,
    ghost: 8, steel: 9, fire: 10, water: 11, grass: 12, electric: 13, psychic: 14,
    ice: 15, dragon: 16, dark: 17, fairy: 18, stellar: 19,
};

const TERA_ICON_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/types/generation-ix/scarlet-violet/Tera';

export const getTeraTypeIconUrl = (teraType?: string | null): string | null => {
    if (!teraType) return null;
    const id = TERA_TYPE_ICON_IDS[teraType];
    return id ? `${TERA_ICON_BASE}/${id}.png` : null;
};

export interface TeraEffectProps {
    /** Só renderiza (e só anima) quando o Pokémon está terastalizado. */
    active?: boolean;
    teraType?: string | null;
    /** Sprite atual exibido por baixo; é ele que recorta o corpo de cristal pela silhueta (alfa). */
    spriteUrl?: string | null;
    variant?: 'scene' | 'card';
    /** Espelha só o corpo de cristal quando o sprite por baixo está espelhado (P1 de costas / card do jogador). */
    mirrored?: boolean;
}

interface ParticleSlot {
    left: number;
    size: number;
    duration: number;
    delay: number;
}

/** Posições determinísticas (sem sorteio): as mesmas em toda renderização/batalha. */
const SCENE_PARTICLES: ParticleSlot[] = [
    { left: 6, size: 9, duration: 3.4, delay: -0.4 },
    { left: 15, size: 7, duration: 4.1, delay: -1.7 },
    { left: 25, size: 11, duration: 3.1, delay: -2.3 },
    { left: 36, size: 7, duration: 4.6, delay: -0.9 },
    { left: 47, size: 9, duration: 3.7, delay: -2.8 },
    { left: 58, size: 7, duration: 4.3, delay: -1.2 },
    { left: 68, size: 10, duration: 3.3, delay: -2.0 },
    { left: 78, size: 7, duration: 4.8, delay: -0.6 },
    { left: 87, size: 9, duration: 3.9, delay: -1.5 },
    { left: 94, size: 7, duration: 4.4, delay: -2.6 },
];

const CARD_PARTICLES: ParticleSlot[] = [
    { left: 14, size: 6, duration: 4.6, delay: -0.8 },
    { left: 32, size: 7, duration: 5.2, delay: -2.1 },
    { left: 50, size: 6, duration: 4.8, delay: -1.4 },
    { left: 68, size: 7, duration: 5.5, delay: -2.7 },
    { left: 85, size: 6, duration: 4.4, delay: -0.3 },
];

const RISE_SHARD_LEFTS = [22, 50, 78];
const TRANSFORM_MS = 1100;

/** Coroa de cristal: três pontas facetadas, faixa inferior e gemas; o ícone Tera do tipo vai sobre a gema central. */
const TeraCrown: React.FC<{ stellar: boolean }> = ({ stellar }) => (
    <svg className="tera-crown-svg" viewBox="0 0 100 66" aria-hidden="true" focusable="false">
        <path
            className="tera-crown-body"
            d="M8 54 L14 20 L32 38 L50 10 L68 38 L86 20 L92 54 Z"
        />
        <path className="tera-crown-facet" d="M14 20 L32 38 L50 10 L50 54 L32 54 Z" />
        <path className="tera-crown-facet" d="M86 20 L68 38 L50 10 L50 54 L68 54 Z" />
        <rect className="tera-crown-band" x="8" y="52" width="84" height="9" rx="3" />
        <circle className="tera-crown-gem tera-crown-gem--1" cx="14" cy="18" r="3.4" />
        <circle className="tera-crown-gem tera-crown-gem--2" cx="50" cy="8" r="4" />
        <circle className="tera-crown-gem tera-crown-gem--3" cx="86" cy="18" r="3.4" />
        <circle className="tera-crown-center-gem" cx="50" cy="36" r="12" />
        {stellar && (
            <>
                <circle className="tera-crown-rainbow tera-crown-rainbow--1" cx="26" cy="46" r="2.4" />
                <circle className="tera-crown-rainbow tera-crown-rainbow--2" cx="50" cy="48" r="2.4" />
                <circle className="tera-crown-rainbow tera-crown-rainbow--3" cx="74" cy="46" r="2.4" />
            </>
        )}
    </svg>
);

export const TeraEffect: React.FC<TeraEffectProps> = ({
    active = false,
    teraType,
    spriteUrl,
    variant = 'scene',
    mirrored = false,
}) => {
    const reducedMotion = usePrefersReducedMotion();
    const wasActiveRef = useRef(active);
    const [transforming, setTransforming] = useState(false);

    // A animação de transformação só dispara na transição real false → true
    // com o componente já montado (a mesma mudança de estado monta o efeito
    // na cena e no card no mesmo commit). Montar já terastalizado — batalha
    // restaurada, troca de tamanho da cena — não repete o flash.
    useEffect(() => {
        const wasActive = wasActiveRef.current;
        wasActiveRef.current = active;
        if (!active) {
            setTransforming(false);
            return undefined;
        }
        if (wasActive || reducedMotion) return undefined;
        setTransforming(true);
        const timer = setTimeout(() => setTransforming(false), TRANSFORM_MS);
        return () => clearTimeout(timer);
    }, [active, reducedMotion]);

    if (!active || !teraType) return null;

    const stellar = teraType === 'stellar';
    const color = TYPE_COLORS[teraType] ?? '#ffffff';
    const iconUrl = getTeraTypeIconUrl(teraType);
    const particles = variant === 'card' ? CARD_PARTICLES : SCENE_PARTICLES;

    const rootClass = [
        'tera-effect',
        `tera-effect--${variant}`,
        stellar ? 'tera-effect--stellar' : '',
        transforming && !reducedMotion ? 'tera-effect--transforming' : '',
        reducedMotion ? 'tera-effect--static' : '',
    ].filter(Boolean).join(' ');

    const rootStyle = {
        '--tera-color': color,
        ...(spriteUrl ? { '--tera-sprite': `url("${spriteUrl.replace(/"/g, '%22')}")` } : {}),
    } as React.CSSProperties;

    return (
        <span
            className={rootClass}
            style={rootStyle}
            data-tera-effect=""
            data-tera-type={teraType}
            data-tera-variant={variant}
            data-tera-transforming={transforming && !reducedMotion ? 'true' : 'false'}
            aria-hidden="true"
        >
            {variant === 'scene' && <span className="tera-ring" />}

            {spriteUrl && (
                <span className={`tera-crystal${stellar ? ' tera-crystal--stellar' : ''}${mirrored ? ' tera-crystal--mirrored' : ''}`} style={rootStyle}>
                    <span className="tera-crystal-shine" />
                </span>
            )}

            <span className="tera-flash" />

            {RISE_SHARD_LEFTS.map((left, i) => (
                <span
                    key={left}
                    className="tera-rise-shard"
                    style={{ left: `${left}%`, animationDelay: `${i * 0.15}s` } as React.CSSProperties}
                />
            ))}

            {particles.map((p, i) => (
                <span
                    key={i}
                    className="tera-particle"
                    aria-hidden="true"
                    style={{
                        '--tera-particle-left': `${p.left}%`,
                        '--tera-particle-size': `${p.size}px`,
                        animationDuration: `${p.duration}s`,
                        animationDelay: `${p.delay}s`,
                    } as React.CSSProperties}
                />
            ))}

            <span className={`tera-crown${stellar ? ' tera-crown--stellar' : ''}`}>
                <span className="tera-crown-sway">
                    <TeraCrown stellar={stellar} />
                    {iconUrl && (
                        <img
                            className="tera-crown-icon"
                            src={iconUrl}
                            alt=""
                            aria-hidden="true"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                    )}
                </span>
            </span>
        </span>
    );
};
