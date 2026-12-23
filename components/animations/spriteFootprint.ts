import { measureFootprint, SPRITE_ALPHA_THRESHOLD, type SpriteFootprint } from './spriteGeometry';

/**
 * Medição em runtime da pegada do sprite (UX-14), cacheada por URL.
 * Usa canvas/ImageBitmap sobre o PNG atual; `raw.githubusercontent.com` envia
 * `Access-Control-Allow-Origin: *`, então o fetch CORS funciona. Qualquer
 * falha (CORS, rede, canvas indisponível) retorna `null` — nunca impede o
 * carregamento da arte; o chamador esconde a sombra até haver medição válida.
 */

interface RgbaImage {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

const measurementCache = new Map<string, Promise<SpriteFootprint | null>>();
let supportChecked: boolean | null = null;

/** Verifica se o ambiente suporta canvas 2D + getImageData (falso em happy-dom/SSR). */
export const isFootprintMeasurementSupported = (): boolean => {
    if (supportChecked !== null) return supportChecked;
    if (typeof document === 'undefined') {
        supportChecked = false;
        return supportChecked;
    }
    try {
        const canvas = document.createElement('canvas');
        const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        supportChecked = !!ctx && typeof ctx.getImageData === 'function';
    } catch {
        supportChecked = false;
    }
    return supportChecked;
};

const decodeBlobToImageData = async (blob: Blob): Promise<RgbaImage | null> => {
    if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(blob);
        try {
            const width = bitmap.width;
            const height = bitmap.height;
            if (!width || !height) return null;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return null;
            ctx.drawImage(bitmap, 0, 0);
            const imageData = ctx.getImageData(0, 0, width, height);
            return { data: imageData.data, width, height };
        } finally {
            if (typeof bitmap.close === 'function') bitmap.close();
        }
    }

    // Fallback sem createImageBitmap: <img> + object URL.
    if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        return null;
    }
    const objectUrl = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement | null>((resolve) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => resolve(null);
            element.src = objectUrl;
        });
        if (!img) return null;
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        if (!width || !height) return null;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, width, height);
        return { data: imageData.data, width, height };
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};

const loadSpritePixels = async (url: string): Promise<RgbaImage | null> => {
    if (!isFootprintMeasurementSupported() || typeof fetch !== 'function') return null;
    try {
        const response = await fetch(url, { mode: 'cors' });
        if (!response.ok) return null;
        const blob = await response.blob();
        return await decodeBlobToImageData(blob);
    } catch {
        return null;
    }
};

/** Mede a pegada do PNG da URL (cacheada; falha vira `null`). */
export const getFootprintMeasurement = (url: string): Promise<SpriteFootprint | null> => {
    const cached = measurementCache.get(url);
    if (cached) return cached;

    const pending = loadSpritePixels(url)
        .then((image) =>
            image ? measureFootprint(image.data, image.width, image.height, SPRITE_ALPHA_THRESHOLD) : null,
        )
        .catch(() => null);

    measurementCache.set(url, pending);
    return pending;
};

/** Limpa o cache (testes/hot reload). */
export const clearFootprintCache = (): void => {
    measurementCache.clear();
};
