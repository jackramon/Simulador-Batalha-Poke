import { describe, expect, it } from 'vitest';
import { computeBattleSummary } from '../../utils/battleSummary';
import type { LogEntry } from '../../types';
import { createBattleState, createMove, createPokemon } from '../factories';

const toLogs = (text: string): LogEntry[] =>
  text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(message => ({ message, color: '' }));

const BATTLE_LOG = `
A Batalha Começou!
Você enviou Kingler!
O oponente enviou Hydreigon!
--- Início do Turno 1 ---
Oponente deu Zeraorite para Zeraora segurar.
Você deu Beedrillite para Beedrill segurar.
--- Início do Turno 2 ---
Oponente deu Óculos da Escolha para Helioptile segurar.
Jogador trocou para Beedrill!
--- Início do Turno 3 ---
Oponente trocou para Typhlosion De Hisui!
Typhlosion De Hisui revistou Beedrill e encontrou um(a) Beedrillite!
Beedrill Mega Evoluiu!
Mega Beedrill usou Zumbido de Inseto!
Recebeu bônus de STAB (Adaptabilidade)!
Não é muito efetivo...
Causou 5 de dano!
--- Início do Turno 4 ---
Jogador trocou para Kingler!
Typhlosion De Hisui usou Erupção!
A Erupção está mais fraca devido ao HP reduzido!
Recebeu bônus de STAB!
Não é muito efetivo...
Causou 100 de dano!
--- Início do Turno 5 ---
Oponente trocou para Helioptile!
Kingler usou Martelo Caranguejo!
Helioptile absorveu o ataque com Pele Seca e recuperou vida!
--- Início do Turno 6 ---
Helioptile usou Ataque Veloz!
Recebeu bônus de STAB!
Causou 23 de dano!
Kingler desmaiou!
De repente, o clima mudou para Granizo!
Helioptile é castigado pela granizo e sofreu 7 de dano!
Jogador trocou para Rhyperior!
--- Início do Turno 7 ---
Helioptile usou Ataque Veloz!
Recebeu bônus de STAB!
Não é muito efetivo...
Causou 32 de dano!
Rhyperior usou Terremoto!
Recebeu bônus de STAB!
É super efetivo!
Um acerto crítico!
Causou 111 de dano!
Helioptile desmaiou!
Rhyperior é castigado pela granizo e sofreu 11 de dano!
Oponente trocou para Hydreigon!
--- Início do Turno 8 ---
Hydreigon usou Meteoro do Dragão!
Recebeu bônus de STAB!
Causou 141 de dano!
Atq. Especial de Hydreigon diminuiu muito!
Rhyperior desmaiou!
Hydreigon é castigado pela granizo e sofreu 10 de dano!
Jogador trocou para Mega Beedrill!
--- Início do Turno 9 ---
Oponente trocou para Typhlosion De Hisui!
Typhlosion De Hisui revistou Mega Beedrill e encontrou um(a) Beedrillite!
Mega Beedrill usou Zumbido de Inseto!
Recebeu bônus de STAB (Adaptabilidade)!
Não é muito efetivo...
Causou 5 de dano!
Mega Beedrill é castigado pela granizo e sofreu 8 de dano!
Typhlosion De Hisui é castigado pela granizo e sofreu 8 de dano!
--- Início do Turno 10 ---
Jogador trocou para Lileep!
Typhlosion De Hisui usou Erupção!
A Erupção está mais fraca devido ao HP reduzido!
Recebeu bônus de STAB!
Causou 120 de dano!
Lileep é castigado pela granizo e sofreu 9 de dano!
Typhlosion De Hisui é castigado pela granizo e sofreu 8 de dano!
--- Início do Turno 11 ---
Typhlosion De Hisui usou Terraplanagem!
Causou 17 de dano!
Velocidade de Lileep diminuiu!
Lileep desmaiou!
O clima Granizo se dissipou.
Jogador trocou para Kyurem Branco!
Kyurem Branco quebra o molde!
--- Início do Turno 12 ---
Kyurem Branco usou Meteoro do Dragão!
Recebeu bônus de STAB!
Causou 117 de dano!
Atq. Especial de Kyurem Branco diminuiu muito!
Typhlosion De Hisui desmaiou!
Oponente trocou para Beldum!
--- Início do Turno 13 ---
Você usou Reviver em Rhyperior!
Rhyperior foi revivido!
Beldum usou Cabeçada Zen!
Recebeu bônus de STAB!
Causou 36 de dano!
O campo tornou-se subitamente eletrizante!
--- Início do Turno 14 ---
Kyurem Branco protegeu-se na energia Terastal e assumiu o tipo Dragão!
Kyurem Branco usou Meteoro do Dragão!
Terastal + STAB Original = Dano Massivo!
Não é muito efetivo...
Causou 82 de dano!
Atq. Especial de Kyurem Branco diminuiu muito!
Beldum usou Cabeçada Zen!
Recebeu bônus de STAB!
Causou 39 de dano!
--- Início do Turno 15 ---
Oponente usou Poção em Beldum!
Beldum recuperou 20 PV!
Kyurem Branco usou Fúria do Dragão!
Não é muito efetivo...
Causou 40 de dano!
--- Início do Turno 16 ---
Oponente trocou para Zeraora!
Kyurem Branco usou Fúria do Dragão!
Causou 40 de dano!
--- Início do Turno 17 ---
Oponente usou Poção em Beldum!
Beldum recuperou 20 PV!
Kyurem Branco usou Chama de Gelo!
Kyurem Branco ficou coberto de ar frio!
--- Início do Turno 18 ---
Zeraora Mega Evoluiu!
Mega Zeraora usou Soco do Poder!
Causou 29 de dano!
Ataque de Mega Zeraora aumentou!
Kyurem Branco usou Chama de Gelo!
Bônus de STAB Original mantido!
Causou 78 de dano!
Mega Zeraora sofreu Queimadura!
De repente, o clima mudou para Tempestade de Areia!
A energia do Campo Elétrico dissipou-se naturalmente.
Kyurem Branco é castigado pela tempestade de areia e sofreu 11 de dano!
Mega Zeraora é castigado pela tempestade de areia e sofreu 9 de dano!
Mega Zeraora sofreu 9 de dano devido a Queimadura!
--- Início do Turno 19 ---
Jogador trocou para Rhyperior!
Mega Zeraora usou Soco do Poder!
É super efetivo!
Causou 30 de dano!
Ataque de Mega Zeraora aumentou!
Mega Zeraora é castigado pela tempestade de areia e sofreu 9 de dano!
Mega Zeraora sofreu 9 de dano devido a Queimadura!
--- Início do Turno 20 ---
Mega Zeraora usou Soco do Poder!
É super efetivo!
Causou 44 de dano!
Ataque de Mega Zeraora aumentou!
Rhyperior usou Balanço Brutal!
Causou 1 de dano!
Mega Zeraora desmaiou!
Oponente trocou para Hydreigon!
--- Início do Turno 21 ---
Oponente usou Reviver em Mega Zeraora!
Mega Zeraora foi revivido!
Rhyperior usou Demolidor de Pedras!
Recebeu bônus de STAB!
Causou 143 de dano!
Hydreigon é castigado pela tempestade de areia e sofreu 10 de dano!
Hydreigon desmaiou!
Oponente trocou para Alomomola!
--- Início do Turno 22 ---
Alomomola protegeu-se na energia Terastal e assumiu o tipo Água!
Alomomola usou Cachoeira!
Terastal + STAB Original = Dano Massivo!
É super efetivo!
Causou 18 de dano!
Rhyperior desmaiou!
Alomomola é castigado pela tempestade de areia e sofreu 15 de dano!
Jogador trocou para Mega Beedrill!
--- Início do Turno 23 ---
Mega Beedrill usou Raio Solar!
Mega Beedrill absorveu luz!
Alomomola usou Cachoeira!
Terastal + STAB Original = Dano Massivo!
Um acerto crítico!
Causou 133 de dano!
Mega Beedrill desmaiou!
O clima Tempestade de Areia se dissipou.
Jogador trocou para Kyurem Branco!
Kyurem Branco quebra o molde!
--- Início do Turno 24 ---
Kyurem Branco usou Chama de Gelo!
Kyurem Branco ficou coberto de ar frio!
Alomomola usou Hidro Bomba!
O ataque falhou!
--- Início do Turno 25 ---
Kyurem Branco usou Chama de Gelo!
Bônus de STAB Original mantido!
Alomomola comeu sua Fruta Sitrus e recuperou vida!
Não é muito efetivo...
Causou 165 de dano!
Alomomola usou Cachoeira!
Terastal + STAB Original = Dano Massivo!
Não é muito efetivo...
Causou 30 de dano!
De repente, o clima mudou para Chuva!
--- Início do Turno 26 ---
Alomomola recuperou vida ao sair (Regenerador)!
Oponente trocou para Beldum!
Kyurem Branco usou Fúria do Dragão!
Não é muito efetivo...
Causou 35 de dano!
Beldum desmaiou!
Oponente trocou para Alomomola!
--- Início do Turno 27 ---
Kyurem Branco usou Fúria do Dragão!
Causou 40 de dano!
Alomomola usou Cachoeira!
Terastal + STAB Original = Dano Massivo!
Não é muito efetivo...
Causou 44 de dano!
Kyurem Branco desmaiou!
Jogador trocou para Hatenna!
--- Início do Turno 28 ---
Alomomola usou Cachoeira!
Terastal + STAB Original = Dano Massivo!
Causou 135 de dano!
Hatenna desmaiou!
`;

