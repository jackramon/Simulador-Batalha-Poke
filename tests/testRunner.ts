import { Move, LogEntry } from '../types';
import { createDummy, createBattleState } from './factories';
import { handleSeedFlareEffect } from '../services/engine/handlers/moves/seedFlare';
import { handlePlasmaFistsEffect } from '../services/engine/handlers/moves/plasmaFists';
import { handleFleurCannonEffect } from '../services/engine/handlers/moves/fleurCannon';
import { resolveEffectiveType } from '../services/engine/movePipeline';
import { calculateDamage } from '../services/engine/handlers/damageUtils';
import { calculateHitChance } from '../services/engine/mechanics/accuracy';
import { getRevengePower } from '../services/engine/handlers/moves/revenge';
import { handleMagneticFlux } from '../services/engine/handlers/moves/magneticFlux';
import { handleSpinOutEffect } from '../services/engine/handlers/moves/spinOut';
import { getMagnitudePower } from '../services/engine/handlers/moves/magnitude';
import { getPunishmentPower } from '../services/engine/handlers/moves/punishment';
import { getPsybladePower } from '../services/engine/handlers/moves/psyblade';
import { triggerDesolateLand } from '../services/engine/handlers/abilities/desolate_land';
import { validateMoveExecution } from '../services/engine/steps/preMoveValidation';
import { getDamageMultiplier } from '../services/engine/handlers/abilities/tera_shell';
import { handleSandsearStormEffect } from '../services/engine/handlers/moves/sandsearStorm';
import { handleCoaching } from '../services/engine/handlers/moves/coaching';
import { handlePerishSongStart, handlePerishCount } from '../services/engine/handlers/moves/perish_song';
import { handleStrengthSap } from '../services/engine/handlers/moves/strengthSap';
import { handleIonDeluge, getEffectiveMoveType } from '../services/engine/handlers/moves/ionDeluge';
import { handleHowl } from '../services/engine/handlers/moves/howl';
import { executeMove } from '../services/engine/moves';
import { getAbilityDamageMultiplier } from '../services/engine/handlers/abilities/damageModifiers';
import { getEffectiveSpeed } from '../services/battleUtils';
import { handleWeatherDamage } from '../services/engine/handlers/moves/weather_damage';
import { calculateStat } from '../services/engine/handlers/statCalculator';
import { BattlePRNG } from '../utils/prng';
import { processTurnEnd } from '../services/engine/turnEnd';
import { checkRestriction } from '../services/engine/handlers/moves/restrictions';
import { isGrounded } from '../services/engine/handlers/terrain';
import { ITEMS_DATA } from '../data/items';
import { getItemPriorityMod } from '../services/engine/handlers/items/priority';

