import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Guarda de centralização da hidratação Mega.
// As três hidratações (fábrica de equipes, estado da batalha e Construtor) e o
// botão Mega precisam usar a MESMA resolução de endpoint. Sem esta guarda, um
// caminho novo volta a montar `${nome}${sufixo}` por conta própria e a PokeAPI
// cai no fallback silencioso da espécie base (perfil Mega inventado).

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const HYDRATION_FILES = [
  'services/api/factory.ts',
  'hooks/useBattleState.ts',
  'components/TeamBuilderModal.tsx',
];

describe('centralização da construção do nome da API Mega', () => {
  it('as três hidratações importam o resolvedor único', () => {
    HYDRATION_FILES.forEach(path => {
      const source = read(path);
      expect(source, path).toMatch(/from '\.\.\/(?:\.\.\/)?(?:services\/)?megaProfile'/);
      expect(source, path).toContain('resolveMegaTarget');
    });
  });

  it('nenhuma hidratação concatena nome e sufixo por conta própria', () => {
    HYDRATION_FILES.forEach(path => {
      const source = read(path);
      expect(source, path).not.toMatch(/\$\{[^}]*\}\$\{(suffix|stoneSuffix)\}/);
      expect(source, path).not.toContain('MEGA_STONES[');
    });
  });

  it('a fábrica distribui pedras pela espécie canônica', () => {
    const source = read('services/api/factory.ts');
    expect(source).toContain('getMegaStonesForSpecies');
    expect(source).not.toContain('POKEMON_TO_MEGA_STONES[');
  });

  it('o estado da batalha distribui pedras pela instância (speciesId primeiro)', () => {
    const source = read('hooks/useBattleState.ts');
    expect(source).toContain('getMegaStonesForPokemon');
    expect(source).not.toContain('POKEMON_TO_MEGA_STONES[');
  });

  it('a IA consulta a mesma fonte por espécie', () => {
    const source = read('services/aiLogic.ts');
    expect(source).toContain('getMegaStonesForPokemon');
  });

  it('o botão Mega da batalha exige pedra compatível com a espécie', () => {
    const source = read('App.tsx');
    expect(source).toContain('canMegaEvolveForPokemon');
    expect(source).not.toContain('MEGA_STONES[currentActive.heldItem]');
  });

  it('mantém um único construtor de perfil Mega', () => {
    HYDRATION_FILES.forEach(path => {
      const source = read(path);
      expect(source, path).toContain('buildMegaProfile');
      // A montagem manual do perfil (stats/sprites) só pode viver no construtor.
      expect(source, path).not.toContain('megaData.stats');
      expect(source, path).not.toContain('megaData.types');
    });
  });
});