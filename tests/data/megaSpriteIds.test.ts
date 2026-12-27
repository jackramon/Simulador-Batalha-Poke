import { describe, expect, it } from 'vitest';
import { MEGA_NO_SHINY_ART, MEGA_SPRITE_IDS } from '../../data/items/megaSpriteIds';
import { MEGA_STONE_DEFINITIONS, getMegaApiName } from '../../data/items/megaStones';

// Tabela de ids usada pelo fallback JIT do motor (sprite da Mega quando o perfil
// não hidratou). Precisar cobrir 1:1 o catálogo: uma pedra nova sem id voltaria
// ao defeito de exibir o sprite da espécie base.

const catalogApiNames = (): string[] => {
  const names = new Set<string>();
  for (const [stone, definition] of Object.entries(MEGA_STONE_DEFINITIONS)) {
    for (const species of definition.species) {
      const apiName = getMegaApiName(species, stone);
      if (apiName) names.add(apiName);
    }
  }
  return [...names].sort();
};

describe('MEGA_SPRITE_IDS', () => {
  it('cobre exatamente os endpoints Mega do catálogo (nem mais, nem menos)', () => {
    expect(Object.keys(MEGA_SPRITE_IDS).sort()).toEqual(catalogApiNames());
  });

  it('traz ids positivos para todas as formas', () => {
    for (const [apiName, id] of Object.entries(MEGA_SPRITE_IDS)) {
      expect(Number.isInteger(id) && id > 0, `${apiName} -> ${String(id)}`).toBe(true);
    }
  });

  it('conhece as Megas clássicas e as de Legends: Z-A/DLC', () => {
    expect(MEGA_SPRITE_IDS['venusaur-mega']).toBe(10033);
    expect(MEGA_SPRITE_IDS['charizard-mega-y']).toBe(10035);
    expect(MEGA_SPRITE_IDS['clefable-mega']).toBe(10278);
    expect(MEGA_SPRITE_IDS['starmie-mega']).toBe(10280);
    expect(MEGA_SPRITE_IDS['baxcalibur-mega']).toBe(10325);
  });

  it('as exceções de arte shiny são formas existentes na tabela', () => {
    expect(MEGA_NO_SHINY_ART.size).toBeGreaterThan(0);
    for (const apiName of MEGA_NO_SHINY_ART) {
      expect(MEGA_SPRITE_IDS[apiName], apiName).toBeDefined();
    }
  });
});
