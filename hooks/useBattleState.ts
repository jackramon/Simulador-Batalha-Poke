
import { useState, useEffect, useRef } from 'react';
import { BattleState, BattleConfig, Pokemon, PlayerInventory, BattleReplay, BattleReplayEvent, LogEntry } from '../types';
import { fetchTeam, clearApiCache, fetchRawPokemonData } from '../services/api';
import { ITEMS_DATA } from '../data/items';
import { getMegaStonesForPokemon } from '../data/items/megaStones';
import { buildMegaProfile, preserveMegaProfiles, resolveMegaTarget } from '../services/megaProfile';
import * as Effects from '../services/effectHandlers';
import { createBattlePRNGState } from '../utils/prng';
import { removerItem } from '../utils/safeStorage';
import { isSamePokemonInstance, normalizeBattleTeams, restoreActivePokemonIdentity } from '../utils/pokemonIdentity';
import { BattleSession, type TurnResolutionToken } from '../services/battleSession';
import { createBattleReplay } from '../services/replayLogic';
import { normalizeRandomPokemonCategory } from '../data/pokemonCategories';

const KEY_BATTLE_STATE = 'poke_sim_battle_state';
const KEY_BATTLE_CONFIG = 'poke_sim_battle_config';
const KEY_P1_CUSTOM_TEAM = 'poke_sim_p1_team';
const KEY_P2_CUSTOM_TEAM = 'poke_sim_p2_team';

