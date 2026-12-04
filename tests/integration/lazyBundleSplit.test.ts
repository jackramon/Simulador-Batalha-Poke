import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('divisão do bundle de produção', () => {
  const app = read('App.tsx');
  const entry = read('index.tsx');
  const viteConfig = read('vite.config.ts');

  it('não importa estaticamente as telas carregadas sob demanda', () => {
    const staticImports = [
      "from './components/ReplayPlayer'",
      "from './components/TeamBuilderModal'",
      "from './components/ShowdownImportPanel'",
      "from './components/BattleSummaryScreen'",
    ];
    for (const statement of staticImports) {
      expect(app).not.toContain(statement);
    }
  });

  it('carrega Replay, Construtor, Showdown e Resumo por import dinâmico', () => {
    const dynamicImports = [
      "import('./components/ReplayPlayer')",
      "import('./components/TeamBuilderModal')",
      "import('./components/ShowdownImportPanel')",
      "import('./components/BattleSummaryScreen')",
    ];
    for (const statement of dynamicImports) {
      expect(app).toContain(statement);
    }
    expect(app).toContain('LazyBoundary');
  });

  it('mantém o testRunner restrito ao ambiente de desenvolvimento', () => {
    expect(entry).toMatch(
      /if \(import\.meta\.env\.DEV\) \{[\s\S]*?import\('\.\/tests\/testRunner'\)[\s\S]*?\n\}/,
    );
    // A importação do runner aparece uma única vez, dentro do bloco condicional acima.
    expect(entry.match(/import\('\.\/tests\/testRunner'\)/g)).toHaveLength(1);
    expect(entry.match(/import\.meta\.env\.DEV/g)).toHaveLength(1);
  });

  it('não eleva o limite do aviso de chunk', () => {
    expect(viteConfig).not.toContain('chunkSizeWarningLimit');
  });

  it('separa React, dados estáticos e motor em chunks explícitos', () => {
    expect(viteConfig).toContain("'react-vendor'");
    expect(viteConfig).toContain("return 'data'");
    expect(viteConfig).toContain("return 'engine'");
    expect(viteConfig).toContain('manualChunks');
  });
});
