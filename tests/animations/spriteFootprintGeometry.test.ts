import { describe, expect, it } from 'vitest';
import {
    GROUND_CONTACT_LINE,
    SPRITE_ALPHA_THRESHOLD,
    computeSpriteAnchor,
    formatPercentVariable,
    measureFootprint,
} from '../../components/animations/spriteGeometry';
import { loadSpriteFixture } from '../utils/pngFixtures';

/**
 * UX-14 — geometria pura do apoio dos Pokémon terrestres.
 * Os testes leem PNGs-fixture reais (padding inferior de 28%, 8%, 0%, sprite
 * assimétrico e imagens não quadradas com letterbox) e verificam que, após o
 * deslocamento calculado, a base opaca coincide com a linha de contato do chão
 * (centro vertical da sombra) e o centro do pé coincide com o eixo da sombra.
 */

const SHADOW_BOTTOM = 0.01;
const SHADOW_HEIGHT = 0.13;
const shadowCenterFromBottom = SHADOW_BOTTOM + SHADOW_HEIGHT / 2;
const RENDERED_HEIGHT_PX = 176; // maior sprite P1 no maximizado (referência de gap visível)

const measureFixture = (name: string) => {
    const png = loadSpriteFixture(name);
    const footprint = measureFootprint(png.data, png.width, png.height, SPRITE_ALPHA_THRESHOLD);
    expect(footprint, `medição nula para ${name}`).toBeTruthy();
    return footprint!;
};

describe('spriteGeometry — medição da pegada em PNGs reais', () => {
    it('mede a base opaca e o centro do pé com padding inferior de 28%, 8% e 0%', () => {
        const pad28 = measureFixture('pad28.png');
        expect(pad28.imageWidth).toBe(100);
        expect(pad28.imageHeight).toBe(100);
        expect(pad28.baseFromBottom).toBeCloseTo(0.28, 6);
        expect(pad28.footX).toBeCloseTo(0.5, 6);

        const pad08 = measureFixture('pad08.png');
        expect(pad08.baseFromBottom).toBeCloseTo(0.08, 6);
        expect(pad08.footX).toBeCloseTo(0.5, 6);

        const pad00 = measureFixture('pad00.png');
        expect(pad00.baseFromBottom).toBeCloseTo(0, 6);
        expect(pad00.footX).toBeCloseTo(0.5, 6);
    });

    it('usa a faixa inferior (não a silhueta inteira) e ignora alfa abaixo do limiar', () => {
        const assimetrico = measureFixture('assimetrico.png');
        // Pé estreito à direita (x 70..79 => centro 0.75); a silhueta inteira daria ~0.51.
        expect(assimetrico.footX).toBeCloseTo(0.75, 6);
        expect(assimetrico.footX).toBeGreaterThan(0.7);
        // O pixel de alfa 20 em y=95 (abaixo dos pés) não pode puxar a base: 10 linhas transparentes reais.
        expect(assimetrico.baseFromBottom).toBeCloseTo(0.1, 6);
    });

    it('retorna null para imagem totalmente transparente', () => {
        const transparente = new Uint8Array(10 * 10 * 4).fill(0);
        expect(measureFootprint(transparente, 10, 10)).toBeNull();
    });
});

