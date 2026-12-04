import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// 4.6.2 — Guarda de wiring dos itens. O levantamento é por importadores reais, nunca pela
// quantidade de arquivos: um handler existente sem importador não está implementado.
// A guarda cobre também as duas supressões que faltavam nos handlers conectados
// (Klutz/Sala Mágica/Embargo) e a sobrevivência ao golpe fatal.

const SERVICE_ROOT = join(process.cwd(), 'services');
const ITEMS_HANDLER_DIR = join(SERVICE_ROOT, 'engine/handlers/items');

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

const importersOf = (modulePath: string): string[] =>
  serviceFiles
    .filter(file => !file.path.endsWith(`${modulePath}.ts`))
    .filter(file => new RegExp(`from '[^']*${modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`).test(file.source))
    .map(file => relative(SERVICE_ROOT, file.path).replace(/\\/g, '/'));

describe('4.6.2 wiring dos handlers de itens', () => {
  it.each([
    ['handlers/items/ejectButton', 'engine/movePipeline.ts'],
    ['handlers/items/redCard', 'engine/movePipeline.ts'],
    ['handlers/items/priority', 'engine/actions.ts'],
    ['handlers/itemAction', 'engine/index.ts'],
    ['handlers/items', 'effectHandlers.ts'],
  ])('%s tem importador no caminho ativo', (handler, expectedImporter) => {
    const importers = importersOf(handler);

    expect(importers.length).toBeGreaterThan(0);
    expect(importers).toContain(expectedImporter);
  });

  it('todo arquivo de services/engine/handlers/items possui importador de produção', () => {
    const handlers = readdirSync(ITEMS_HANDLER_DIR)
      .filter(name => name.endsWith('.ts'))
      .map(name => name.replace(/\.ts$/, ''));

    expect(handlers.length).toBeGreaterThan(0);
    handlers.forEach(handler => {
      expect(importersOf(`handlers/items/${handler}`), handler).not.toHaveLength(0);
    });
  });

  it('Botão de Ejeção e Cartão Vermelho exigem sobrevivência ao golpe', () => {
    const ejectButton = readFileSync(join(ITEMS_HANDLER_DIR, 'ejectButton.ts'), 'utf8');
    const redCard = readFileSync(join(ITEMS_HANDLER_DIR, 'redCard.ts'), 'utf8');

    expect(ejectButton).toMatch(/holder\.hp <= 0/);
    expect(redCard).toMatch(/holder\.hp <= 0/);
  });

  it('Cartão Vermelho respeita Klutz, Sala Mágica e Embargo pela regra única', () => {
    const redCard = readFileSync(join(ITEMS_HANDLER_DIR, 'redCard.ts'), 'utf8');

    expect(redCard).toMatch(/Klutz\.isItemSuppressed\(holder, state\)/);
  });

  it('consumíveis segurados e prioridade usam a mesma regra de supressão', () => {
    const consumables = readFileSync(join(SERVICE_ROOT, 'handlers/items.ts'), 'utf8');
    const priority = readFileSync(join(ITEMS_HANDLER_DIR, 'priority.ts'), 'utf8');

    expect(consumables).toMatch(/Klutz\.isItemSuppressed\(pokemon, state\)/);
    expect(priority).toMatch(/Klutz\.isItemSuppressed\(pokemon, state\)/);
  });

  it('itens de sobrevivência e proteção usam a regra única de supressão', () => {
    ['focusSash', 'weaknessPolicy', 'airBalloon', 'safetyGoggles'].forEach(handler => {
      const source = readFileSync(join(ITEMS_HANDLER_DIR, `${handler}.ts`), 'utf8');

      expect(source, handler).toMatch(/Klutz\.isItemSuppressed\(/);
    });
  });
});