export function runTests() {
  console.clear();
  console.group('%c🧪 Testes Visuais (Browser Playground)', 'color: #16a34a; font-size: 14px; font-weight: bold;');

  // --- TESTE: SEED FLARE ---
  console.group('%c🌱 Teste: SEED FLARE', 'color: #22c55e;');
  const sfAttacker = createDummy({ name: 'Shaymin-Sky' });
  const sfDefender = createDummy({ name: 'Defensor', hp: 100, maxHP: 100, statStages: { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 } });
  const sfLogs: LogEntry[] = [];
  const sfState = createBattleState([sfAttacker], [sfDefender]);

  handleSeedFlareEffect(sfAttacker, sfDefender, sfLogs, sfState);

  console.log(sfDefender.statStages.spDefense === -2 ? '✅ Sp. Def reduzida em 2 estágios' : `❌ Falha na redução (${sfDefender.statStages.spDefense})`);
  console.groupEnd();

  // --- TESTE: PLASMA FISTS ---
  console.group('%c⚡ Teste: PLASMA FISTS', 'color: #eab308;');
  const pfAttacker = createDummy({ name: 'Zeraora' });
  const pfDefender = createDummy({ name: 'Defensor', hp: 100, maxHP: 100 });
  const pfLogs: LogEntry[] = [];
  const pfState = createBattleState([pfAttacker], [pfDefender]);

  handlePlasmaFistsEffect(pfAttacker, pfDefender, pfLogs, pfState);

  const statusApplied = pfAttacker.statusEffects['plasma-fists'] && pfDefender.statusEffects['plasma-fists'];
  console.log(statusApplied ? '✅ Status aplicado em ambos' : '❌ Falha ao aplicar status');

  const normalMove: Move = { name: 'tackle', type: 'normal' } as Move;
  const ctx = {
      attacker: pfDefender, // Defensor ataca com golpe Normal
      move: normalMove,
      state: pfState,
      effectiveWeather: 'none',
      isGasActive: false,
      ignoresAbilities: false,
      logs: []
  } as any;

  const resolvedCtx = resolveEffectiveType(ctx);
  console.log(resolvedCtx.effectiveType === 'electric' ? '✅ Golpe Normal virou Elétrico' : `❌ Falha na conversão (${resolvedCtx.effectiveType})`);
  console.groupEnd();

  // --- TESTE: BALANÇO BRUTAL ---
  console.group('%c🌪️ Teste: BALANÇO BRUTAL', 'color: #3b82f6;');
  const bbAttacker = createDummy({ name: 'Atacante', attackStat: 100 });
  const bbDefender = createDummy({ name: 'Defensor', hp: 100, maxHP: 100, defenseStat: 100 });
  const bbState = createBattleState([bbAttacker], [bbDefender]);

  const bbMove: Move = {
    name: 'brutal-swing',
    type: 'dark',
    category: 'physical',
    power: 60,
    accuracy: 100,
    pp: 20,
    priority: 0,
    target: 'allAdjacent'
  } as unknown as Move;

  const bbDamage = calculateDamage(bbAttacker, bbDefender, bbMove as unknown as Move, 'none', false, 1, 0, [], bbState);

  console.log(bbDamage > 0 ? `✅ Dano calculado com sucesso: ${bbDamage}` : '❌ Falha no cálculo de dano');
  console.groupEnd();

  // --- TESTE: CANHÃO DE FLOR ---
  console.group('%c🌸 Teste: CANHÃO DE FLOR', 'color: #ec4899;');
  const fcAttacker = createDummy({ name: 'Magearna', spAttackStat: 100 });
  const fcLogs: LogEntry[] = [];
  const fcState = createBattleState([fcAttacker], []);

  handleFleurCannonEffect(fcAttacker, fcLogs, fcState);

  console.log(fcAttacker.statStages.spAttack === -2 ? '✅ Sp. Atk reduzido em 2 estágios' : `❌ Falha na redução (${fcAttacker.statStages.spAttack})`);
  console.groupEnd();

  // --- TESTE: ESFERA DE AURA ---
  console.group('%c🔵 Teste: ESFERA DE AURA', 'color: #3b82f6;');
  const asAttacker = createDummy({ name: 'Lucario' });
  const asDefender = createDummy({ name: 'Defensor', statStages: { accuracy: 0, evasion: 6, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 } });
  const asMove = { name: 'aura-sphere', accuracy: 100 } as any;

  const chance = calculateHitChance(asMove, asAttacker, asDefender, 'none');
  console.log(chance === '∞' ? '✅ Precisão Infinita confirmada' : `❌ Falha (${chance})`);
  console.groupEnd();

  // --- TESTE: REVENGE ---
  console.group('%c👊 Teste: Revenge (Vingança)', 'color: #b91c1c;');
  const revAttacker = createDummy({ name: 'Machamp' });
  const revDefender = createDummy({ name: 'Alakazam' });
  
  // Caso 1: Sem dano
  const revRes1 = getRevengePower(revAttacker, revDefender, 60);
  console.log(revRes1.power === 60 ? '✅ Base Power (60)' : `❌ Falha: ${revRes1.power}`);

  // Caso 2: Com dano do alvo
  revAttacker.statusEffects['avalanche-tracker'] = { turns: 1, sourceMoveName: revDefender.id.toString() };
  const revRes2 = getRevengePower(revAttacker, revDefender, 60);
  console.log(revRes2.power === 120 ? '✅ Boosted Power (120)' : `❌ Falha: ${revRes2.power}`);
  
  console.groupEnd();

  // --- TESTE: MAGNETIC FLUX ---
  console.group('%c🧲 Teste: Magnetic Flux (Fluxo Magnético)', 'color: #facc15;');
  const mfAttacker = createDummy({ name: 'Plusle', ability: 'plus' });
  const mfLogs: LogEntry[] = [];
  const mfState = createBattleState([mfAttacker], []);

  handleMagneticFlux(mfAttacker, mfLogs, mfState);

  console.log(mfAttacker.statStages.defense === 1 ? '✅ Defesa aumentada' : `❌ Falha Defesa (${mfAttacker.statStages.defense})`);
  console.log(mfAttacker.statStages.spDefense === 1 ? '✅ Def. Esp. aumentada' : `❌ Falha Def. Esp. (${mfAttacker.statStages.spDefense})`);

  const mfFailAttacker = createDummy({ name: 'Pikachu', ability: 'static' });
  const mfFailLogs: LogEntry[] = [];
  handleMagneticFlux(mfFailAttacker, mfFailLogs, mfState);
  console.log(mfFailLogs.some(l => l.message.includes('falhou')) ? '✅ Falhou corretamente sem habilidade' : '❌ Não falhou');

  console.groupEnd();

  // --- TESTE: SPIN OUT ---
  console.group('%c⚙️ Teste: Spin Out (Giro Desgovernado)', 'color: #94a3b8;');
  const soAttacker = createDummy({ name: 'Varoom', speedStat: 100 });
  const soLogs: LogEntry[] = [];
  const soState = createBattleState([soAttacker], []);

  handleSpinOutEffect(soAttacker, soLogs, soState);

  console.log(soAttacker.statStages.speed === -2 ? '✅ Velocidade reduzida em 2 estágios' : `❌ Falha na redução (${soAttacker.statStages.speed})`);
  console.groupEnd();

  // --- TESTE: MAGNITUDE ---
  console.group('%c🌋 Teste: Magnitude', 'color: #b45309;');
  const magAttacker = createDummy({ name: 'Golem' });
  const magLogs: LogEntry[] = [];
  
  const magPower = getMagnitudePower(magAttacker, magLogs, new BattlePRNG(42));
  console.log(`✅ Poder Gerado: ${magPower}`);
  console.log(magLogs.some(l => l.message.includes('Magnitude')) ? '✅ Log de Magnitude presente' : '❌ Log ausente');

  console.groupEnd();

  // --- TESTE: PUNISHMENT ---
  console.group('%c⚖️ Teste: Punishment (Punição)', 'color: #7e22ce;');
  const punDefender = createDummy({ name: 'Defensor', statStages: { accuracy: 0, evasion: 0, attack: 2, defense: 0, spAttack: 0, spDefense: 0, speed: 1 } });
  const punLogs: LogEntry[] = [];
  
  const punPower = getPunishmentPower(punDefender, 60, punLogs);
  console.log(punPower === 120 ? `✅ Poder Aumentado: ${punPower} (Base 60 + 3 boosts * 20)` : `❌ Falha: ${punPower}`);
  
  const punDefenderMax = createDummy({ name: 'Defensor Max', statStages: { accuracy: 0, evasion: 0, attack: 6, defense: 6, spAttack: 0, spDefense: 0, speed: 0 } });
  const punPowerMax = getPunishmentPower(punDefenderMax, 60, []);
  console.log(punPowerMax === 200 ? '✅ Cap de 200 respeitado' : `❌ Falha no Cap: ${punPowerMax}`);

  console.groupEnd();

  // --- TESTE: PSYBLADE ---
  console.group('%c⚔️ Teste: Psyblade (Psicolâmina)', 'color: #ec4899;');
  const psyAttacker = createDummy({ name: 'Iron Leaves' });
  const psyLogs: LogEntry[] = [];
  const psyState = createBattleState([psyAttacker], []);
  
  const psyPowerNormal = getPsybladePower(psyAttacker, 80, psyState, []);
  console.log(psyPowerNormal === 80 ? '✅ Poder Normal: 80' : `❌ Falha Normal: ${psyPowerNormal}`);
  
  psyState.terrain = 'electric';
  const psyPowerBoost = getPsybladePower(psyAttacker, 80, psyState, psyLogs);
  console.log(psyPowerBoost === 120 ? '✅ Poder Boostado: 120' : `❌ Falha Boost: ${psyPowerBoost}`);
  console.log(psyLogs.some(l => l.message.includes('Terreno Elétrico')) ? '✅ Log de Terreno presente' : '❌ Log ausente');

  console.groupEnd();

  // --- TESTE: DESOLATE LAND ---
  console.group('%c☀️ Teste: Terra Desolada (Desolate Land)', 'color: #f59e0b;');
  const desAttacker = createDummy({ name: 'Kyogre' });
  const desDefender = createDummy({ name: 'Groudon', ability: 'desolate-land' });
  const desLogs: LogEntry[] = [];
  const desState = createBattleState([desAttacker], [desDefender]);

  const desWeather = triggerDesolateLand(desDefender, desState, desLogs);
  console.log(desWeather === 'sun' ? '✅ Clima alterado para Sol Forte' : `❌ Falha ao alterar clima: ${desWeather}`);
  
  desState.weather = 'sun'; // Simula estado atualizado
  const desMove = { name: 'surf', displayName: 'Surf', type: 'water', damageClass: 'special', power: 90, accuracy: 100, isStatus: false, description: '', uses: 0, maxUses: 10 };
  const desResult = validateMoveExecution(desState, desAttacker, desDefender, desMove, { p1Mode: 'manual', p1TeamSize: 1, p1Input: '', p2Mode: 'manual', p2TeamSize: 1, p2Input: '', opponentMode: 'manual', weatherEnabled: true, terrainEnabled: true, itemsEnabled: true, terastallizationEnabled: false, megaEvolutionEnabled: false, moveLimitEnabled: false, p1AutoMode: false, randomIvs: false, randomLevels: false }, undefined, false, false, false);
  
  console.log(!desResult.canProceed && desResult.logs.some(l => l.message.includes('evaporou no calor extremo')) ? '✅ Ataque de Água evaporado' : '❌ Falha ao evaporar ataque de Água');

  console.groupEnd();

  // --- TESTE: TERA SHELL ---
  console.group('%c🐢 Teste: Carapaça Tera (Tera Shell)', 'color: #6366f1;');
  const teraDefender = createDummy({ name: 'Terapagos', ability: 'tera-shell', hp: 100, maxHP: 100 });
  const teraLogs: LogEntry[] = [];
  
  // Teste 1: Ataque Super Efetivo (2.0) -> Deve virar 0.5 (Mult = 0.25)
  const multSuper = getDamageMultiplier(teraDefender, 2.0, teraLogs);
  console.log(multSuper === 0.25 ? '✅ Resistiu ataque Super Efetivo (2.0 -> 0.5)' : `❌ Falha Super Efetivo: ${multSuper}`);

  // Teste 2: Ataque Neutro (1.0) -> Deve virar 0.5 (Mult = 0.5)
  const multNeutral = getDamageMultiplier(teraDefender, 1.0, teraLogs);
  console.log(multNeutral === 0.5 ? '✅ Resistiu ataque Neutro (1.0 -> 0.5)' : `❌ Falha Neutro: ${multNeutral}`);

  // Teste 3: HP Baixo -> Não deve ativar
  teraDefender.hp = 50;
  const multLowHP = getDamageMultiplier(teraDefender, 2.0, teraLogs);
  console.log(multLowHP === 1.0 ? '✅ Inativo com HP baixo' : `❌ Ativou incorretamente com HP baixo: ${multLowHP}`);

  console.groupEnd();

  // --- TESTE: SANDSEAR STORM ---
  console.group('%c🏜️ Teste: Tempestade de Areia Escaldante (Sandsear Storm)', 'color: #d97706;');
  const sandAttacker = createDummy({ name: 'Landorus' });
  const sandDefender = createDummy({ name: 'Defensor', hp: 100, maxHP: 100 });
  const sandLogs: LogEntry[] = [];
  const sandState = createBattleState([sandAttacker], [sandDefender]);

  handleSandsearStormEffect(sandAttacker, sandDefender, sandLogs, sandState);

  console.log(sandDefender.statusEffects['burn'] ? '✅ Queimadura aplicada' : '❌ Falha ao aplicar queimadura');
  console.groupEnd();

  // --- TESTE: COACHING ---
  console.group('%c🥋 Teste: Instrução (Coaching)', 'color: #ef4444;');
  const coachAttacker = createDummy({ name: 'Riolu' });
  const coachLogs: LogEntry[] = [];
  const coachState = createBattleState([coachAttacker], []);

  handleCoaching(coachAttacker, coachLogs, coachState);

  console.log(coachAttacker.statStages.attack === 1 ? '✅ Attack +1' : '❌ Falha Attack');
  console.log(coachAttacker.statStages.defense === 1 ? '✅ Defense +1' : '❌ Falha Defense');
  console.groupEnd();

  // --- TESTE: PERISH SONG ---
  console.group('%c🎶 Teste: Canção do Perecer (Perish Song)', 'color: #a855f7;');
  const perishAttacker = createDummy({ name: 'Lapras' });
  const perishDefender = createDummy({ name: 'Politoed' });
  const perishLogs: LogEntry[] = [];
  const perishState = createBattleState([perishAttacker], [perishDefender]);

  handlePerishSongStart(perishAttacker, perishLogs, perishState);
  console.log(perishAttacker.statusEffects['perish-song'] ? '✅ Status aplicado em Attacker' : '❌ Falha Attacker');
  console.log(perishDefender.statusEffects['perish-song'] ? '✅ Status aplicado em Defender' : '❌ Falha Defender');

  // Simula contagem
  perishAttacker.statusEffects['perish-song'].turns = 1;
  handlePerishCount(perishAttacker, perishLogs);
  console.log(perishAttacker.isFainted ? '✅ Attacker desmaiou na contagem 0' : '❌ Falha ao desmaiar');

  console.groupEnd();

  // --- TESTE: STRENGTH SAP ---
  console.group('%c🍄 Teste: Drenagem de Força (Strength Sap)', 'color: #16a34a;');
  const sapAttacker = createDummy({ name: 'Shiinotic', hp: 50, maxHP: 100 });
  const sapDefender = createDummy({ name: 'Machamp', attackStat: 130 });
  const sapLogs: LogEntry[] = [];
  const sapState = createBattleState([sapAttacker], [sapDefender]);

  handleStrengthSap(sapAttacker, sapDefender, sapLogs, sapState);

  console.log(sapAttacker.hp > 50 ? `✅ Curou HP (Atual: ${sapAttacker.hp})` : '❌ Falha ao curar');
  console.log(sapDefender.statStages.attack === -1 ? '✅ Attack -1' : '❌ Falha ao reduzir Attack');
  console.groupEnd();

  // --- TESTE: ION DELUGE ---
  console.group('%c⚡ Teste: Ion Deluge (Dilúvio de Íons)', 'color: #eab308;');
  const ionAttacker = createDummy({ name: 'Zeraora' });
  const ionDefender = createDummy({ name: 'Defensor' });
  const ionLogs: LogEntry[] = [];
  const ionState = createBattleState([ionAttacker], [ionDefender]);

  handleIonDeluge(ionAttacker, ionDefender, ionLogs, ionState);

  console.log(ionState.ionDelugeActive ? '✅ Efeito de campo ativo' : '❌ Falha ao ativar efeito');

  const ionNormalMove: Move = { name: 'tackle', type: 'normal', damageClass: 'physical' } as Move;
  const ionEffectiveType = getEffectiveMoveType(ionState, ionNormalMove);
  console.log(ionEffectiveType === 'electric' ? '✅ Golpe Normal virou Elétrico' : `❌ Falha na conversão (${ionEffectiveType})`);

  const ionFireMove: Move = { name: 'ember', type: 'fire', damageClass: 'special' } as Move;
  const ionFireEffectiveType = getEffectiveMoveType(ionState, ionFireMove);
  console.log(ionFireEffectiveType === 'fire' ? '✅ Golpe de Fogo inalterado' : `❌ Falha na preservação (${ionFireEffectiveType})`);

  console.groupEnd();

  // --- TESTE: UIVO (HOWL) ---
  console.group('%c🐺 Teste: Uivo (Howl)', 'color: #3b82f6;');
  const howlAttacker = createDummy({ name: 'Atacante' });
  const howlDefender = createDummy({ name: 'Defensor', hp: 100, maxHP: 100 });
  const howlLogs: LogEntry[] = [];
  const howlState = createBattleState([howlAttacker], [howlDefender]);

  handleHowl(howlAttacker, howlLogs, howlState);

  console.log(howlAttacker.statStages.attack === 1 ? '✅ Ataque aumentado' : '❌ Falha ao aumentar ataque');
  console.groupEnd();

  // --- TESTE: REGRAS 4.1.1 (TERA STELLAR, ROCKY PAYLOAD, CRÍTICO, SURGE SURFER, SNOW/HAIL) ---
  console.group('%c🔧 Teste: Regras 4.1.1', 'color: #7c3aed;');
  const smokeConfig = {
    p1Mode: 'manual', p1TeamSize: 1, p1Input: '', p2Mode: 'manual', p2TeamSize: 1, p2Input: '',
    opponentMode: 'manual', weatherEnabled: false, terrainEnabled: false, itemsEnabled: false,
    terastallizationEnabled: true, megaEvolutionEnabled: false, moveLimitEnabled: false,
    p1AutoMode: false, randomIvs: false, randomLevels: false,
    forceAccuracyOutcome: 'hit', fixedRoll: 92.5,
  } as any;

  const stellarMove: Move = { name: 'thunder-shock', type: 'electric', power: 60, damageClass: 'special', accuracy: 100 } as Move;
  const stellarDamage = (defenderOverrides: Record<string, unknown>) => {
    const attacker = createDummy({ id: 901, name: 'Atacante 4.1.1', types: ['normal'], attackStat: 120, spAttackStat: 120, speedStat: 120, moves: [stellarMove] });
    const defender = createDummy({ id: 902, name: 'Defensor 4.1.1', types: ['water'], hp: 400, maxHP: 400, defenseStat: 100, spDefenseStat: 100, speedStat: 80, ...defenderOverrides });
    const state = createBattleState([attacker], [defender], { prngState: { seed: 4111, state: 4111, cursor: 0 } });
    const result = executeMove(state, attacker, defender, stellarMove, smokeConfig);
    return { lost: 400 - result.newState.currentPokemon2!.hp, messages: result.logs.map(entry => entry.message) };
  };
  const stellarBaseline = stellarDamage({});
  const stellarDefense = stellarDamage({ isTerastallized: true, teraType: 'stellar' });
  console.log(stellarDefense.lost === stellarBaseline.lost && stellarDefense.messages.includes('É super efetivo!')
    ? '✅ 4.1.1 Tera Stellar preserva os tipos defensivos e a eficácia'
    : `❌ 4.1.1 Tera Stellar divergiu (${stellarDefense.lost} vs ${stellarBaseline.lost})`);

  const rockyAttacker = createDummy({ name: 'Bombirdier', ability: 'rocky-payload' });
  const rockyMove: Move = { name: 'rock-slide', type: 'rock', power: 75, damageClass: 'physical', accuracy: 100 } as Move;
  const rockyMultiplier = getAbilityDamageMultiplier(rockyAttacker, createDummy(), rockyMove, 0, [], 'none', false, undefined, 1);
  console.log(rockyMultiplier === 1.5
    ? '✅ 4.1.1 Rocky Payload multiplica por 1.5'
    : `❌ 4.1.1 Rocky Payload multiplicou por ${rockyMultiplier}`);

  const critMove: Move = { name: 'golpe-fixo', type: 'normal', power: 80, damageClass: 'physical', accuracy: 100 } as Move;
  const critDamage = (attackStage: number, defenseStage: number) => {
    const attacker = createDummy({ types: ['normal'], attackStat: 120, speedStat: 100, moves: [critMove], statStages: { accuracy: 0, evasion: 0, attack: attackStage, defense: 0, spAttack: 0, spDefense: 0, speed: 0 } });
    const defender = createDummy({ types: ['normal'], hp: 500, maxHP: 500, defenseStat: 100, speedStat: 80, statStages: { accuracy: 0, evasion: 0, attack: 0, defense: defenseStage, spAttack: 0, spDefense: 0, speed: 0 } });
    const state = createBattleState([attacker], [defender]);
    return calculateDamage(attacker, defender, critMove, 'none', true, 1, 0, [], state, 92.5);
  };
  console.log(critDamage(-2, 0) === critDamage(0, 0) && critDamage(0, 2) === critDamage(0, 0) && critDamage(2, 0) > critDamage(0, 0)
    ? '✅ 4.1.1 Crítico ignora somente os estágios oficiais'
    : '❌ 4.1.1 Crítico tratou os estágios incorretamente');

  const surfer = createDummy({ speedStat: 100, ability: 'surge-surfer' });
  const surferBase = getEffectiveSpeed(surfer, 'none', false, 'none', false);
  console.log(getEffectiveSpeed(surfer, 'none', false, 'electric', false) === surferBase * 2
    && getEffectiveSpeed(surfer, 'none', false, 'grass', false) === surferBase
    && getEffectiveSpeed(surfer, 'none', false, 'electric', true) === surferBase
    ? '✅ 4.1.1 Surge Surfer dobra somente no terreno elétrico e respeita a supressão'
    : '❌ 4.1.1 Surge Surfer aplicou a velocidade incorretamente');

  const snowTarget = createDummy({ types: ['normal'], hp: 160, maxHP: 160 });
  const snowLogs: LogEntry[] = [];
  handleWeatherDamage(snowTarget, 'snow', snowLogs);
  const hailTarget = createDummy({ types: ['normal'], hp: 160, maxHP: 160 });
  const hailLogs: LogEntry[] = [];
  handleWeatherDamage(hailTarget, 'hail', hailLogs);
  const iceTarget = createDummy({ types: ['ice'], defenseStat: 100 });
  const iceBase = calculateStat(iceTarget, 'defense', 'none');
  console.log(snowTarget.hp === 160 && snowLogs.length === 0
    && hailTarget.hp < 160
    && calculateStat(iceTarget, 'defense', 'snow') === Math.floor(iceBase * 1.5)
    ? '✅ 4.1.1 Snow não causa dano, mantém a Defesa de Gelo e o Hail legado segue separado'
    : '❌ 4.1.1 Snow/Hail divergiram');
  console.groupEnd();

  // --- TESTE: EFEITOS TEMPORÁRIOS 4.1.2 (TAUNT, ENCORE, DISABLE, MAGNET RISE, TELEKINESIS, GLAIVE RUSH) ---
  console.group('%c⏱️ Teste: Efeitos temporários 4.1.2', 'color: #7c3aed;');
  const smokeStatusMove: Move = { name: 'howl', displayName: 'Uivo', type: 'normal', power: 0, isStatus: true, damageClass: 'status', accuracy: 100 } as Move;
  const smokeDamageMove: Move = { name: 'tackle', displayName: 'Investida', type: 'normal', power: 40, isStatus: false, damageClass: 'physical', accuracy: 100 } as Move;
  const tickState = (overrides: Record<string, { turns: number; moveName?: string }>) => {
    const user = createDummy({ id: 921, name: 'Efeito 4.1.2', types: ['normal'], moves: [], speedStat: 100 });
    const enemy = createDummy({ id: 922, name: 'Alvo 4.1.2', types: ['normal'], hp: 400, maxHP: 400, speedStat: 80 });
    const state = createBattleState([user], [enemy]);
    Object.entries(overrides).forEach(([status, effect]) => { state.currentPokemon1!.statusEffects[status] = { ...effect }; });
    return state;
  };

  const tauntState = tickState({ taunt: { turns: 3 } });
  const tauntBlockedBefore = checkRestriction(tauntState.currentPokemon1!, smokeStatusMove, []) === false;
  const taunt1 = processTurnEnd(tauntState, smokeConfig);
  const taunt2 = processTurnEnd(taunt1.newState, smokeConfig);
  const taunt3 = processTurnEnd(taunt2.newState, smokeConfig);
  const tauntReleased = checkRestriction(taunt3.newState.currentPokemon1!, smokeStatusMove, []) === true;
  console.log(taunt1.newState.currentPokemon1!.statusEffects.taunt?.turns === 2
    && taunt2.newState.currentPokemon1!.statusEffects.taunt?.turns === 1
    && taunt3.newState.currentPokemon1!.statusEffects.taunt === undefined
    && tauntBlockedBefore && tauntReleased
    ? '✅ 4.1.2 Taunt decrementa 3→0 e libera os golpes de status'
    : '❌ 4.1.2 Taunt divergiu');

  const encoreState = tickState({ encore: { turns: 1, moveName: 'tackle' } });
  encoreState.currentPokemon1!.heldItem = 'choice-scarf';
  encoreState.currentPokemon1!.lockedMove = 'tackle';
  const encoreTicked = processTurnEnd(encoreState, smokeConfig);
  console.log(encoreTicked.newState.currentPokemon1!.statusEffects.encore === undefined
    && encoreTicked.newState.currentPokemon1!.lockedMove === 'tackle'
    ? '✅ 4.1.2 Encore expira sem apagar o lockedMove de Choice'
    : '❌ 4.1.2 Encore apagou o lock de Choice');

  const disableState = tickState({});
  disableState.currentPokemon1!.disabledMoves = { tackle: 1, howl: 3 };
  const disableTicked = processTurnEnd(disableState, smokeConfig);
  const disableCounters = disableTicked.newState.currentPokemon1!.disabledMoves;
  console.log(disableCounters && Object.keys(disableCounters).length === 1 && disableCounters.howl === 2
    ? '✅ 4.1.2 Disable decrementa e remove somente o contador expirado'
    : '❌ 4.1.2 Disable manteve contadores incorretos');

  const magnetState = tickState({ 'magnet-rise': { turns: 5 } });
  const magnetGroundedBefore = isGrounded(magnetState.currentPokemon1!);
  let magnetChain = magnetState;
  for (let turn = 0; turn < 5; turn += 1) magnetChain = processTurnEnd(magnetChain, smokeConfig).newState;
  console.log(magnetGroundedBefore === false
    && magnetChain.currentPokemon1!.statusEffects['magnet-rise'] === undefined
    && isGrounded(magnetChain.currentPokemon1!) === true
    ? '✅ 4.1.2 Magnet Rise decrementa 5 turnos e devolve a imunidade ao solo'
    : '❌ 4.1.2 Magnet Rise divergiu');

  const telekinesisState = tickState({ telekinesis: { turns: 3 } });
  const telekinesisHitBefore = calculateHitChance(smokeStatusMove, telekinesisState.currentPokemon2!, telekinesisState.currentPokemon1!, 'none');
  const telekinesisGroundedBefore = isGrounded(telekinesisState.currentPokemon1!);
  let telekinesisChain = telekinesisState;
  for (let turn = 0; turn < 3; turn += 1) telekinesisChain = processTurnEnd(telekinesisChain, smokeConfig).newState;
  const telekinesisHitAfter = calculateHitChance(smokeStatusMove, telekinesisChain.currentPokemon2!, telekinesisChain.currentPokemon1!, 'none');
  console.log(telekinesisHitBefore === '∞' && telekinesisGroundedBefore === false
    && telekinesisChain.currentPokemon1!.statusEffects['telekinesis'] === undefined
    && isGrounded(telekinesisChain.currentPokemon1!) === true && telekinesisHitAfter === 100
    ? '✅ 4.1.2 Telekinesis expira e encerra imunidade ao solo e precisão garantida'
    : '❌ 4.1.2 Telekinesis divergiu');

  const glaiveState = tickState({ 'glaive-rush': { turns: 2 } });
  const glaiveHitBefore = calculateHitChance(smokeDamageMove, glaiveState.currentPokemon2!, glaiveState.currentPokemon1!, 'none');
  const glaiveDamageBefore = calculateDamage(glaiveState.currentPokemon2!, glaiveState.currentPokemon1!, smokeDamageMove, 'none', false, 1, 0, [], glaiveState, 100);
  let glaiveChain = glaiveState;
  for (let turn = 0; turn < 2; turn += 1) glaiveChain = processTurnEnd(glaiveChain, smokeConfig).newState;
  const glaiveHitAfter = calculateHitChance(smokeDamageMove, glaiveChain.currentPokemon2!, glaiveChain.currentPokemon1!, 'none');
  const glaiveDamageAfter = calculateDamage(glaiveChain.currentPokemon2!, glaiveChain.currentPokemon1!, smokeDamageMove, 'none', false, 1, 0, [], glaiveChain, 100);
  console.log(glaiveHitBefore === '∞' && glaiveDamageBefore === glaiveDamageAfter * 2
    && glaiveChain.currentPokemon1!.statusEffects['glaive-rush'] === undefined
    && glaiveHitAfter === 100
    ? '✅ 4.1.2 Glaive Rush expira e encerra dano dobrado e precisão garantida'
    : '❌ 4.1.2 Glaive Rush divergiu');
  console.groupEnd();

  // --- TESTE: HABILIDADES 4.1.3 (VALE OURO E AS QUATRO RUÍNAS) ---
  console.group('%c🏅 Teste: Habilidades 4.1.3', 'color: #b45309;');
  const smokeGolden = createDummy({
    id: 931, name: 'Gholdengo', ability: 'good-as-gold', types: ['normal'],
    hp: 300, maxHP: 300, attackStat: 100, defenseStat: 100, spAttackStat: 100, spDefenseStat: 100, speedStat: 80,
  });
  const smokeRuinAttacker = createDummy({
    id: 932, name: 'Atacante 4.1.3', types: ['normal'],
    attackStat: 120, spAttackStat: 120, speedStat: 120,
  });
  const smokeToxic: Move = {
    name: 'toxic', displayName: 'Tóxico', type: 'poison', power: 0, accuracy: 100,
    isStatus: true, damageClass: 'status', effect: { status: 'poison', chance: 100 },
  } as Move;
  const smokeTackle: Move = {
    name: 'tackle', displayName: 'Investida', type: 'normal', power: 60, accuracy: 100,
    isStatus: false, damageClass: 'physical',
  } as Move;
  const smokeRock: Move = {
    name: 'stealth-rock', displayName: 'Pedras Flutuantes', type: 'rock', power: 0, accuracy: 100,
    isStatus: true, damageClass: 'status',
  } as Move;

  const toxicState = createBattleState([smokeRuinAttacker], [smokeGolden], { prngState: { seed: 4131, state: 4131, cursor: 0 } });
  const toxicResult = executeMove(toxicState, toxicState.currentPokemon1!, toxicState.currentPokemon2!, smokeToxic, smokeConfig);
  const tackleState = createBattleState([smokeRuinAttacker], [smokeGolden], { prngState: { seed: 4132, state: 4132, cursor: 0 } });
  const tackleResult = executeMove(tackleState, tackleState.currentPokemon1!, tackleState.currentPokemon2!, smokeTackle, smokeConfig);
  const rockState = createBattleState([smokeRuinAttacker], [smokeGolden], { prngState: { seed: 4133, state: 4133, cursor: 0 } });
  const rockResult = executeMove(rockState, rockState.currentPokemon1!, rockState.currentPokemon2!, smokeRock, smokeConfig);
  console.log(
    toxicResult.newState.currentPokemon2!.statusEffects.poison === undefined
    && toxicResult.logs.some(entry => entry.message.includes('corpo dourado'))
    && tackleResult.newState.currentPokemon2!.hp < 300
    && rockResult.newState.p2Hazards.stealthRock === true
      ? '✅ 4.1.3 Vale Ouro bloqueia status do oponente, aceita dano e não bloqueia hazards'
      : '❌ 4.1.3 Vale Ouro divergiu',
  );

  const ruinStages = { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 };
  const ruinCounters = [
    ['Contas da Ruína', 'beads-of-ruin', 'spDefense'],
    ['Espada da Ruína', 'sword-of-ruin', 'defense'],
    ['Tabuletas da Ruína', 'tablets-of-ruin', 'attack'],
    ['Vaso da Ruína', 'vessel-of-ruin', 'spAttack'],
  ] as const;
  const ruinOk = ruinCounters.every(([, ability, stat]) => {
    const target = createDummy({
      id: 933, name: 'Alvo Ruína', ability: 'synchronize', types: ['normal'], statStages: { ...ruinStages },
    });
    const holder = createDummy({
      id: 934, name: 'Portador Ruína', ability, types: ['normal'], statStages: { ...ruinStages },
    });
    const base = calculateStat(target, stat, 'none');
    const reduced = calculateStat(target, stat, 'none', false, false, 'none', false, false, ability);
    const kept = calculateStat(holder, stat, 'none', false, false, 'none', false, false, ability);
    return reduced === Math.floor(base * 0.75) && kept === base;
  });
  console.log(
    ruinOk
      ? '✅ 4.1.3 As quatro habilidades da Ruína reduzem 25% do atributo dos outros e preservam o portador'
      : '❌ 4.1.3 As habilidades da Ruína divergiram',
  );
  console.groupEnd();

  // --- TESTE: HABILIDADES 4.6.1 (PELE MILAGROSA, MAJESTADE REAL, MÁGICO E CORRENTE TÓXICA) ---
  console.group('%c✨ Teste: Habilidades 4.6.1', 'color: #7c3aed;');
  const accuracyConfig = { ...smokeConfig, forceAccuracyOutcome: undefined } as any;
  const buildAbilityState = (p1: any, p2: any, seed: number) =>
    createBattleState([p1], [p2], { prngState: { seed, state: seed, cursor: 0 } });
  const smokeGrowl: Move = {
    name: 'growl', displayName: 'Rosnado', type: 'normal', power: 0, accuracy: 100,
    isStatus: true, damageClass: 'status', effect: { status: 'attack-down', chance: 100 },
  } as Move;
  const smokeQuickAttack: Move = {
    name: 'quick-attack', displayName: 'Ataque Rápido', type: 'normal', power: 40, accuracy: 100,
    priority: 1, damageClass: 'physical',
  } as Move;

  const peleAttacker = () => createDummy({ id: 941, name: 'Atacante Pele', types: ['normal'], speedStat: 130 });
  const peleControlState = buildAbilityState(
    peleAttacker(),
    createDummy({ id: 942, name: 'Alvo Pele', ability: 'synchronize', types: ['normal'], speedStat: 60 }),
    1,
  );
  const peleControl = executeMove(peleControlState, peleControlState.currentPokemon1!, peleControlState.currentPokemon2!, smokeGrowl, accuracyConfig);
  const peleState = buildAbilityState(
    peleAttacker(),
    createDummy({ id: 943, name: 'Alvo Pele Milagrosa', ability: 'wonder-skin', types: ['normal'], speedStat: 60 }),
    1,
  );
  const pele = executeMove(peleState, peleState.currentPokemon1!, peleState.currentPokemon2!, smokeGrowl, accuracyConfig);
  console.log(
    peleControl.newState.currentPokemon2!.statStages.attack === -1
    && pele.newState.currentPokemon2!.statStages.attack === 0
      ? '✅ 4.6.1 Pele Milagrosa limita golpes de status direcionados ao portador a 50%'
      : '❌ 4.6.1 Pele Milagrosa divergiu',
  );

  const majBlockedState = buildAbilityState(
    createDummy({ id: 944, name: 'Atacante Majestade', types: ['normal'], speedStat: 90 }),
    createDummy({ id: 945, name: 'Alvo Majestade', ability: 'queenly-majesty', types: ['normal'], speedStat: 60 }),
    4612,
  );
  const majBlocked = executeMove(majBlockedState, majBlockedState.currentPokemon1!, majBlockedState.currentPokemon2!, smokeQuickAttack, smokeConfig);
  const majFreeState = buildAbilityState(
    createDummy({ id: 944, name: 'Atacante Majestade', types: ['normal'], speedStat: 90 }),
    createDummy({ id: 945, name: 'Alvo Majestade', ability: 'queenly-majesty', types: ['normal'], speedStat: 60 }),
    4612,
  );
  const majFree = executeMove(majFreeState, majFreeState.currentPokemon1!, majFreeState.currentPokemon2!, smokeTackle, smokeConfig);
  console.log(
    majBlocked.newState.currentPokemon2!.hp === majBlockedState.currentPokemon2!.maxHP
    && majFree.newState.currentPokemon2!.hp < majFreeState.currentPokemon2!.maxHP
      ? '✅ 4.6.1 Majestade Real bloqueia prioridade e preserva golpes sem prioridade'
      : '❌ 4.6.1 Majestade Real divergiu',
  );

  const magState = buildAbilityState(
    createDummy({ id: 946, name: 'Mago', ability: 'magician', types: ['normal'], speedStat: 130 }),
    createDummy({ id: 947, name: 'Alvo Mago', ability: 'synchronize', types: ['normal'], speedStat: 60, heldItem: 'leftovers' }),
    4613,
  );
  const mag = executeMove(magState, magState.currentPokemon1!, magState.currentPokemon2!, smokeTackle, { ...smokeConfig, itemsEnabled: true } as any);
  console.log(
    mag.newState.currentPokemon1!.heldItem === 'leftovers'
    && mag.newState.currentPokemon2!.heldItem === null
      ? '✅ 4.6.1 Mágico rouba o item do alvo no acerto quando o portador está sem item'
      : '❌ 4.6.1 Mágico divergiu',
  );

  const toxState = buildAbilityState(
    createDummy({ id: 948, name: 'Atacante Tóxico', ability: 'toxic-chain', types: ['normal'], speedStat: 130 }),
    createDummy({ id: 949, name: 'Alvo Tóxico', ability: 'synchronize', types: ['normal'], speedStat: 60 }),
    1,
  );
  const tox = executeMove(toxState, toxState.currentPokemon1!, toxState.currentPokemon2!, smokeTackle, smokeConfig);
  const toxControlState = buildAbilityState(
    createDummy({ id: 948, name: 'Atacante Tóxico', ability: 'synchronize', types: ['normal'], speedStat: 130 }),
    createDummy({ id: 949, name: 'Alvo Tóxico', ability: 'synchronize', types: ['normal'], speedStat: 60 }),
    1,
  );
  const toxControl = executeMove(toxControlState, toxControlState.currentPokemon1!, toxControlState.currentPokemon2!, smokeTackle, smokeConfig);
  console.log(
    tox.newState.currentPokemon2!.statusEffects.toxic !== undefined
    && toxControl.newState.currentPokemon2!.statusEffects.toxic === undefined
    && (tox.newState.prngState?.cursor ?? 0) === (toxControl.newState.prngState?.cursor ?? 0) + 1
      ? '✅ 4.6.1 Corrente Tóxica aplica tóxico e consome exatamente um draw'
      : '❌ 4.6.1 Corrente Tóxica divergiu',
  );
  console.groupEnd();

  // --- TESTE: ITENS 4.6.3.1 (FAIXA DE FOCO, SEGURO FRAQUEZA, BALÃO DE AR E ÓCULOS DE PROTEÇÃO) ---
  console.group('%c🎒 Teste: Itens 4.6.3.1', 'color: #7c3aed;');
  const buildItemState = (p1: any, p2: any, seed: number) =>
    createBattleState([p1], [p2], { prngState: { seed, state: seed, cursor: 0 } });
  const itemConfig = { ...smokeConfig, itemsEnabled: true, moveLimitEnabled: true } as any;
  const smokeSmash: Move = {
    name: 'tackle', displayName: 'Investida', type: 'normal', power: 250, accuracy: 100,
    isStatus: false, damageClass: 'physical',
  } as Move;
  const smokeFlame: Move = {
    name: 'flamethrower', displayName: 'Lança-Chamas', type: 'fire', power: 60, accuracy: 100,
    isStatus: false, damageClass: 'special',
  } as Move;
  const smokeQuake: Move = {
    name: 'earthquake', displayName: 'Terremoto', type: 'ground', power: 100, accuracy: 100,
    isStatus: false, damageClass: 'physical',
  } as Move;
  const smokePowder: Move = {
    name: 'sleep-powder', displayName: 'Pó do Sono', type: 'grass', power: 0, accuracy: 100,
    isStatus: true, damageClass: 'status', effect: { status: 'sleep', chance: 100 },
  } as Move;

  const sashState = buildItemState(
    createDummy({ id: 951, name: 'Atacante Faixa', types: ['normal'], attackStat: 120, speedStat: 120 }),
    createDummy({ id: 952, name: 'Portador Faixa', types: ['normal'], hp: 100, maxHP: 100, defenseStat: 100, speedStat: 60, heldItem: 'focus-sash', hadItem: true }),
    4631,
  );
  const sash = executeMove(sashState, sashState.currentPokemon1!, sashState.currentPokemon2!, smokeSmash, itemConfig);
  console.log(
    sash.newState.currentPokemon2!.hp === 1 && sash.newState.currentPokemon2!.heldItem === null
      ? '✅ 4.6.3.1 Faixa de Foco evita o KO com PV cheio e é consumida'
      : '❌ 4.6.3.1 Faixa de Foco divergiu',
  );

  const policyState = buildItemState(
    createDummy({ id: 953, name: 'Atacante Seguro', types: ['fire'], spAttackStat: 120, speedStat: 120 }),
    createDummy({ id: 954, name: 'Portador Seguro', types: ['grass'], hp: 300, maxHP: 300, speedStat: 60, heldItem: 'weakness-policy', hadItem: true }),
    4632,
  );
  const policy = executeMove(policyState, policyState.currentPokemon1!, policyState.currentPokemon2!, smokeFlame, itemConfig);
  console.log(
    policy.newState.currentPokemon2!.statStages.attack === 2
    && policy.newState.currentPokemon2!.statStages.spAttack === 2
    && policy.newState.currentPokemon2!.heldItem === null
      ? '✅ 4.6.3.1 Seguro Fraqueza sobe +2 Atq/+2 Atq. Esp. e é consumido no golpe super efetivo'
      : '❌ 4.6.3.1 Seguro Fraqueza divergiu',
  );

  const balloonImmuneState = buildItemState(
    createDummy({ id: 955, name: 'Atacante Balão', types: ['normal'], attackStat: 120, speedStat: 120 }),
    createDummy({ id: 956, name: 'Portador Balão', types: ['normal'], hp: 300, maxHP: 300, speedStat: 60, heldItem: 'air-balloon', hadItem: true }),
    4633,
  );
  const balloonImmune = executeMove(balloonImmuneState, balloonImmuneState.currentPokemon1!, balloonImmuneState.currentPokemon2!, smokeQuake, itemConfig);
  const balloonPopState = buildItemState(
    createDummy({ id: 955, name: 'Atacante Balão', types: ['normal'], attackStat: 120, speedStat: 120 }),
    createDummy({ id: 956, name: 'Portador Balão', types: ['normal'], hp: 300, maxHP: 300, speedStat: 60, heldItem: 'air-balloon', hadItem: true }),
    4634,
  );
  const balloonPop = executeMove(balloonPopState, balloonPopState.currentPokemon1!, balloonPopState.currentPokemon2!, smokeTackle, itemConfig);
  console.log(
    balloonImmune.newState.currentPokemon2!.hp === 300
    && balloonImmune.newState.currentPokemon2!.heldItem === 'air-balloon'
    && balloonPop.newState.currentPokemon2!.heldItem === null
      ? '✅ 4.6.3.1 Balão de Ar dá imunidade ao solo e estoura ao ser atingido'
      : '❌ 4.6.3.1 Balão de Ar divergiu',
  );

  const gogglesState = buildItemState(
    createDummy({ id: 957, name: 'Atacante Pó', types: ['normal'], speedStat: 120 }),
    createDummy({ id: 958, name: 'Portador Pó', types: ['normal'], hp: 300, maxHP: 300, speedStat: 60, heldItem: 'safety-goggles', hadItem: true }),
    4635,
  );
  const goggles = executeMove(gogglesState, gogglesState.currentPokemon1!, gogglesState.currentPokemon2!, smokePowder, itemConfig);
  const bareState = buildItemState(
    createDummy({ id: 957, name: 'Atacante Pó', types: ['normal'], speedStat: 120 }),
    createDummy({ id: 958, name: 'Portador Pó', types: ['normal'], hp: 300, maxHP: 300, speedStat: 60 }),
    4635,
  );
  const bare = executeMove(bareState, bareState.currentPokemon1!, bareState.currentPokemon2!, smokePowder, itemConfig);
  const gogglesWeather = createDummy({ id: 959, name: 'Portador Clima', hp: 300, maxHP: 300, heldItem: 'safety-goggles' });
  handleWeatherDamage(gogglesWeather, 'sand', [] as LogEntry[]);
  const bareWeather = createDummy({ id: 960, name: 'Portador Clima', hp: 300, maxHP: 300 });
  handleWeatherDamage(bareWeather, 'sand', [] as LogEntry[]);
  console.log(
    goggles.newState.currentPokemon2!.statusEffects.sleep === undefined
    && bare.newState.currentPokemon2!.statusEffects.sleep !== undefined
    && gogglesWeather.hp === 300 && bareWeather.hp === 282
      ? '✅ 4.6.3.1 Óculos de Proteção bloqueiam pó e dano residual de clima, preservando o controle'
      : '❌ 4.6.3.1 Óculos de Proteção divergiu',
  );
  console.groupEnd();

  // --- TESTE: ITENS 4.6.3.2 (ROOM SERVICE, CUSTAP, LANSAT, LEPPA, STARF E METADADOS) ---
  console.group('%c🎒 Teste: Itens 4.6.3.2', 'color: #7c3aed;');
  const smokeTrickRoom: Move = {
    name: 'trick-room', displayName: 'Sala Mágica', type: 'psychic', power: 0, accuracy: 100,
    isStatus: true, damageClass: 'status', effect: { status: 'trick-room', chance: 100 },
  } as Move;
  const roomP1 = createDummy({ id: 971, name: 'Sala P1', speedStat: 80, heldItem: 'room-service', hadItem: true, moves: [smokeTrickRoom] });
  const roomP2 = createDummy({ id: 972, name: 'Sala P2', speedStat: 80, heldItem: 'room-service', hadItem: true });
  const roomState = buildItemState(roomP1, roomP2, 46321);
  const room = executeMove(roomState, roomState.currentPokemon1!, roomState.currentPokemon2!, smokeTrickRoom, itemConfig);
  console.log(
    room.newState.trickRoomActive
    && room.newState.currentPokemon1!.statStages.speed === -1
    && room.newState.currentPokemon2!.statStages.speed === -1
    && room.newState.currentPokemon1!.consumedItem === 'room-service'
    && room.newState.currentPokemon2!.consumedItem === 'room-service'
      ? '✅ 4.6.3.2 Serviço de Quarto reduz a Velocidade e é consumido nos dois lados'
      : '❌ 4.6.3.2 Serviço de Quarto divergiu',
  );

  const custapHolder = createDummy({ id: 973, name: 'Custap', hp: 25, maxHP: 100, heldItem: 'custap-berry', hadItem: true });
  const custapState = buildItemState(custapHolder, createDummy({ id: 974, name: 'Alvo Custap' }), 46322);
  const custapPriority = getItemPriorityMod(custapState.currentPokemon1!, custapState, [] as LogEntry[]);
  console.log(
    custapPriority === 0.1
    && custapState.currentPokemon1!.heldItem === null
    && custapState.currentPokemon1!.consumedItem === 'custap-berry'
      ? '✅ 4.6.3.2 Fruta Custap dá prioridade no limiar e é consumida'
      : '❌ 4.6.3.2 Fruta Custap divergiu',
  );

  const lansatState = buildItemState(
    createDummy({ id: 975, name: 'Atacante Lansat', speedStat: 120 }),
    createDummy({ id: 976, name: 'Lansat', hp: 25, maxHP: 100, heldItem: 'lansat-berry', hadItem: true }),
    46323,
  );
  const lansat = executeMove(lansatState, lansatState.currentPokemon1!, lansatState.currentPokemon2!, smokePowder, itemConfig);
  console.log(
    lansat.newState.currentPokemon2!.statusEffects['focus-energy'] !== undefined
    && lansat.newState.currentPokemon2!.consumedItem === 'lansat-berry'
      ? '✅ 4.6.3.2 Fruta Lansat usa Foco de Energia e é consumida'
      : '❌ 4.6.3.2 Fruta Lansat divergiu',
  );

  const leppaMove: Move = { ...smokeSmash, uses: 1, maxUses: 20 } as Move;
  const leppaState = buildItemState(
    createDummy({ id: 977, name: 'Atacante Leppa', speedStat: 120, heldItem: 'leppa-berry', hadItem: true, moves: [leppaMove] }),
    createDummy({ id: 978, name: 'Alvo Leppa', hp: 400, maxHP: 400 }),
    46324,
  );
  const leppa = executeMove(leppaState, leppaState.currentPokemon1!, leppaState.currentPokemon2!, leppaMove, itemConfig);
  console.log(
    leppa.newState.currentPokemon1!.moves[0].uses === 10
    && leppa.newState.currentPokemon1!.consumedItem === 'leppa-berry'
      ? '✅ 4.6.3.2 Fruta Leppa restaura 10 PP ao zerar e é consumida'
      : '❌ 4.6.3.2 Fruta Leppa divergiu',
  );

  const starfState = buildItemState(
    createDummy({ id: 979, name: 'Atacante Starf', speedStat: 120 }),
    createDummy({ id: 980, name: 'Starf', hp: 25, maxHP: 100, heldItem: 'starf-berry', hadItem: true }),
    46325,
  );
  const starfControlState = buildItemState(
    createDummy({ id: 979, name: 'Atacante Starf', speedStat: 120 }),
    createDummy({ id: 980, name: 'Starf', hp: 25, maxHP: 100 }),
    46325,
  );
  const starf = executeMove(starfState, starfState.currentPokemon1!, starfState.currentPokemon2!, smokePowder, itemConfig);
  const starfControl = executeMove(starfControlState, starfControlState.currentPokemon1!, starfControlState.currentPokemon2!, smokePowder, itemConfig);
  const starfStages = Object.values(starf.newState.currentPokemon2!.statStages);
  console.log(
    starfStages.filter(stage => stage === 2).length === 1
    && starf.newState.currentPokemon2!.consumedItem === 'starf-berry'
    && (starf.newState.prngState?.cursor ?? 0) === (starfControl.newState.prngState?.cursor ?? 0) + 1
      ? '✅ 4.6.3.2 Fruta Starf sobe +2 em um atributo e consome exatamente um draw'
      : '❌ 4.6.3.2 Fruta Starf divergiu',
  );

  const metadataIds = ['white-herb', 'mental-herb', 'quick-claw', 'lagging-tail', 'full-incense'];
  const metadataComplete = metadataIds.every(itemId => {
    const item = ITEMS_DATA[itemId];
    return !!item && item.category === 'held' && item.name.length > 0 && item.desc.length > 10;
  });
  console.log(
    metadataComplete && ITEMS_DATA.honey?.desc.includes('fora de batalha')
      ? '✅ 4.6.3.2 Metadados completos e Mel tratado como efeito fora de batalha'
      : '❌ 4.6.3.2 Metadados de itens divergiram',
  );
  console.groupEnd();
  console.groupEnd();
}
