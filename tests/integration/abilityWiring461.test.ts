import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// 4.6.1 — Guarda de wiring: cada uma das quatro habilidades precisa de um importador real no
// caminho ativo de produção. A presença do arquivo do handler não é evidência de funcionamento;
// esta guarda impede que voltem a ficar órfãs.

const SERVICE_ROOT = join(process.cwd(), 'services');

const collectTsFiles = (dir: string): string[] => {
  const entries = readdirSync(dir, { withFileTypes: true });
  return entries.flatMap(entry => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return collectTsFiles(fullPath);
    return entry.name.endsWith('.ts') ? [fullPath] : [];
  });
};

const serviceFiles = collectTsFiles(SERVICE_ROOT).map(path => ({
  path,
  source: readFileSync(path, 'utf8'),
}));

const importersOf = (handler: string): string[] =>
  serviceFiles
    .filter(file => !file.path.endsWith(`abilities/${handler}.ts`))
    .filter(file => new RegExp(`from '[^']*handlers/abilities/${handler}'`).test(file.source))
    .map(file => relative(SERVICE_ROOT, file.path).replace(/\\/g, '/'));

describe('4.6.1 wiring das habilidades conectadas', () => {
  it.each([
    ['wonder_skin', 'engine/movePipeline.ts'],
    ['queenly_majesty', 'engine/steps/preMoveValidation.ts'],
    ['magician', 'engine/movePipeline.ts'],
    ['toxic_chain', 'engine/movePipeline.ts'],
  ])('%s tem importador no caminho ativo', (handler, expectedImporter) => {
    const importers = importersOf(handler);

    expect(importers.length).toBeGreaterThan(0);
    expect(importers).toContain(expectedImporter);
  });

  it('o bloqueio de prioridade consulta Majestade Real e Ofuscante no mesmo gate', () => {
    const validation = readFileSync(join(SERVICE_ROOT, 'engine/steps/preMoveValidation.ts'), 'utf8');

    expect(validation).toMatch(/QueenlyMajesty\.blocksPriorityMove\(/);
    expect(validation).toMatch(/Dazzling\.blocksPriorityMove\(/);
    // A regra continua única: o handler de Majestade Real apenas delega a Ofuscante.
    const queenly = readFileSync(join(SERVICE_ROOT, 'engine/handlers/abilities/queenly_majesty.ts'), 'utf8');
    expect(queenly).toMatch(/Dazzling\.blocksPriorityMove\(/);
    expect(queenly).not.toMatch(/priority\s*<=\s*0/);
  });

  it('a regra de Pele Milagrosa não é duplicada no cálculo de precisão', () => {
    const accuracy = readFileSync(join(SERVICE_ROOT, 'engine/mechanics/accuracy.ts'), 'utf8');

    expect(accuracy).not.toMatch(/defender\.ability === 'wonder-skin'/);
  });
});
