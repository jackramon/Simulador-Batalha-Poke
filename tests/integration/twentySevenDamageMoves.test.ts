import { describe, expect, it } from 'vitest';
import { MOVE_EFFECTS, MULTI_HIT_MOVES } from '../../data/moves';
import { IMPLEMENTED_MOVES } from '../../data/dev_registry';
import type { BattleState, Move, Pokemon } from '../../types';
import { createBattleState, createMove, createPokemon, createStatStages } from '../factories';
import { createBattleConfig, createMoveAction, runCoordinatorTurn } from './coordinator.helpers';

// Auditoria dos 27 golpes traduzidos (commit b5df4bd) — parte de DANO.
// Cada efeito oficial (PokeAPI/Bulbapedia) é provado pelo coordenador com
// os campos lidos dos mapas de dados do próprio motor.
const CONFIG = createBattleConfig({ forceAccuracyOutcome: 'hit', fixedRoll: 92.5, itemsEnabled: false });
const STAGES = createStatStages();
const SEED = 20261228;

const mk = (name: string, o: Partial<Move> = {}): Move => createMove({
  name, displayName: name, type: 'normal', power: 40, accuracy: 100, isStatus: false,
  damageClass: 'physical', priority: 0, uses: 10, maxUses: 10, pp: 10,
  effect: MOVE_EFFECTS[name] ? { ...MOVE_EFFECTS[name] } : undefined, ...o,
} as Partial<Move>);

const tackle = () => createMove({ name: 'tackle', type: 'normal', power: 40, accuracy: 100, isStatus: false, damageClass: 'physical', priority: 0, uses: 35, maxUses: 35, pp: 35 });

const mkUser = (move: Move, o: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 555, name: 'User', ability: 'synchronize', types: ['normal'], hp: 400, maxHP: 400,
  attackStat: 200, defenseStat: 100, spAttackStat: 200, spDefenseStat: 100, speedStat: 120,
  moves: [move], statStages: { ...STAGES }, ...o,
});
const mkTarget = (o: Partial<Pokemon> = {}): Pokemon => createPokemon({
  id: 143, name: 'Target', ability: 'synchronize', types: ['normal'], hp: 3000, maxHP: 3000,
  attackStat: 100, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 60,
  moves: [tackle()], statStages: { ...STAGES }, ...o,
});

interface Run { finalState: BattleState; logs: string[]; user: Pokemon; target: Pokemon; }
const run = (move: Move, uo: Partial<Pokemon> = {}, to: Partial<Pokemon> = {}, stateOverrides: Partial<BattleState> = {}, seed = SEED, initial?: BattleState): Run => {
  const user = initial?.currentPokemon1 ?? mkUser(move, uo);
  const target = initial?.currentPokemon2 ?? mkTarget(to);
  const state = initial ?? createBattleState([user], [target], stateOverrides);
  const turn = runCoordinatorTurn({
    seed, initialState: state, preservePrngState: !!initial,
    p1Action: createMoveAction(state.currentPokemon1!, state.currentPokemon1!.moves!.find(m => m.name === move.name) ?? move, 1),
    p2Action: createMoveAction(state.currentPokemon2!, target.moves![0]!, 2),
    config: CONFIG,
  });
  return { finalState: turn.finalState, logs: turn.steps.flatMap(s => s.logs).map(e => e.message), user: turn.finalState.currentPokemon1!, target: turn.finalState.currentPokemon2! };
};
const firstDamage = (logs: string[]): number => {
  const m = logs.map(l => /Causou (\d+) de dano!/.exec(l)).find(Boolean);
  return m ? Number(m[1]) : 0;
};
const DAMAGE_27 = ['wicked-torque', 'zing-zap', 'searing-shot', 'spirit-shackle', 'grav-apple', 'magnitude', 'thousand-arrows', 'multi-attack', 'revelation-dance', 'techno-blast', 'shell-side-arm', 'barb-barrage', 'noxious-torque', 'luster-purge', 'photon-geyser', 'sparkling-aria', 'surging-strikes'];

describe('27 golpes traduzidos — dados de dano', () => {
  it('todos estão em IMPLEMENTED_MOVES e os efeitos secundários novos estão nos dados', () => {
    for (const name of DAMAGE_27) expect(IMPLEMENTED_MOVES.has(name), name).toBe(true);
    expect(MOVE_EFFECTS['wicked-torque']).toEqual({ status: 'sleep', chance: 10 });
    expect(MOVE_EFFECTS['zing-zap']).toEqual({ status: 'flinch', chance: 30 });
    expect(MOVE_EFFECTS['searing-shot']).toEqual({ status: 'burn', chance: 30 });
    expect(MOVE_EFFECTS['luster-purge']).toEqual({ status: 'spDefense-down', chance: 50 });
    expect(MOVE_EFFECTS['spirit-shackle']).toEqual({ status: 'spirit-shackle-trap', chance: 100 });
  });
});

