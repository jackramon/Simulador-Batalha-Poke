import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Guarda da preservação do perfil Mega nos commits do motor.
// A hidratação em segundo plano pode concluir no meio de um turno; o snapshot que
// o coordinator devolve foi montado antes disso. Sem a preservação no commit, o
// perfil é apagado e a Mega seguinte cai no fallback JIT (sprite da espécie base
// nas espécies de Legends: Z-A/DLC).

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('preservação de megaProfile no commit do motor', () => {
  it('updateStateWithLogs aplica preserveMegaProfiles antes de gravar', () => {
    const source = read('hooks/useBattleState.ts');
    expect(source).toContain('preserveMegaProfiles');
    expect(source).toContain('preserveMegaProfiles(prev,');
  });

  it('o resolvedor único de Mega é importado pelo estado da batalha', () => {
    const source = read('hooks/useBattleState.ts');
    expect(source).toMatch(/from '[^']*megaProfile'/);
  });

  it('o fallback JIT do motor resolve a forma pelo catálogo, não por nome exibido', () => {
    const source = read('services/engine/moves.ts');
    expect(source).toContain('resolveMegaTarget');
    expect(source).toContain('buildMegaSpriteUrls');
    // Mapa estático por nome: sem as espécies de Z-A/DLC e quebrava com apelidos.
    expect(source).not.toContain('STATIC_MEGA_SPRITES');
  });
});