export const useBattleState = () => {
  const [config, setConfig] = useState<BattleConfig>({
    p1Mode: 'random', 
    p1TeamSize: 6, 
    p1Input: '',
    p2Mode: 'random', 
    p2TeamSize: 6, 
    p2Input: '',
    opponentMode: 'auto', 
    weatherEnabled: true, 
    terrainEnabled: true, 
    itemsEnabled: true, 
    terastallizationEnabled: true, 
    megaEvolutionEnabled: true,
    moveLimitEnabled: true,
    p1AutoMode: false,
    useLLM: false,
    llmProvider: 'gemini',
    llmModel: 'gemini-2.5-flash',
    randomIvs: true,
    randomLevels: false,
    randomPokemonCategory: 'all'
  });

  const [state, setState] = useState<BattleState>({
    team1: [], team2: [], currentPokemon1: null, currentPokemon2: null,
    p1Inventory: { items: [] }, 
    p2Inventory: { items: [] },
    p1TeraUsed: false,
    p2TeraUsed: false,
    p1MegaUsed: false,
    p2MegaUsed: false,
    p1FaintCount: 0,
    p2FaintCount: 0,
    turn: 1, weather: 'none', weatherTurns: 0, 
    terrain: 'none', terrainTurns: 0,
    gravity: false, gravityTurns: 0, 
    mudSportTurns: 0, 
    waterSportTurns: 0,
    ionDelugeActive: false,
    wonderRoomActive: false, wonderRoomTurns: 0,
    magicRoomActive: false, magicRoomTurns: 0,
    trickRoomActive: false, trickRoomTurns: 0,
    p1Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 }, 
    p2Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 },
    logs: [], isBattleInProgress: false, winner: null, waitingForAction: false
  });

  const [isLoading, setIsLoading] = useState(false);
  const [battleSession] = useState(() => new BattleSession());

  // Sinal explícito de PRIMEIRO ENVIO da batalha (UX-13): verdadeiro apenas
  // entre a criação do estado inicial e a primeira montagem da cena com os
  // dois primeiros Pokémon. Fica FORA do `BattleState` (não entra em replay,
  // logs, motor nem PRNG) e é consumido uma única vez pela cena — remontagens
  // (toggle de tamanho) e reaberturas montam estáticas, sem arremesso.
  const [saltoInicial, setSaltoInicial] = useState(false);
  const saltoInicialRef = useRef(false);
  const saltoInicialArmado = saltoInicialRef.current;
  const consumirSaltoInicial = () => {
      if (!saltoInicialRef.current) return false;
      saltoInicialRef.current = false;
      setSaltoInicial(false);
      return true;
  };
  
  const p1CustomTeamRef = useRef<Pokemon[] | null>(null);
  const p2CustomTeamRef = useRef<Pokemon[] | null>(null);
  const stateRef = useRef(state);
  const configRef = useRef(config);
  
  const fetchingIds = useRef<Set<string>>(new Set());

  // Sincroniza refs
  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => () => battleSession.invalidate(), [battleSession]);

  // --- PERSISTÊNCIA: Hidratação na Montagem ---
  useEffect(() => {
      const loadData = () => {
          try {
              const savedConfig = localStorage.getItem(KEY_BATTLE_CONFIG);
              if (savedConfig) {
                  const parsedConfig = JSON.parse(savedConfig);
                  // Config antiga sem o campo novo assume "Todos" (e qualquer
                  // valor inválido é normalizado): não muda comportamento atual.
                  parsedConfig.randomPokemonCategory = normalizeRandomPokemonCategory(parsedConfig.randomPokemonCategory);
                  setConfig(parsedConfig);
              }

              const savedP1Team = localStorage.getItem(KEY_P1_CUSTOM_TEAM);
              if (savedP1Team) p1CustomTeamRef.current = JSON.parse(savedP1Team);

              const savedP2Team = localStorage.getItem(KEY_P2_CUSTOM_TEAM);
              if (savedP2Team) p2CustomTeamRef.current = JSON.parse(savedP2Team);

              const savedState = localStorage.getItem(KEY_BATTLE_STATE);
              if (savedState) {
                  const parsedState = JSON.parse(savedState);
                  if (parsedState.isBattleInProgress || parsedState.winner) {
                      // Garante que novos campos existam no estado recuperado
                      if (parsedState.mudSportTurns === undefined) parsedState.mudSportTurns = 0;
                      if (parsedState.waterSportTurns === undefined) parsedState.waterSportTurns = 0;
                      if (parsedState.gravity === undefined) parsedState.gravity = false;
                      if (parsedState.gravityTurns === undefined) parsedState.gravityTurns = 0;
                      if (parsedState.wonderRoomActive === undefined) parsedState.wonderRoomActive = false;
                      if (parsedState.wonderRoomTurns === undefined) parsedState.wonderRoomTurns = 0;
                      if (parsedState.magicRoomActive === undefined) parsedState.magicRoomActive = false;
                      if (parsedState.magicRoomTurns === undefined) parsedState.magicRoomTurns = 0;
                      if (parsedState.p1FaintCount === undefined) parsedState.p1FaintCount = 0;
                      if (parsedState.p2FaintCount === undefined) parsedState.p2FaintCount = 0;
                      if (parsedState.p1PendingDelayedAttack === undefined) parsedState.p1PendingDelayedAttack = null;
                      if (parsedState.p2PendingDelayedAttack === undefined) parsedState.p2PendingDelayedAttack = null;
                      if (parsedState.p1Hazards && parsedState.p1Hazards.luckyChant === undefined) parsedState.p1Hazards.luckyChant = 0;
                      if (parsedState.p2Hazards && parsedState.p2Hazards.luckyChant === undefined) parsedState.p2Hazards.luckyChant = 0;
                      
                      // FIX: Force waitingForAction to false to prevent "stuck" state if app crashed during processing
                      parsedState.waitingForAction = false;

                      battleSession.beginSession();
                      setState(restoreActivePokemonIdentity(parsedState));
                      window.dispatchEvent(new CustomEvent('show-toast', { detail: "🔄 Batalha anterior restaurada!" }));
                  }
              }
          } catch (error) {
              console.error("Erro ao carregar dados salvos:", error);
              removerItem(KEY_BATTLE_STATE);
          }
      };
      loadData();
  }, []);

  // --- PERSISTÊNCIA: Salvar Estado ---
  useEffect(() => {
      const sessionId = battleSession.sessionId;
      const saveBattleState = () => {
          if (!battleSession.ownsSnapshot(sessionId)) return;
          try {
              if (state.isBattleInProgress || state.winner) {
                  localStorage.setItem(KEY_BATTLE_STATE, JSON.stringify(state));
              }
          } catch (e: any) {
              if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
                  console.warn("Espaço insuficiente. Tentando limpar cache...");
                  try {
                      clearApiCache();
                      if (battleSession.ownsSnapshot(sessionId) && (state.isBattleInProgress || state.winner)) {
                          localStorage.setItem(KEY_BATTLE_STATE, JSON.stringify(state));
                      }
                  } catch (retryError) {}
              }
          }
      };
      saveBattleState();
  }, [state, battleSession]);

  // --- PERSISTÊNCIA: Salvar Config ---
  useEffect(() => { 
      try {
          localStorage.setItem(KEY_BATTLE_CONFIG, JSON.stringify(config));
      } catch (e) {}
  }, [config]);

  // --- DETECÇÃO DE MUDANÇAS POR VALOR (Assinaturas) ---
  const heldItemsSignature = [...state.team1, ...state.team2]
      .map(p => `${p.id}:${p.heldItem || 'null'}`)
      .join('|');

  const activeIdsSignature = `${state.currentPokemon1?.instanceId || state.currentPokemon1?.id || 'null'}|${state.currentPokemon2?.instanceId || state.currentPokemon2?.id || 'null'}`;

  const [currentReplay, setCurrentReplay] = useState<BattleReplay | null>(null);

  // --- HIDRATAÇÃO SECUNDÁRIA (BACKGROUND) ---
  // Apenas busca dados se faltarem. A lógica síncrona na UI e no Engine lida com a falta de dados.
  useEffect(() => {
      const sessionId = battleSession.sessionId;
      const allPokemon = [...state.team1, ...state.team2];

      allPokemon.forEach(p => {
          const hydrationKey = p.instanceId || `${p.id}:${p.heldItem || 'null'}`;
          // Endpoint e pedra resolvidos pela MESMA função da fábrica e do Construtor.
          const megaTarget = resolveMegaTarget(p);
          const isTransformed = p.statusEffects?.['transformed'] || p.statusEffects?.['imposter'];
          const alreadyMega = p.isMega;

          // Se tem pedra compatível, não é mega, não está transformado e NÃO tem perfil, busca em background
          if (megaTarget && !p.megaProfile && !alreadyMega && !isTransformed) {
              if (!fetchingIds.current.has(hydrationKey)) {
                  fetchingIds.current.add(hydrationKey);

                  const megaApiName = megaTarget.apiName;

                  fetchRawPokemonData(megaApiName)
                      .then(megaData => {
                          if (!battleSession.isCurrent(sessionId)) return;
                          const realMegaProfile = buildMegaProfile(megaData, {
                              displayName: p.name,
                              stoneId: megaTarget.stoneId,
                              isShiny: p.isShiny,
                              fallbackAbility: p.ability,
                          });

                          // Atualiza o estado
                          setState(prev => {
                              const updateProfile = (target: Pokemon) => {
                                  if (isSamePokemonInstance(target, p)) {
                                      return { ...target, megaProfile: realMegaProfile };
                                  }
                                  return target;
                              };

                              const newTeam1 = prev.team1.map(updateProfile);
                              const newTeam2 = prev.team2.map(updateProfile);

                              // O ativo precisa continuar sendo a mesma referência da equipe atualizada.
                              return restoreActivePokemonIdentity({
                                  ...prev,
                                  team1: newTeam1,
                                  team2: newTeam2
                              });
                          });
                      })
                      .catch(e => {
                          if (battleSession.isCurrent(sessionId)) {
                              console.warn(`[MegaHydration] Erro ao buscar ${megaApiName}:`, e);
                          }
                      })
                      .finally(() => {
                          if (battleSession.ownsSnapshot(sessionId)) {
                              fetchingIds.current.delete(hydrationKey);
                          }
                      });
              }
          }
          // Limpeza: perdeu a pedra (ou ela não é compatível com a espécie) e ainda tem perfil
          else if (!megaTarget && p.megaProfile && !alreadyMega) {
              setState(prev => {
                  const removeProfile = (target: Pokemon) => {
                      if (isSamePokemonInstance(target, p)) {
                          const { megaProfile, ...rest } = target;
                          return rest;
                      }
                      return target;
                  };

                  const newTeam1 = prev.team1.map(removeProfile);
                  const newTeam2 = prev.team2.map(removeProfile);

                  return restoreActivePokemonIdentity({
                      ...prev,
                      team1: newTeam1,
                      team2: newTeam2
                  });
              });
          }
      });
  }, [heldItemsSignature, activeIdsSignature]); 

  const sessionId = battleSession.sessionId;
  const updateStateWithLogs = (newState: BattleState, logs: any[], resolution?: TurnResolutionToken) => {
      const isTerminal = !newState.isBattleInProgress && newState.winner !== null;
      const canWrite = () => resolution
          ? battleSession.isResolutionCurrent(resolution)
          : battleSession.isCurrent(sessionId);
      const canCommit = () => {
          if (!resolution) return battleSession.isCurrent(sessionId);
          return isTerminal
              ? battleSession.canCommitTerminalResolution(resolution)
              : battleSession.canCommitResolution(resolution);
      };
      if (!canWrite()) return;
      // Reserva uma única entrega terminal antes do terminate; a invalidação troca a sessão e a revoga.
      if (isTerminal && resolution && !battleSession.authorizeTerminalResolution(resolution)) return;
      // O snapshot do motor foi montado antes da hidratação Mega concluir; sem a
      // preservação, este commit apagaria o perfil e a Mega seguinte usaria o
      // fallback JIT (sprite da espécie base nas espécies de Z-A/DLC).
      setState(prev => canCommit()
          ? preserveMegaProfiles(prev, { ...newState, logs: [...prev.logs, ...logs] })
          : prev);
  };

  const resetBattle = () => {
      battleSession.invalidate();
      saltoInicialRef.current = false;
      setSaltoInicial(false);
      setState(prev => ({...prev, isBattleInProgress: false, winner: null, waitingForAction: false}));
      setCurrentReplay(null);
      removerItem(KEY_BATTLE_STATE);
  };

  const generateRandomInventory = (team: Pokemon[], megaEnabled: boolean): PlayerInventory => {
      const allItemKeys = Object.keys(ITEMS_DATA);
      const baseItemCount = Math.floor(Math.random() * 3) + 10; 
      const itemCount = megaEnabled ? baseItemCount + 6 : baseItemCount;

      const items: {id: string, quantity: number}[] = [];
      
      items.push({ id: 'potion', quantity: 2 });
      items.push({ id: 'revive', quantity: 1 });
      items.push({ id: 'full-heal', quantity: 1 });

      for (let i = items.length; i < itemCount; i++) {
          const randomKey = allItemKeys[Math.floor(Math.random() * allItemKeys.length)];
          const existing = items.find(it => it.id === randomKey);
          if (existing) existing.quantity++;
          else items.push({ id: randomKey, quantity: 1 });
      }

      if (megaEnabled) {
          team.forEach(p => {
              // Pedras pela instância (speciesId primeiro); o nome exibido só é fallback.
              getMegaStonesForPokemon(p).forEach(stoneId => {
                  const existing = items.find(it => it.id === stoneId);
                  if (!existing) {
                      items.push({ id: stoneId, quantity: 1 });
                  }
              });
          });
      }

      return { items };
  };

  const startBattle = async () => {
    const sessionId = battleSession.beginSession();
    fetchingIds.current.clear();
    setIsLoading(true);
    try {
      let t1: Pokemon[] = [];
      let t2: Pokemon[] = [];

      if (config.p1Mode === 'showdown') {
          // Modo Showdown: a equipe importada precisa ter exatamente o tamanho escolhido.
          const imported = p1CustomTeamRef.current;
          if (!imported || imported.length !== config.p1TeamSize) {
              throw new Error(`Erro: a equipe Showdown do Jogador 1 precisa ter exatamente ${config.p1TeamSize} Pokémon (importados: ${imported?.length ?? 0}).`);
          }
          t1 = structuredClone(imported);
      } else if (config.p1Mode === 'builder' || config.p1Mode === 'import') {
          if (p1CustomTeamRef.current && p1CustomTeamRef.current.length > 0) {
              t1 = structuredClone(p1CustomTeamRef.current).slice(0, config.p1TeamSize);
          } else {
              throw new Error(`Erro: Time do Jogador 1 não foi construído ou importado corretamente.`);
          }
      } else {
          t1 = await fetchTeam(config.p1TeamSize, config.p1Mode, config.p1Input, config.randomIvs, config.randomLevels, config.megaEvolutionEnabled, config.itemsEnabled, 1, normalizeRandomPokemonCategory(config.randomPokemonCategory));
      }
      if (!battleSession.isCurrent(sessionId)) return;

      if (config.p2Mode === 'showdown') {
                // Modo Showdown: a equipe importada precisa ter exatamente o tamanho escolhido.
                const imported = p2CustomTeamRef.current;
                if (!imported || imported.length !== config.p2TeamSize) {
                    throw new Error(`Erro: a equipe Showdown do Oponente precisa ter exatamente ${config.p2TeamSize} Pokémon (importados: ${imported?.length ?? 0}).`);
                }
                t2 = structuredClone(imported);
            } else if (config.p2Mode === 'builder' || config.p2Mode === 'import') {
          if (p2CustomTeamRef.current && p2CustomTeamRef.current.length > 0) {
               t2 = structuredClone(p2CustomTeamRef.current).slice(0, config.p2TeamSize);
          } else {
               throw new Error(`Erro: Time do Oponente não foi construído ou importado corretamente.`);
          }
      } else {
          t2 = await fetchTeam(config.p2TeamSize, config.p2Mode, config.p2Input, config.randomIvs, config.randomLevels, config.megaEvolutionEnabled, config.itemsEnabled, 2, normalizeRandomPokemonCategory(config.randomPokemonCategory));
      }
      if (!battleSession.isCurrent(sessionId)) return;

      if (t1.length === 0 || t2.length === 0) {
          throw new Error("Equipe incompleta. Verifique se selecionou o modo correto ou completou o time no Construtor.");
      }

      const normalizedTeams = normalizeBattleTeams(t1, t2);
      t1 = normalizedTeams.team1;
      t2 = normalizedTeams.team2;

      [...t1, ...t2].forEach(p => {
          p.hp = p.maxHP;
          p.isFainted = false;
          p.statusEffects = {};
          p.statStages = { accuracy: 0, evasion: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 };
          p.turnsActive = 0;
          p.isTerastallized = false;
          p.isFlinched = false;
          p.chargingMove = null;
          p.mustRecharge = false;
          p.lockedMove = null;
          p.movesUsed = [];
          p.lastMoveUsed = null;
          p.lastMoveFailed = false;
          p.protectCounter = 0;
          p.movedThisTurn = false;
          p.selectedMove = null;
          p.consumedItem = null;
          p.hadItem = !!p.heldItem;
          if (p.illusionData) delete p.illusionData;
          if (p.lastRespectsFaintCounted) delete p.lastRespectsFaintCounted;
      });

      const p1 = t1[0]; const p2 = t2[0];
      
      const initialLogs = [{ message: "A Batalha Começou!", color: "text-indigo-700 font-bold" }];
      initialLogs.push({message: `Você enviou ${p1.name}!`, color: 'text-green-600'});
      initialLogs.push({message: `O oponente enviou ${p2.name}!`, color: 'text-red-600'});

      const p1Inv = config.itemsEnabled ? generateRandomInventory(t1, config.megaEvolutionEnabled) : { items: [] };
      const p2Inv = config.itemsEnabled ? generateRandomInventory(t2, config.megaEvolutionEnabled) : { items: [] };

      const seed = Math.floor(Math.random() * 1000000);

      const initialState: BattleState = {
        prngState: createBattlePRNGState(seed),
        team1: t1, team2: t2, currentPokemon1: p1, currentPokemon2: p2,
        p1Inventory: p1Inv, 
        p2Inventory: p2Inv,
        p1TeraUsed: false,
        p2TeraUsed: false,
        p1MegaUsed: false,
        p2MegaUsed: false,
        p1FaintCount: 0,
        p2FaintCount: 0,
        turn: 1, weather: 'none', weatherTurns: 0, terrain: 'none', terrainTurns: 0,
        gravity: false, gravityTurns: 0, 
        mudSportTurns: 0, 
        waterSportTurns: 0,
        ionDelugeActive: false,
        wonderRoomActive: false, wonderRoomTurns: 0,
        magicRoomActive: false, magicRoomTurns: 0,
        trickRoomActive: false, trickRoomTurns: 0,
        p1Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 }, 
        p2Hazards: { toxicSpikes: 0, reflect: 0, lightScreen: 0, safeguard: 0, mist: 0, luckyChant: 0, auroraVeil: 0, stealthRock: false, stickyWeb: false, spikes: 0, tailwind: 0 },
        logs: initialLogs, isBattleInProgress: true, winner: null, waitingForAction: false
      };
      setCurrentReplay(createBattleReplay(initialState, config, seed));
      
      const entryLogs: LogEntry[] = [];
      const res1 = Effects.handleEntryAbilities(p1, p2, config.weatherEnabled, entryLogs, initialState);
      Effects.applyEntryWeather(initialState, res1.weather, config.weatherEnabled, p1.heldItem);
      const res2 = Effects.handleEntryAbilities(p2, p1, config.weatherEnabled, entryLogs, initialState);
      Effects.applyEntryWeather(initialState, res2.weather, config.weatherEnabled, p2.heldItem);
      initialState.logs = [...initialState.logs, ...entryLogs];
      if (battleSession.isCurrent(sessionId)) setState(initialState);
      // Arma o sinal de primeiro envio ANTES de montar a cena (UX-13): o
      // ref garante que a primeira renderização da cena já lance os dois
      // primeiros Pokémon das Pokébolas; o estado mantém o sinal para o
      // consumo na montagem.
      if (battleSession.isCurrent(sessionId)) {
          saltoInicialRef.current = true;
          setSaltoInicial(true);
      }
    } catch (e: any) {
      if (battleSession.isCurrent(sessionId)) alert(e.message);
    } finally {
      if (battleSession.ownsSnapshot(sessionId)) setIsLoading(false);
    }
  };

  return {
    state, setState,
    config, setConfig,
    isLoading, setIsLoading,
    resetBattle,
    startBattle,
    updateStateWithLogs,
    p1CustomTeamRef,
    p2CustomTeamRef,
    stateRef,
    configRef,
    battleSession,
    currentReplay,
    setCurrentReplay,
    saltoInicial,
    saltoInicialArmado,
    consumirSaltoInicial
  };
};
