import { describe, expect, it } from 'vitest';
import { MOVE_DESCRIPTIONS, MOVE_TRANSLATIONS } from '../../data/translations';
import { MOVE_EFFECTS } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';

// Guarda de auditoria das descrições de golpes (caso Cabeçada Zen): todo golpe
// traduzido para pt-BR precisa de descrição completa no dicionário — nunca
// ausente e nunca só o nome repetido. Golpe sem tradução pt-BR também falha
// se estiver em IMPLEMENTED_MOVES ou em MOVE_EFFECTS (exibiria nome/descrição
// em inglês via PokeAPI).

const FIXED_MOVES = [
  'zen-headbutt',
  'acid-spray',
  'constrict',
  'lock-on',
  'mind-reader',
  'wring-out',
] as const;

describe('auditoria de descrições de golpes', () => {
  it('todo golpe traduzido tem descrição completa (presente, diferente do nome e substancial)', () => {
    const offenders = Object.entries(MOVE_TRANSLATIONS).filter(([name, ptName]) => {
      const description = MOVE_DESCRIPTIONS[name];
      return !description || description === ptName || description.trim().length < 20;
    });
    expect(offenders).toEqual([]);
  });

  it('todo golpe implementado ou com efeito registrado tem tradução e descrição pt-BR', () => {
    // 'autotomize-effect' é chave-alias de efeito em MOVE_EFFECTS (fallback de
    // 'autotomize'), não é slug de golpe — não tem tradução por design.
    const claimed = new Set([...IMPLEMENTED_MOVES, ...Object.keys(MOVE_EFFECTS)]);
    claimed.delete('autotomize-effect');
    const offenders = [...claimed].filter(name => {
      const ptName = MOVE_TRANSLATIONS[name];
      const description = MOVE_DESCRIPTIONS[name];
      return !ptName || !description || description === ptName || description.trim().length < 20;
    });
    expect(offenders.sort()).toEqual([]);
  });

  it.each(FIXED_MOVES)('corrige a descrição de %s', (name) => {
    expect(MOVE_TRANSLATIONS[name]).toBeTruthy();
    expect(MOVE_DESCRIPTIONS[name]).toBeTruthy();
    expect(MOVE_DESCRIPTIONS[name]).not.toBe(MOVE_TRANSLATIONS[name]);
    expect(MOVE_DESCRIPTIONS[name]!.length).toBeGreaterThanOrEqual(20);
  });

  it('remove a entrada órfã original-color (golpe inexistente na PokeAPI)', () => {
    expect(MOVE_TRANSLATIONS['original-color']).toBeUndefined();
    expect(MOVE_DESCRIPTIONS['original-color']).toBeUndefined();
  });
});
