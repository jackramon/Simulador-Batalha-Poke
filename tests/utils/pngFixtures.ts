import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

/**
 * Decodificador PNG mínimo (8 bits, RGBA, sem entrelaçamento, filtro 0) para
 * as fixtures de sprite dos testes de geometria. As fixtures são PNGs reais
 * gravados em `tests/fixtures/sprites/`.
 */
export interface PngFixture {
    width: number;
    height: number;
    data: Uint8Array;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export const decodePngFixture = (buffer: Buffer): PngFixture => {
    for (let i = 0; i < PNG_SIGNATURE.length; i++) {
        if (buffer[i] !== PNG_SIGNATURE[i]) {
            throw new Error('assinatura PNG inválida na fixture');
        }
    }
    let offset = 8;
    let width = 0;
    let height = 0;
    let colorType = -1;
    const idatChunks: Buffer[] = [];
    while (offset < buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.toString('ascii', offset + 4, offset + 8);
        const data = buffer.subarray(offset + 8, offset + 8 + length);
        if (type === 'IHDR') {
            width = data.readUInt32BE(0);
            height = data.readUInt32BE(4);
            const bitDepth = data[8];
            colorType = data[9];
            const interlace = data[12];
            if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
                throw new Error('fixture PNG fora do formato suportado (RGBA 8 bits sem entrelaçamento)');
            }
        } else if (type === 'IDAT') {
            idatChunks.push(Buffer.from(data));
        } else if (type === 'IEND') {
            break;
        }
        offset += length + 12;
    }
    const raw = inflateSync(Buffer.concat(idatChunks));
    const stride = width * 4 + 1;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * stride];
        if (filter !== 0) throw new Error(`filtro PNG não suportado: ${filter}`);
        rgba.set(raw.subarray(y * stride + 1, y * stride + 1 + width * 4), y * width * 4);
    }
    return { width, height, data: rgba };
};

export const loadSpriteFixture = (name: string): PngFixture => {
    const path = join(process.cwd(), 'tests/fixtures/sprites', name);
    return decodePngFixture(readFileSync(path));
};
