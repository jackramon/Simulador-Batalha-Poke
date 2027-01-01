import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('divisão do bundle de produção', () => {
  const app = read('App.tsx');
  const entry = read('index.tsx');
  const viteConfig = read('vite.config.ts');

  it('não importa estaticamente as telas carregadas sob demanda (exceto o resumo)', () => {
    const staticImports = [
      "from './components/ReplayPlayer'",
      "from './components/TeamBuilderModal'",
      "from './components/ShowdownImportPanel'",
    ];
    for (const statement of staticImports) {
      expect(app).not.toContain(statement);
    }
    // O resumo é importado estaticamente de propósito: aparece ao fim de batalhas
    // longas, quando o servidor/bundle pode ter mudado sob a página aberta.
    expect(app).toContain("from './components/BattleSummaryScreen'");
  });

  it('carrega Replay, Construtor e Showdown por import dinâmico; o resumo vem no bundle principal', () => {
    const dynamicImports = [
      "import('./components/ReplayPlayer')",
      "import('./components/TeamBuilderModal')",
      "import('./components/ShowdownImportPanel')",
    ];
    for (const statement of dynamicImports) {
      expect(app).toContain(statement);
    }
    expect(app).not.toContain("import('./components/BattleSummaryScreen')");
    expect(app).toContain('LazyBoundary');
    expect(app).toContain('<BattleSummaryScreen state={state} />');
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
