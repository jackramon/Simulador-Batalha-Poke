import { useEffect, useMemo, useState } from 'react';
import { computeSpriteAnchor, type SpriteFootprint } from './spriteGeometry';
import { getFootprintMeasurement, isFootprintMeasurementSupported } from './spriteFootprint';

/**
 * Ancoragem do sprite terrestre (UX-14):
 * - mede a pegada do PNG atual de forma assíncrona e cacheada por URL;
 * - mudar de URL invalida o resultado anterior no mesmo render (sem flash de
 *   sombra velha) e respostas atrasadas de URLs antigas são descartadas;
 * - falha/CORS mantém o sprite visível e devolve estado pendente, que oculta
 *   a sombra no CSS (nunca mostra sombra desancorada).
 */
export type SpriteAnchorStatus = 'idle' | 'pending' | 'ready' | 'failed';

export interface SpriteAnchorState {
    status: SpriteAnchorStatus;
    /** Base opaca no contêiner, em fração 0..1 (presente só quando pronta). */
    baseFromBottom?: number;
    /** Centro do pé no contêiner, já refletido para P1, em fração 0..1. */
    footX?: number;
}

interface StoredMeasurement {
    url: string;
    footprint: SpriteFootprint | null;
}

export const useSpriteAnchor = (
    spriteUrl: string | null,
    mirrored: boolean,
    enabled: boolean,
): SpriteAnchorState => {
    const supported = isFootprintMeasurementSupported();
    const [stored, setStored] = useState<StoredMeasurement | null>(null);

    useEffect(() => {
        if (!enabled || !spriteUrl || !supported) return;
        let cancelled = false;
        getFootprintMeasurement(spriteUrl)
            .then((footprint) => {
                if (cancelled) return;
                setStored({ url: spriteUrl, footprint });
            })
            .catch(() => {
                if (cancelled) return;
                setStored({ url: spriteUrl, footprint: null });
            });
        return () => {
            cancelled = true;
        };
    }, [enabled, spriteUrl, supported]);

    const anchor = useMemo(() => {
        if (!enabled || !spriteUrl || !supported) return null;
        // Comparação por URL no próprio render: URL nova nunca usa medição antiga.
        if (!stored || stored.url !== spriteUrl || !stored.footprint) return null;
        return computeSpriteAnchor(stored.footprint, { mirrored });
    }, [enabled, spriteUrl, supported, stored, mirrored]);

    if (!enabled) return { status: 'idle' };
    if (!spriteUrl || !supported) return { status: 'failed' };
    if (stored && stored.url === spriteUrl && !stored.footprint) return { status: 'failed' };
    if (!anchor) return { status: 'pending' };
    return { status: 'ready', baseFromBottom: anchor.baseFromBottom, footX: anchor.footX };
};
