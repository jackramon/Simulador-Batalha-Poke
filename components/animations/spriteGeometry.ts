/**
 * Geometria pura do apoio dos sprites terrestres (UX-14).
 *
 * Os sprites PokeAPI têm padding transparente inferior variável e centro de
 * tinta fora do centro da caixa; alinhar a borda do PNG não alinha o desenho
 * com a sombra. Este módulo mede a pegada real (base opaca + centro do pé na
 * faixa inferior) e converte as frações naturais para a caixa renderizada com
 * `object-fit: contain` (incluindo letterbox e espelhamento do P1).
 */

/** Alfa mínimo considerado opaco na medição do PNG. */
export const SPRITE_ALPHA_THRESHOLD = 32;

/** Faixa inferior (fração da altura opaca) usada para o centro do pé. */
export const SPRITE_FOOT_BAND_RATIO = 0.12;

/**
 * Linha de contato do chão, em fração da altura do contêiner do sprite.
 * Coerente com a sombra grounded: `bottom: 1%` + `height: 13% / 2` = 7,5%.
 * Constante única usada no deslocamento do desenho (CSS: `--scene-ground-line`).
 */
export const GROUND_CONTACT_LINE = 0.075;

export interface SpriteFootprint {
    imageWidth: number;
    imageHeight: number;
    /** Distância da borda inferior da imagem natural até a última linha opaca (fração da altura). */
    baseFromBottom: number;
    /** Centroide horizontal dos pixels opacos na faixa inferior (fração da largura natural). */
    footX: number;
}

export interface SpriteAnchor {
    /** Base opaca atual medida a partir da borda inferior do contêiner (fração 0..1). */
    baseFromBottom: number;
    /** Centro do pé no contêiner renderizado, já refletido quando espelhado (fração 0..1). */
    footX: number;
    /** Deslocamento para baixo necessário para a base tocar a linha de contato (fração da altura). */
    drop: number;
    /** Base opaca depois do deslocamento — deve coincidir com a linha de contato. */
    baseAfterDrop: number;
}

/**
 * Mede a pegada a partir dos pixels RGBA (canvas/ImageData).
 * - base opaca: última linha com ao menos um pixel com alfa >= threshold;
 * - centro do pé: centroide horizontal (ponderado por alfa) dos pixels opacos
 *   na faixa inferior de ~12% da altura opaca — não a silhueta inteira.
 */
export const measureFootprint = (
    data: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number,
    threshold: number = SPRITE_ALPHA_THRESHOLD,
): SpriteFootprint | null => {
    if (!data || width <= 0 || height <= 0 || data.length < width * height * 4) return null;

    const alphaAt = (x: number, y: number): number => data[(y * width + x) * 4 + 3];

    let topRow = -1;
    let bottomRow = -1;
    for (let y = 0; y < height; y++) {
        let rowHasOpaque = false;
        for (let x = 0; x < width; x++) {
            if (alphaAt(x, y) >= threshold) {
                rowHasOpaque = true;
                break;
            }
        }
        if (rowHasOpaque) {
            if (topRow === -1) topRow = y;
            bottomRow = y;
        }
    }
    if (bottomRow === -1 || topRow === -1) return null;

    const opaqueHeight = bottomRow - topRow + 1;
    const bandHeight = Math.max(1, Math.round(opaqueHeight * SPRITE_FOOT_BAND_RATIO));
    const bandStartRow = Math.max(topRow, bottomRow - bandHeight + 1);

    let weightSum = 0;
    let xWeightedSum = 0;
    for (let y = bandStartRow; y <= bottomRow; y++) {
        for (let x = 0; x < width; x++) {
            const alpha = alphaAt(x, y);
            if (alpha < threshold) continue;
            weightSum += alpha;
            xWeightedSum += alpha * (x + 0.5);
        }
    }
    if (weightSum <= 0) return null;

    const footX = xWeightedSum / weightSum / width;
    const baseFromBottom = (height - (bottomRow + 1)) / height;

    return { imageWidth: width, imageHeight: height, baseFromBottom, footX };
};

/**
 * Converte a pegada natural para o contêiner quadrado renderizado
 * (`object-fit: contain`), aplica espelhamento opcional e calcula o drop até
 * a linha de contato.
 */
export const computeSpriteAnchor = (
    footprint: SpriteFootprint,
    options: { mirrored?: boolean; groundLine?: number } = {},
): SpriteAnchor => {
    const { mirrored = false, groundLine = GROUND_CONTACT_LINE } = options;
    const { imageWidth: w, imageHeight: h } = footprint;
    if (w <= 0 || h <= 0) {
        return { baseFromBottom: groundLine, footX: 0.5, drop: 0, baseAfterDrop: groundLine };
    }

    // Contêiner quadrado (aspect-ratio 1): `contain` encaixa o lado maior em 100%.
    let contentWidth: number;
    let contentHeight: number;
    if (w >= h) {
        contentWidth = 1;
        contentHeight = h / w;
    } else {
        contentWidth = w / h;
        contentHeight = 1;
    }
    const offsetX = (1 - contentWidth) / 2;
    const offsetY = (1 - contentHeight) / 2;

    const baseFromBottom = offsetY + footprint.baseFromBottom * contentHeight;
    const footXRaw = offsetX + footprint.footX * contentWidth;
    const footX = mirrored ? 1 - footXRaw : footXRaw;
    const drop = baseFromBottom - groundLine;

    return {
        baseFromBottom,
        footX,
        drop,
        baseAfterDrop: baseFromBottom - drop,
    };
};

/** Formata uma fração (0..1) como percentual CSS normalizado (ex.: 0.28 -> "28%"). */
export const formatPercentVariable = (fraction: number): string => {
    const percent = Number((fraction * 100).toFixed(3));
    return `${percent}%`;
};