describe('resumo da batalha — destaques', () => {
  it('define Mais Ativo por turnos acumulados em campo (Kyurem Branco, não Alomomola)', () => {
    const usedMove = createMove({ name: 'cachoeira', displayName: 'Cachoeira' });
    const p1 = [
      createPokemon({ id: 1, name: 'Kingler', hp: 0, maxHP: 100, isFainted: true, turnsActive: 0, moves: [createMove({ uses: 34, maxUses: 35 })] }),
      createPokemon({ id: 2, name: 'Rhyperior', hp: 0, maxHP: 100, isFainted: true, moves: [createMove({ uses: 32, maxUses: 35 })] }),
      createPokemon({ id: 3, name: 'Kyurem Branco', hp: 0, maxHP: 100, isFainted: true, turnsActive: 0, moves: [createMove({ uses: 25, maxUses: 35 })] }),
      createPokemon({ id: 4, name: 'Mega Beedrill', hp: 0, maxHP: 100, isFainted: true, turnsActive: 0, moves: [createMove({ uses: 32, maxUses: 35 })] }),
      createPokemon({ id: 5, name: 'Hatenna', hp: 0, maxHP: 100, isFainted: true, turnsActive: 0, moves: [usedMove] }),
      createPokemon({ id: 6, name: 'Lileep', hp: 0, maxHP: 100, isFainted: true, turnsActive: 0, moves: [usedMove] }),
    ];
    const p2 = [
      createPokemon({ id: 11, name: 'Hydreigon', hp: 0, maxHP: 100, isFainted: true }),
      createPokemon({ id: 12, name: 'Mega Zeraora', hp: 50, maxHP: 100, turnsActive: 0 }),
      createPokemon({ id: 13, name: 'Beldum', hp: 0, maxHP: 100, isFainted: true }),
      createPokemon({ id: 14, name: 'Helioptile', hp: 0, maxHP: 100, isFainted: true }),
      createPokemon({ id: 15, name: 'Typhlosion De Hisui', hp: 0, maxHP: 100, isFainted: true }),
      createPokemon({ id: 16, name: 'Alomomola', hp: 67, maxHP: 100, turnsActive: 2, moves: [usedMove] }),
    ];
    const state = createBattleState(p1, p2, {
      winner: 2,
      turn: 29,
      logs: toLogs(BATTLE_LOG),
    });

    const summary = computeBattleSummary(state);

    expect(summary.mostActive?.pokemon.name).toBe('Kyurem Branco');
    expect(summary.mostActive?.value).toBe('14 turnos em campo');
    expect(summary.totalTurns).toBe(28);
  });

  it('soma turnos em campo ao longo de trocas e desmaios, inclusive no turno em que entrou', () => {
    const p1 = [
      createPokemon({ id: 1, name: 'A', turnsActive: 0 }),
      createPokemon({ id: 2, name: 'B', turnsActive: 0 }),
      createPokemon({ id: 3, name: 'C', turnsActive: 0 }),
    ];
    const p2 = [
      createPokemon({ id: 9, name: 'X1', turnsActive: 0 }),
      createPokemon({ id: 10, name: 'X2', turnsActive: 0 }),
      createPokemon({ id: 11, name: 'X3', turnsActive: 0 }),
      createPokemon({ id: 12, name: 'X4', turnsActive: 0 }),
      createPokemon({ id: 13, name: 'X5', turnsActive: 0 }),
    ];
    const state = createBattleState(p1, p2, {
      winner: 1,
      turn: 6,
      logs: toLogs(`
A Batalha Começou!
Você enviou A!
O oponente enviou X1!
--- Início do Turno 1 ---
--- Início do Turno 2 ---
Jogador trocou para B!
Oponente trocou para X2!
--- Início do Turno 3 ---
Oponente trocou para X3!
--- Início do Turno 4 ---
B desmaiou!
Jogador trocou para C!
Oponente trocou para X4!
--- Início do Turno 5 ---
Oponente trocou para X5!
      `),
    });

    const summary = computeBattleSummary(state);

    expect(summary.mostActive?.pokemon.name).toBe('B');
    expect(summary.mostActive?.value).toBe('3 turnos em campo');
    expect(summary.totalTurns).toBe(5);
  });

  it('resolve apelidos de forma no log (Beedrill -> Mega Beedrill)', () => {
    const p1 = [createPokemon({ id: 1, name: 'Mega Beedrill', turnsActive: 0 })];
    const p2 = [createPokemon({ id: 2, name: 'Typhlosion De Hisui', turnsActive: 0 })];
    const state = createBattleState(p1, p2, {
      winner: 1,
      turn: 3,
      logs: toLogs(`
A Batalha Começou!
Você enviou Beedrill!
O oponente enviou Typhlosion!
--- Início do Turno 1 ---
--- Início do Turno 2 ---
      `),
    });

    const summary = computeBattleSummary(state);

    expect(summary.mostActive?.pokemon.name).toBe('Mega Beedrill');
    expect(summary.mostActive?.value).toBe('2 turnos em campo');
  });

  it('usa turnsActive como fallback quando os logs não têm marcadores de turno', () => {
    const p1 = [createPokemon({ id: 1, name: 'A', turnsActive: 3 })];
    const p2 = [createPokemon({ id: 2, name: 'B', turnsActive: 4 })];
    const state = createBattleState(p1, p2, { winner: 2, turn: 5, logs: [] });

    const summary = computeBattleSummary(state);

    expect(summary.mostActive?.pokemon.name).toBe('B');
    expect(summary.mostActive?.value).toBe('4 turnos em campo');
    expect(summary.totalTurns).toBe(4);
  });

  it('usa singular quando o Pokémon mais ativo ficou 1 turno em campo', () => {
    const p1 = [createPokemon({ id: 1, name: 'A' })];
    const p2 = [createPokemon({ id: 2, name: 'B' })];
    const state = createBattleState(p1, p2, {
      winner: 1,
      turn: 2,
      logs: toLogs(`
A Batalha Começou!
Você enviou A!
O oponente enviou B!
--- Início do Turno 1 ---
      `),
    });

    const summary = computeBattleSummary(state);

    expect(summary.mostActive?.value).toBe('1 turno em campo');
  });

  it('desempata o Menos Efetivo pelo menor número de golpes usados quando todos desmaiaram', () => {
    const p1 = [
      createPokemon({ id: 1, name: 'Kingler', hp: 0, maxHP: 100, isFainted: true, moves: [createMove({ uses: 34, maxUses: 35 })] }),
      createPokemon({ id: 2, name: 'Hatenna', hp: 0, maxHP: 100, isFainted: true, moves: [createMove({ uses: 35, maxUses: 35 })] }),
      createPokemon({ id: 3, name: 'Lileep', hp: 0, maxHP: 100, isFainted: true, moves: [createMove({ uses: 33, maxUses: 35 })] }),
    ];
    const p2 = [createPokemon({ id: 9, name: 'Alomomola', hp: 67, maxHP: 100 })];
    const state = createBattleState(p1, p2, { winner: 2, turn: 4, logs: [] });

    const summary = computeBattleSummary(state);

    expect(summary.leastEffective?.pokemon.name).toBe('Hatenna');
    expect(summary.hero?.pokemon.name).toBe('Alomomola');
  });
});