describe('spriteGeometry — conversão para o contêiner e linha de contato', () => {
    it('linha de contato é o centro vertical da sombra grounded (bottom 1% + 13%/2 = 7,5%)', () => {
        expect(GROUND_CONTACT_LINE).toBeCloseTo(shadowCenterFromBottom, 6);
        expect(GROUND_CONTACT_LINE).toBeCloseTo(0.075, 6);
    });

    it('após o deslocamento, a base opaca fica exatamente na linha de contato (28%, 8% e 0%)', () => {
        for (const [name, expectedBase] of [
            ['pad28.png', 0.28],
            ['pad08.png', 0.08],
            ['pad00.png', 0],
        ] as const) {
            const footprint = measureFixture(name);
            const anchor = computeSpriteAnchor(footprint, { mirrored: false });
            expect(anchor.baseFromBottom).toBeCloseTo(expectedBase, 6);
            expect(anchor.drop).toBeCloseTo(expectedBase - GROUND_CONTACT_LINE, 6);
            // A base depois de descer pelo drop coincide com o centro da sombra.
            expect(anchor.baseAfterDrop).toBeCloseTo(GROUND_CONTACT_LINE, 6);
            expect(anchor.baseAfterDrop * RENDERED_HEIGHT_PX).toBeCloseTo(
                shadowCenterFromBottom * RENDERED_HEIGHT_PX,
                6,
            );
        }
    });

    it('teste que falharia sem a correção: padding de 28% deixa vão visível entre pés e sombra', () => {
        const footprint = measureFixture('pad28.png');
        // Sem deslocamento (só `align-items: flex-end`/`object-fit: contain`), a base opaca
        // fica a 28% da base contra o centro da sombra a 7,5% — vão de 20,5% da altura.
        const vaoAntigo = footprint.baseFromBottom - shadowCenterFromBottom;
        expect(vaoAntigo * RENDERED_HEIGHT_PX).toBeGreaterThan(2); // ~36px no P1 maximizado

        // Com a correção geométrica o vão zera (tolerância de 2px no smoke real).
        const anchor = computeSpriteAnchor(footprint, { mirrored: false });
        const vaoDepois = (anchor.baseFromBottom - anchor.drop - shadowCenterFromBottom) * RENDERED_HEIGHT_PX;
        expect(Math.abs(vaoDepois)).toBeLessThan(0.000001);
    });

    it('reflete o centro do pé no lado P1 espelhado e mantém o eixo no lado não espelhado', () => {
        const footprint = measureFixture('assimetrico.png');
        const normal = computeSpriteAnchor(footprint, { mirrored: false });
        const espelhado = computeSpriteAnchor(footprint, { mirrored: true });
        expect(normal.footX).toBeCloseTo(0.75, 6);
        expect(espelhado.footX).toBeCloseTo(0.25, 6);
        // A base não muda com o espelhamento.
        expect(espelhado.baseFromBottom).toBeCloseTo(normal.baseFromBottom, 6);
        expect(espelhado.baseAfterDrop).toBeCloseTo(GROUND_CONTACT_LINE, 6);
    });

    it('imagem não quadrada com letterbox vertical (40x20) converte base e pé para a caixa quadrada', () => {
        const footprint = measureFixture('larga40x20.png');
        expect(footprint.baseFromBottom).toBeCloseTo(0.2, 6);
        // Opaco em x 0..9 de 40 => centro 5/40 = 0.125.
        expect(footprint.footX).toBeCloseTo(0.125, 6);

        const anchor = computeSpriteAnchor(footprint, { mirrored: false });
        // object-fit: contain em caixa quadrada: conteúdo 100% x 50%, deslocado 25% para cima.
        expect(anchor.baseFromBottom).toBeCloseTo(0.25 + 0.2 * 0.5, 6);
        expect(anchor.footX).toBeCloseTo(0.125, 6);
        expect(anchor.baseAfterDrop).toBeCloseTo(GROUND_CONTACT_LINE, 6);

        const espelhado = computeSpriteAnchor(footprint, { mirrored: true });
        expect(espelhado.footX).toBeCloseTo(0.875, 6);
    });

    it('imagem não quadrada com letterbox horizontal (20x40) desloca o eixo do pé', () => {
        const footprint = measureFixture('alta20x40.png');
        expect(footprint.baseFromBottom).toBeCloseTo(0, 6);
        expect(footprint.footX).toBeCloseTo(0.25, 6);

        const anchor = computeSpriteAnchor(footprint, { mirrored: false });
        // Conteúdo 50% x 100%, deslocado 25% à direita.
        expect(anchor.footX).toBeCloseTo(0.25 + 0.25 * 0.5, 6);
        expect(anchor.baseFromBottom).toBeCloseTo(0, 6);
        expect(anchor.drop).toBeCloseTo(-GROUND_CONTACT_LINE, 6);
        expect(anchor.baseAfterDrop).toBeCloseTo(GROUND_CONTACT_LINE, 6);

        const espelhado = computeSpriteAnchor(footprint, { mirrored: true });
        expect(espelhado.footX).toBeCloseTo(1 - (0.25 + 0.25 * 0.5), 6);
    });

    it('formata variáveis CSS percentuais normalizadas para o contêiner', () => {
        expect(formatPercentVariable(0.28)).toBe('28%');
        expect(formatPercentVariable(0.075)).toBe('7.5%');
        expect(formatPercentVariable(0.5)).toBe('50%');
        expect(formatPercentVariable(0.123456)).toBe('12.346%');
    });
});
