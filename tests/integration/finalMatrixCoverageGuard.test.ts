import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ── Guarda da matriz final (4.6.3.3) ───────────────────────────────────────
// Impede que um fluxo essencial do simulador perca cobertura: cada item da
// matriz exige um teste correspondente na suíte. Se um arquivo for removido ou
// um caso for apagado, a guarda falha e a lacuna volta a ficar visível.

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const listSources = (directory: string): string[] =>
  readdirSync(join(root, directory), { withFileTypes: true })
    .flatMap(entry => (entry.isDirectory()
      ? listSources(`${directory}/${entry.name}`)
      : (/\.tsx?$/.test(entry.name) ? [`${directory}/${entry.name}`] : [])));

const testFiles = [...listSources('tests')];

describe('guarda da matriz final de integração', () => {
  it('mantém o arquivo da matriz com os cinco fluxos exigidos', () => {
    const path = 'tests/integration/finalIntegrationMatrix.test.ts';
    expect(existsSync(join(root, path))).toBe(true);
    const source = read(path);
    const flows = [
      'fluxo 1 — P1 manual × P2 IA local com equipe aleatória',
      'fluxo 2 — P1 IA × P2 IA com equipe aleatória',
      'fluxo 3 — P1 manual × P2 IA com importação Showdown',
      'fluxo 4 — importação/exportação JSON e Team Builder preservados',
      'fluxo 5 — IA via LLM mockado, sem provedor externo real',
    ];
    for (const flow of flows) {
      expect(source, flow).toContain(flow);
    }
  });

  it('mantém um teste por elemento transversal da matriz', () => {
    const source = read('tests/integration/finalIntegrationMatrix.test.ts');
    const checks: Record<string, string> = {
      'turno completo manual × IA': 'completa um turno manual × IA',
      'troca e desmaio com substituição': 'troca voluntária e desmaio com substituição',
      'uso de item e consumo de inventário': 'consome item do inventário',
      'hazard de entrada': 'hazard de entrada',
      'clima residual com tick único': 'tica o clima uma única vez',
      'resumo coerente com os logs': 'resumo coerente com os logs',
      'replay exportado e reproduzido': 'exporta e reproduz o replay com mesmos checkpoints',
      'identidade preservada na retomada': 'persiste/retoma sem perder identidade',
      'nova batalha limpa': 'inicia nova batalha limpa',
      'Tera e Mega exclusivos': 'Tera e Mega exclusivos',
    };
    for (const [label, marker] of Object.entries(checks)) {
      expect(source, `${label} (${marker})`).toContain(marker);
    }
  });

  it('mantém a proibição de rede e de erros de console na matriz', () => {
    const source = read('tests/integration/finalIntegrationMatrix.test.ts');
    // fetch global proibido fora dos mocks (matriz roda sem internet real).
    expect(source).toContain('Chamada externa proibida na matriz de integração.');
    // Zero erros de console verificados a cada cenário.
    expect(source).toContain('expect(consoleError).not.toHaveBeenCalled();');
    // A reprodução do replay não decide nada: usa eventos gravados.
    expect(source).toContain('runMatrixBattle');
  });

  it('mantém o harness de replay sem acesso a IA ou à rede', () => {
    const source = read('tests/integration/matrixHarness.ts');
    expect(source).not.toMatch(/\bdecide(?:AI|LLM)Action\b/);
    expect(source).toContain('assertReplayCheckpoint');
    expect(source).toContain('buildReplayTurnAction');
    expect(source).toContain('hashBattleReplayState');
  });

  it('mantém a cobertura das telas carregadas sob demanda', () => {
    for (const path of ['tests/accessibility/lazyLoading.test.tsx', 'tests/integration/lazyBundleSplit.test.ts']) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it('mantém a cobertura de acessibilidade e contraste no modo escuro', () => {
    for (const path of [
      'tests/accessibility/reducedMotion.test.tsx',
      'tests/accessibility/dialogAccessibility.test.tsx',
      'tests/accessibility/pokemonCardDarkContrast.test.ts',
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it('mantém a cobertura do ciclo de vida do turno e das mecânicas já validadas', () => {
    for (const path of [
      'tests/integration/turnLifecycleHotfix.test.ts',
      'tests/integration/gameOverResolutionHotfix.test.tsx',
      'tests/integration/hazardsAndFieldEffects.test.ts',
      'tests/integration/turnEndTicks.test.ts',
      'tests/integration/switching.test.ts',
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it('mantém a revisão semântica atual do replay rastreada', () => {
      const source = read('services/replayLogic.ts');
      // A matriz não acrescenta mecânica; esta guarda acompanha a última revisão
      // semântica definida por um hotfix e deve ser atualizada quando o motor mudar.
      expect(source).toMatch(/REPLAY_ENGINE_REVISION = '4\.6\.12'/);
      expect(source).toMatch(/REPLAY_FORMAT_VERSION = 1/);
    });

  it('mantém o testRunner fora do bundle de produção', () => {
    const entry = read('index.tsx');
    expect(entry).toMatch(/if \(import\.meta\.env\.DEV\) \{[\s\S]*?import\('\.\/tests\/testRunner'\)[\s\S]*?\n\}/);
    expect(entry.match(/import\('\.\/tests\/testRunner'\)/g)).toHaveLength(1);
  });

  it('mantém pelo menos um teste por arquivo essencial listado', () => {
    const required = [
      'tests/integration/prngGolden.test.ts',
      'tests/integration/prngIsolation.test.ts',
      'tests/integration/prngStaticGuard.test.ts',
      'tests/integration/replayIntegrity.test.ts',
      'tests/integration/replayFixtureCompatibility.test.ts',
      'tests/integration/instanceIdentity.test.ts',
      'tests/server/production.test.ts',
      'tests/server/config.test.ts',
    ];
    for (const path of required) {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(read(path), path).toMatch(/describe\(/);
    }
  });

  it('mantém os arquivos da matriz referenciados na pasta de testes', () => {
    expect(testFiles).toContain('tests/integration/finalIntegrationMatrix.test.ts');
    expect(testFiles).toContain('tests/integration/matrixHarness.ts');
    expect(testFiles).toContain('tests/integration/finalMatrixCoverageGuard.test.ts');
  });
});