describe('27 golpes — efeitos secundários por sorteio', () => {
  const sweep = (name: string, move: () => Move, check: (r: Run) => boolean) => {
    const runs = Array.from({ length: 60 }, (_, i) => run(move(), {}, {}, {}, SEED + 1000 + i));
    expect(runs.some(check), `${name}: nenhuma seed ativou`).toBe(true);
    expect(runs.some(r => !check(r)), `${name}: ativou em todas as seeds`).toBe(true);
  };

  it('wicked-torque (Sombrio, 80) pode adormecer — 10%', () => {
    sweep('wicked-torque', () => mk('wicked-torque', { type: 'dark', power: 80 }), r => !!r.target.statusEffects['sleep']);
  });
  it('zing-zap (Elétrico, 80) pode fazer recuar — 30%', () => {
    sweep('zing-zap', () => mk('zing-zap', { type: 'electric', power: 80 }), r => r.logs.some(m => m.includes('recuou e não atacou')));
  });
  it('searing-shot (Fogo, especial, 100) pode queimar — 30%', () => {
    sweep('searing-shot', () => mk('searing-shot', { type: 'fire', power: 100, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), r => !!r.target.statusEffects['burn']);
  });
  it('luster-purge (Psíquico, especial, 95) pode baixar a Def. Esp. — 50%', () => {
    sweep('luster-purge', () => mk('luster-purge', { type: 'psychic', power: 95, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), r => r.target.statStages.spDefense === -1);
  });
  it('barb-barrage (Veneno, 60) pode envenenar — 50%; e já estava assim', () => {
    sweep('barb-barrage', () => mk('barb-barrage', { type: 'poison', power: 60 }), r => !!r.target.statusEffects['poison']);
  });
  it('noxious-torque (Veneno, 100) pode envenenar — 30%; e já estava assim', () => {
    sweep('noxious-torque', () => mk('noxious-torque', { type: 'poison', power: 100 }), r => !!r.target.statusEffects['poison']);
  });
});

describe('27 golpes — regras por nome/tipo/categoria', () => {
  it('spirit-shackle aprisiona o alvo atingido e não é suprimido por Força Bruta', () => {
    const r = run(mk('spirit-shackle', { type: 'ghost', power: 80 }), {}, { types: ['psychic'] });
    expect(firstDamage(r.logs)).toBeGreaterThan(0);
    expect(r.target.statusEffects['cant-escape']).toBeTruthy();
    const sf = run(mk('spirit-shackle', { type: 'ghost', power: 80 }), { ability: 'sheer-force' }, { types: ['psychic'] });
    expect(sf.target.statusEffects['cant-escape']).toBeTruthy();
    expect(firstDamage(sf.logs)).toBe(firstDamage(r.logs)); // sem bônus de Força Bruta
  });

  it('grav-apple baixa a Defesa em 1 (sempre) e ganha +50% de poder sob Gravidade', () => {
    const clean = run(mk('grav-apple', { type: 'grass', power: 80 }));
    expect(clean.target.statStages.defense).toBe(-1);
    const gravity = run(mk('grav-apple', { type: 'grass', power: 80 }), {}, {}, { gravity: true, gravityTurns: 5 });
    expect(firstDamage(gravity.logs)).toBeGreaterThan(firstDamage(clean.logs) * 1.45);
    expect(firstDamage(gravity.logs)).toBeLessThan(firstDamage(clean.logs) * 1.55);
  });

  it('magnitude não quebra o motor, sorteia poder e anuncia a magnitude', () => {
    const damages = new Set<number>();
    for (let i = 0; i < 30; i++) {
      const r = run(mk('magnitude', { type: 'ground', power: 0, pp: 30, uses: 30, maxUses: 30 }), {}, {}, {}, SEED + 2000 + i);
      expect(r.logs.some(m => /Magnitude \d+!/.test(m))).toBe(true);
      damages.add(firstDamage(r.logs));
      expect(firstDamage(r.logs)).toBeGreaterThan(0);
    }
    expect(damages.size).toBeGreaterThan(1);
  });

  it('thousand-arrows acerta Voador e Levitação, aterra o alvo e Terremoto passa a acertar', () => {
    const flying = run(mk('thousand-arrows', { type: 'ground', power: 90 }), {}, { types: ['flying'] });
    expect(3000 - flying.target.hp).toBeGreaterThan(0);
    expect(flying.target.statusEffects['grounded']).toBeTruthy();
    const levitate = run(mk('thousand-arrows', { type: 'ground', power: 90 }), {}, { ability: 'levitate' });
    expect(3000 - levitate.target.hp).toBeGreaterThan(0);
    const quake = run(mk('earthquake', { type: 'ground', power: 100 }), {}, {}, {}, SEED, flying.finalState);
    expect(firstDamage(quake.logs)).toBeGreaterThan(0);
  });

  it('multi-attack assume o tipo da Placa/Memória segurada (e Normal sem item)', () => {
    const withPlate = run(mk('multi-attack', { type: 'normal', power: 120 }), { heldItem: 'flame-plate', types: ['normal'] });
    const plain = run(mk('multi-attack', { type: 'normal', power: 120 }), { types: ['normal'] });
    expect(firstDamage(withPlate.logs)).not.toBe(firstDamage(plain.logs));
    // Com a Placa, o golpe é Fogo: sem STAB de Normal e neutro contra Normal.
    expect(firstDamage(withPlate.logs)).toBeLessThan(firstDamage(plain.logs));
    const withMemory = run(mk('multi-attack', { type: 'normal', power: 120 }), { heldItem: 'electric-memory', types: ['normal'] });
    expect(firstDamage(withMemory.logs)).toBeLessThan(firstDamage(plain.logs));
  });

  it('revelation-dance assume o tipo primário do usuário (Fogo super efetivo contra Grama)', () => {
    // Ambos os usuários teriam STAB no próprio tipo; o discriminador é a
    // eficácia: Fogo é super efetivo contra Grama, Normal é neutro.
    const fireUser = run(mk('revelation-dance', { type: 'normal', power: 90, damageClass: 'special', pp: 15, uses: 15, maxUses: 15 }), { types: ['fire'] }, { types: ['grass'] });
    const normalUser = run(mk('revelation-dance', { type: 'normal', power: 90, damageClass: 'special', pp: 15, uses: 15, maxUses: 15 }), { types: ['normal'] }, { types: ['grass'] });
    expect(firstDamage(fireUser.logs)).toBeGreaterThan(firstDamage(normalUser.logs) * 1.8);
  });

  it('techno-blast: tipo e poder 120 com Drive; poder 100 sem Drive', () => {
    const withDrive = run(mk('techno-blast', { type: 'normal', power: 120, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), { heldItem: 'burn-drive', types: ['normal'] });
    const noDrive = run(mk('techno-blast', { type: 'normal', power: 120, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), { types: ['normal'] });
    // Com Drive: Fogo/120 (sem STAB Normal) < Normal/100 com STAB, na mesma seed/roll.
    expect(firstDamage(withDrive.logs)).toBeLessThan(firstDamage(noDrive.logs));
    const iceDrive = run(mk('techno-blast', { type: 'normal', power: 120, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), { heldItem: 'chill-drive', types: ['normal'] }, { types: ['grass'] });
    expect(firstDamage(iceDrive.logs)).toBeGreaterThan(firstDamage(noDrive.logs)); // Gelo super efetivo (2x) contra Grama
  });

  it('shell-side-arm usa a categoria que causa mais dano', () => {
    // Fisicamente forte, especialmente fraco; alvo com Defesa baixa e Def. Esp. alta.
    const physicalProfile = run(
      mk('shell-side-arm', { type: 'poison', power: 90, damageClass: 'special' }),
      { attackStat: 300, spAttackStat: 50 },
      { defenseStat: 80, spDefenseStat: 300 },
    );
    const specialProfile = run(
      mk('shell-side-arm', { type: 'poison', power: 90, damageClass: 'special' }),
      { attackStat: 50, spAttackStat: 300 },
      { defenseStat: 300, spDefenseStat: 80 },
    );
    expect(firstDamage(physicalProfile.logs)).toBeGreaterThan(100);
    expect(firstDamage(specialProfile.logs)).toBeGreaterThan(100);
  });

  it('barb-barrage tem poder dobrado contra alvo já envenenado', () => {
    const clean = run(mk('barb-barrage', { type: 'poison', power: 60 }));
    const poisoned = run(mk('barb-barrage', { type: 'poison', power: 60 }), {}, { statusEffects: { poison: { turns: 2 } } });
    expect(firstDamage(poisoned.logs)).toBeGreaterThan(firstDamage(clean.logs) * 1.9);
    expect(firstDamage(poisoned.logs)).toBeLessThan(firstDamage(clean.logs) * 2.1);
  });

  it('photon-geyser usa o maior entre Ataque e Atq. Especial', () => {
    const physical = run(mk('photon-geyser', { type: 'psychic', power: 100, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), { attackStat: 300, spAttackStat: 50 });
    const special = run(mk('photon-geyser', { type: 'psychic', power: 100, damageClass: 'special', pp: 5, uses: 5, maxUses: 5 }), { attackStat: 50, spAttackStat: 300 });
    expect(firstDamage(physical.logs)).toBeGreaterThan(80);
    expect(firstDamage(special.logs)).toBeGreaterThan(80);
  });

  it('sparkling-aria cura a queimadura do alvo ao acertar', () => {
    const r = run(mk('sparkling-aria', { type: 'water', power: 90, damageClass: 'special' }), {}, { statusEffects: { burn: { turns: 1 } } });
    expect(firstDamage(r.logs)).toBeGreaterThan(0);
    expect(r.target.statusEffects['burn']).toBeUndefined();
  });

  it('surging-strikes acerta 3 vezes e sempre crita (campos do mapa de multi-hit)', () => {
    const hits = MULTI_HIT_MOVES['surging-strikes'];
    const r = run(mk('surging-strikes', { type: 'water', power: 25, pp: 5, uses: 5, maxUses: 5, minHits: hits.min, maxHits: hits.max }));
    const crits = r.logs.filter(m => m.includes('(Crítico!)')).length;
    expect(crits).toBeGreaterThanOrEqual(3);
    expect(3000 - r.target.hp).toBeGreaterThan(60); // 3 acertos, não 1
  });
});
