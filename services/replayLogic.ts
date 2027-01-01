import { Action, BattleConfig, BattleReplay, BattleReplayCheckpoint, BattleReplayEvent, BattleState, Move, Pokemon } from '../types';
import { normalizeBattleTeams, resolvePokemonTarget } from '../utils/pokemonIdentity';
import { createBattlePRNGState } from '../utils/prng';
import { createTemporaryActionData } from './engine/temporaryActions';

export const REPLAY_FORMAT_VERSION = 1;
// Revisão semântica do motor. A 4.1.1 corrigiu regras de batalha (Tera Stellar defensivo,
// Rocky Payload em 1.5x, críticos com estágios, Surge Surfer na ordenação de ações e
// distinção Snow/Hail). A 4.1.2 deu ciclo de vida completo a Taunt, Encore, Disable,
// Magnet Rise, Telekinesis e Glaive Rush: os efeitos passaram a decrementar e expirar no
// `processTurnEnd` canônico, em vez de durarem indefinidamente. A 4.1.3 conectou Vale Ouro
// (Good as Gold) ao caminho público de golpes de status e tornou as quatro habilidades da
// Ruína a única fonte da regra de atributo (0.75 nos outros Pokémon, nunca no portador).
// A 4.6.1 conectou as quatro habilidades órfãs restantes ao pipeline real: Pele Milagrosa
// (Wonder Skin) limita a precisão efetiva de golpes de status direcionados ao portador a 50%
// no `checkAccuracyStep` (antes o cálculo só olhava o alvo implicitamente), Majestade Real
// (Queenly Majesty) passou a ser consultada explicitamente no bloqueio de prioridade que
// delega a Ofuscante, Mágico (Magician) rouba o item do alvo no acerto pelo pipeline de dano
// e Corrente Tóxica (Toxic Chain) consome exatamente um draw por golpe que atinge o alvo para
// 30% de tóxico. A 4.6.2 corrigiu a ativação dos itens de troca: Botão de Ejeção e Cartão
// Vermelho deixam de consumir/agir quando o portador desmaia com o golpe e o Cartão Vermelho
// passa a respeitar a supressão única de Klutz/Sala Mágica/Embargo. A 4.6.3.1 implementou os
// itens de sobrevivência e proteção: Faixa de Foco (sobrevive com 1 PV ao golpe fatal com PV
// cheio, por acerto em multi-hit), Seguro Fraqueza (+2 Atq/+2 Atq. Esp. ao sofrer golpe super
// efetivo), Balão de Ar (imunidade ao solo enquanto intacto e estouro ao ser atingido) e Óculos
// de Proteção (imunidade a pó e ao dano residual de clima). A 4.6.3.2 completou as berries e
// o Serviço de Quarto: Custap Berry (prioridade fracionária e consumo único com PV <= 25%),
// Lansat Berry (Foco de Energia +2 ao usar o mecanismo de crítico existente), Leppa Berry
// (restaura 10 PP quando o uso zera o PP, inclusive no erro de precisão), Starf Berry (+2 em
// um atributo aleatório com exatamente um draw do PRNG) e Room Service (-1 Velocidade e
// consumo quando a Sala Mágica é ativada). A 4.6.4 implementou o recuo de Light of Ruin
// (metade do dano aplicado no alvo, respeitando Magic Guard/Rock Head e Reckless) pelo
// mesmo caminho genérico de recuo já usado pelos demais golpes. A 4.6.6 implementou Frenesi
// (Berserk): o golpe de dano que reduz o HP do portador a metade ou menos aumenta o Atq.
// Especial em um estágio, com o HP medido imediatamente após o dano, antes de restauração de
// itens, sem dano indireto e respeitando supressões. A 4.6.7 implementou Shelter pelo caminho
// genérico de status: o golpe eleva a Defesa do usuário em 2 estágios (magnitude da lista de
// `applyMoveStatChange`), é roubável pelo Snatch e sofre inversão do Do Contra, mudando o dano
// recebido depois do uso. A 4.6.8 implementou Trava de Mandíbula (Jaw Lock): o golpe de dano
// passa a aplicar `cant-escape` mútuo no usuário e no alvo quando atinge o Pokémon, com limpeza
// do parceiro na troca; o estado pós-turno (e o hash do checkpoint) muda. Replays gravados em revisões
// anteriores foram produzidos com as regras antigas e podem divergir na reprodução: a
// divergência é real e continua sendo reportada, sem tolerância que a esconda.
// A 4.6.9 deu forma canônica completa ao Castform (Previsão): nome exibido, tipo e os
// três sprites (arte, costas e pixel) passam a seguir o clima em campo, com reversão
// à forma base ao sair ou quando a habilidade é suprimida. O estado pós-turno muda
// (types/backSpriteUrl/pixelSpriteUrl entram no hash); as formas sazonais deixam de ser
// espécie inicial selecionável/sorteável. Replays antigos com Castform divergem de forma
// real na reprodução, sem tolerância que a esconda.
// A 4.6.11 implementou o V-create (Criação V): golpe físico de Fogo que, ao acertar,
// reduz Defesa, Defesa Especial e Velocidade do usuário em 1 estágio cada — mesmo
// contra Substituto e sem ser bloqueado por Força Bruta/Pó de Escudo/Overcoat.
// A 4.6.10 corrigiu a Bola Climática (Weather Ball): tipo e poder passam a seguir o
// clima efetivo (Air Lock/Cloud Nine suspendem para Normal/50) nos dois caminhos de
// dano e na prévia do botão; antes, o poder lia o clima cru do estado e a prévia
// ignorava o efeito. Replays antigos com o golpe sob clima suprimido divergem de
// forma real na reprodução, sem tolerância que a esconda.
// A 4.6.13 implementou Elevação (Eelevate), habilidade da Mega Eelektross: o portador
// flutua (imune a golpes de Terra e aos hazards de chão, como a Levitação, perdendo a
// imunidade sob Gravidade/Enraizar/Derrubada e com Ácido Gástrico/Gás Neutralizante
// suprimindo) e, ao nocautear um oponente com um golpe, aumenta em 1 estágio o seu
// atributo mais alto (como o Ultra Impulso, com teto de +6 e sem draw de PRNG).
// O estado pós-turno (estágios de atributo) e a resolução de golpes de Terra mudam;
// replays antigos com a habilidade em campo divergem de forma real, sem tolerância.
// A 4.6.14 corrigiu a Ilusão (Illusion): o disfarce copia também os sprites de costas/pixel
// usados na cena, quebra ao sair de campo (sem contaminar a identidade original na reentrada),
// só quebra com dano direto no Pokémon (Substituto/dano indireto não quebram), revela ao
// desmaiar e é desfeito quando a habilidade é suprimida/alterada. O estado pós-turno
// (presença de illusionData/gênero) muda; replays antigos com Ilusão divergem de forma real.
// A 4.6.15 implementou Última Homenagem (Last Respects): o poder do golpe cresce com os
// desmaios acumulados do time do usuário nesta batalha, contados por lado no estado
// (p1FaintCount/p2FaintCount, teto de 100). O contador fica fora da canonicalização do
// hash — como a marca de sincronização por Pokémon — porque é reconstruído de forma
// determinística a partir dos mesmos desmaios durante a reprodução, e o formato do
// arquivo (formatVersion 1) não muda. Replays antigos com o golpe sob desmaios divergem
// de forma real pelo dano diferente.
// A 4.6.16 implementou o Truque de Poder (Power Trick): volátil que troca os
// valores de Ataque/Defesa do usuário enquanto durar. O volátil entra na
// canonicalização (é estado de jogo, como os demais voláteis), então o hash
// muda; o formato do arquivo (formatVersion 1) não muda. Replays antigos sem
// o golpe reproduzem igual; com o golpe, a troca estava ausente e divergem.
// A 4.6.17 implementou o Remédio Curioso (Curious Medicine): ao entrar em campo,
// remove todas as mudanças de atributo dos aliados — na adaptação 1v1, os
// estágios do aliado que saiu e os herdados via Baton Pass (o próprio portador
// não é alvo na regra oficial; a troca normal já zera quem sai). O estado
// pós-turno (estágios) muda quando o portador entra via Baton Pass;
// replays antigos com a habilidade divergem de forma real, sem tolerância.
// A 4.6.18 corrigiu Desejo Fatal / Visão do Futuro: sem dano no turno do uso
// (antes o pipeline de dano rodava e só o agendamento era pulado), agendamento
// por POSIÇÃO no estado (p1/p2PendingDelayedAttack — sem selo no Pokémon,
// acompanha a posição na troca e não some com ela) e dano só no fim do
// segundo turno depois, com o SpA natural do usuário. O pendente entra na
// canonicalização (é estado de jogo); o formato do arquivo (1) não muda.
// Replays antigos com os golpes divergem de forma real, sem tolerância.
export const REPLAY_ENGINE_REVISION = '4.6.18';
export const LEGACY_REPLAY_WARNING = 'Replay legado: arquivo sem checkpoints; a reprodução continuará sem verificação de integridade.';
// Revisões que gravavam o checkpoint dentro do updater React, com hash sobre um estado
// possivelmente alterado depois da conclusão do turno: não têm integridade confiável.
const UNSTABLE_CHECKPOINT_REVISIONS = new Set(['3.2.0', '3.2.1']);
export const unstableCheckpointWarning = (turn: number, revision: string): string =>
  `Aviso de compatibilidade: o checkpoint do turno ${turn} gravado na revisão ${revision} não tem integridade confiável (hash divergente, PRNG coincidente). A reprodução continua, mas regrave a batalha na revisão ${REPLAY_ENGINE_REVISION} para obter checkpoints verificáveis.`;

interface ParsedBattleReplay {
  replay: BattleReplay;
  legacy: boolean;
  warning: string;
}

const replayPrngState = (state: BattleState) => ({
  ...(state.prngState ?? createBattlePRNGState(state.turnSeed ?? state.seed ?? 0)),
});

// Remove somente apresentação; os demais campos preservam inclusive regras dinâmicas dos golpes.
const canonicalMove = (move: Move | null | undefined): unknown => {
  if (!move) return move;
  const { displayName: _displayName, description: _description, ...mechanicalData } = move;
  return mechanicalData;
};

const canonicalPokemon = (pokemon: Pokemon | null): unknown => {
  if (!pokemon) return null;
  const {
    name: _name,
    spriteUrl: _spriteUrl,
    backSpriteUrl: _backSpriteUrl,
    pixelSpriteUrl: _pixelSpriteUrl,
    fallbackUrls: _fallbackUrls,
    cries: _cries,
    isShiny: _isShiny,
    // Marca interna de sincronização do contador de Última Homenagem: fica
    // fora do hash (a fonte canônica é o contador por lado no estado).
    lastRespectsFaintCounted: _lastRespectsFaintCounted,
    ...mechanicalData
  } = pokemon;
  // O PP do pool é derivado de `moves`: em memória o mesmo objeto de golpe pode estar
  // compartilhado entre `moves` e `movePool` (o motor decrementa só o golpe usado) e o
  // JSON do replay perde esse alias. Derivar de `moves` mantém o hash independente da
  // representação e idêntico entre a batalha ao vivo e a reprodução.
  const usableUses = new Map<string, number>();
  pokemon.moves?.forEach(move => { usableUses.set(move.name, move.uses); });
  const canonicalPool = pokemon.movePool?.map(move => {
    if (!move) return move;
    const uses = usableUses.get(move.name);
    const { displayName: _poolDisplayName, description: _poolDescription, ...poolMove } = move;
    return uses === undefined ? poolMove : { ...poolMove, uses };
  });
  const megaProfile = pokemon.megaProfile ? (() => {
    const {
      name: _megaName,
      spriteUrl: _megaSprite,
      backSpriteUrl: _megaBackSprite,
      pixelSpriteUrl: _megaPixelSprite,
      ...mechanicalProfile
    } = pokemon.megaProfile!;
    return mechanicalProfile;
  })() : undefined;
  const illusionData = pokemon.illusionData
    ? { originalGender: pokemon.illusionData.originalGender }
    : undefined;
  return {
    ...mechanicalData,
    moves: pokemon.moves.map(canonicalMove),
    movePool: canonicalPool,
    lastMoveUsed: canonicalMove(pokemon.lastMoveUsed),
    selectedMove: canonicalMove(pokemon.selectedMove),
    megaProfile,
    illusionData,
  };
};

const canonicalBattleState = (state: BattleState): unknown => ({
  turn: state.turn,
  team1: state.team1.map(canonicalPokemon),
  team2: state.team2.map(canonicalPokemon),
  currentPokemon1: canonicalPokemon(state.currentPokemon1),
  currentPokemon2: canonicalPokemon(state.currentPokemon2),
  p1Inventory: state.p1Inventory,
  p2Inventory: state.p2Inventory,
  p1TeraUsed: state.p1TeraUsed,
  p2TeraUsed: state.p2TeraUsed,
  p1MegaUsed: state.p1MegaUsed,
  p2MegaUsed: state.p2MegaUsed,
  // Ataques adiados pendentes por posição: estado de jogo, entra no hash
  // somente quando há pendente — ausente/null canonicaliza igual ao estado
  // antigo (sem campo), preservando os hashes de replays sem os golpes.
  p1PendingDelayedAttack: state.p1PendingDelayedAttack || undefined,
  p2PendingDelayedAttack: state.p2PendingDelayedAttack || undefined,
  weather: state.weather,
  weatherTurns: state.weatherTurns,
  terrain: state.terrain,
  terrainTurns: state.terrainTurns,
  gravity: state.gravity,
  gravityTurns: state.gravityTurns,
  mudSportTurns: state.mudSportTurns,
  waterSportTurns: state.waterSportTurns,
  ionDelugeActive: state.ionDelugeActive,
  wonderRoomActive: state.wonderRoomActive,
  wonderRoomTurns: state.wonderRoomTurns,
  magicRoomActive: state.magicRoomActive,
  magicRoomTurns: state.magicRoomTurns,
  trickRoomActive: state.trickRoomActive,
  trickRoomTurns: state.trickRoomTurns,
  p1Hazards: state.p1Hazards,
  p2Hazards: state.p2Hazards,
  isBattleInProgress: state.isBattleInProgress,
  winner: state.winner,
  prngState: replayPrngState(state),
});

const stableSerialize = (value: unknown): string => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (Array.isArray(value)) return `[${value.map(item => stableSerialize(item) || 'null').join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined && typeof entry !== 'function' && typeof entry !== 'symbol')
      .sort(([left], [right]) => {
        if (left === right) return 0;
        return left < right ? -1 : 1;
      });
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableSerialize(entry)}`).join(',')}}`;
  }
  return 'null';
};

// FNV-1a de 32 bits sobre os bytes UTF-16: síncrono e idêntico em Node e navegador.
export const hashBattleReplayState = (state: BattleState): string => {
  const serialized = stableSerialize(canonicalBattleState(state));
  let hash = 0x811C9DC5;
  for (let index = 0; index < serialized.length; index += 1) {
    const code = serialized.charCodeAt(index);
    hash = Math.imul(hash ^ (code & 0xFF), 0x01000193);
    hash = Math.imul(hash ^ (code >>> 8), 0x01000193);
  }
  return `fnv1a32:${(hash >>> 0).toString(16).padStart(8, '0')}`;
};

export const createReplayCheckpoint = (turn: number, state: BattleState): BattleReplayCheckpoint => {
  const megaProfiles = Object.fromEntries([...state.team1, ...state.team2]
    .filter(pokemon => pokemon.instanceId && pokemon.megaProfile)
    .map(pokemon => [pokemon.instanceId!, structuredClone(pokemon.megaProfile!)]));
  // Hash calculado de forma síncrona e resultado congelado: o checkpoint é um
  // snapshot imutável e nenhuma alteração posterior do estado muda o que foi gravado.
  const checkpoint: BattleReplayCheckpoint = {
    turn,
    prngState: Object.freeze(replayPrngState(state)),
    stateHash: hashBattleReplayState(state),
    ...(Object.keys(megaProfiles).length > 0 ? { megaProfiles: Object.freeze(megaProfiles) } : {}),
  };
  return Object.freeze(checkpoint);
};

export const applyReplayCheckpointMegaProfiles = (
  replay: BattleReplay,
  turn: number,
  state: BattleState,
): void => {
  const profiles = replay.checkpoints?.find(checkpoint => checkpoint.turn === turn)?.megaProfiles;
  if (!profiles) return;
  const hydrate = (pokemon: Pokemon | null) => {
    if (!pokemon?.instanceId) return;
    const profile = profiles[pokemon.instanceId];
    if (profile) pokemon.megaProfile = structuredClone(profile);
  };
  state.team1.forEach(hydrate);
  state.team2.forEach(hydrate);
  hydrate(state.currentPokemon1);
  hydrate(state.currentPokemon2);
};

export const createBattleReplay = (
  initialState: BattleState,
  config: BattleConfig,
  seed: number,
): BattleReplay => ({
  formatVersion: REPLAY_FORMAT_VERSION,
  engineRevision: REPLAY_ENGINE_REVISION,
  initialState: {
    team1: structuredClone(initialState.team1),
    team2: structuredClone(initialState.team2),
    p1Inventory: structuredClone(initialState.p1Inventory),
    p2Inventory: structuredClone(initialState.p2Inventory),
    config: structuredClone(config),
  },
  seed,
  events: [],
  checkpoints: [createReplayCheckpoint(0, initialState)],
});

export const appendReplayCheckpoint = (
  replay: BattleReplay,
  turn: number,
  state: BattleState,
): BattleReplay => appendReplayCheckpointSnapshot(replay, createReplayCheckpoint(turn, state));

// Anexa um checkpoint JÁ calculado (e imutável). É o único caminho usado pelo
// updater React: ele nunca recalcula hash e nunca lê o estado vivo.
export const appendReplayCheckpointSnapshot = (
  replay: BattleReplay,
  checkpoint: BattleReplayCheckpoint,
): BattleReplay => {
  if (replay.formatVersion !== REPLAY_FORMAT_VERSION) return replay;
  const checkpoints = [...(replay.checkpoints ?? []).filter(entry => entry.turn !== checkpoint.turn), checkpoint]
    .sort((left, right) => left.turn - right.turn);
  return { ...replay, checkpoints };
};

const invalidReplay = (detail: string): Error => new Error(`Formato de replay inválido: ${detail}`);

export const parseBattleReplay = (value: unknown): ParsedBattleReplay => {
  if (!value || typeof value !== 'object') throw invalidReplay('conteúdo ausente.');
  const data = value as Partial<BattleReplay>;
  if (!data.initialState || typeof data.seed !== 'number' || !Number.isFinite(data.seed) || !Array.isArray(data.events)) {
    throw invalidReplay('estado inicial, seed ou eventos ausentes.');
  }

  if (data.formatVersion === undefined) {
    if (data.engineRevision !== undefined || data.checkpoints !== undefined) {
      throw invalidReplay('campos versionados exigem formatVersion.');
    }
    return { replay: data as BattleReplay, legacy: true, warning: LEGACY_REPLAY_WARNING };
  }
  if (!Number.isInteger(data.formatVersion)) throw invalidReplay('formatVersion deve ser inteiro.');
  if (data.formatVersion > REPLAY_FORMAT_VERSION) {
    throw new Error(`Versão de replay ${data.formatVersion} não suportada. Esta versão do simulador suporta até a versão ${REPLAY_FORMAT_VERSION}.`);
  }
  if (data.formatVersion !== REPLAY_FORMAT_VERSION) {
    throw new Error(`Versão de replay ${data.formatVersion} não suportada.`);
  }
  if (typeof data.engineRevision !== 'string' || !data.engineRevision) {
    throw invalidReplay('engineRevision ausente na versão 1.');
  }
  if (!Array.isArray(data.checkpoints) || data.checkpoints[0]?.turn !== 0) {
    throw invalidReplay('checkpoint inicial ausente na versão 1.');
  }
  for (const checkpoint of data.checkpoints) {
    if (!Number.isInteger(checkpoint?.turn) || typeof checkpoint.stateHash !== 'string'
      || !Number.isFinite(checkpoint.prngState?.seed)
      || !Number.isFinite(checkpoint.prngState?.state)
      || !Number.isInteger(checkpoint.prngState?.cursor)) {
      throw invalidReplay(`checkpoint inválido no turno ${String(checkpoint?.turn)}.`);
    }
  }
  return { replay: data as BattleReplay, legacy: false, warning: '' };
};

export const assertReplayCheckpoint = (
  replay: BattleReplay,
  turn: number,
  state: BattleState,
  stateBeforeTurn?: BattleState,
): string | null => {
  if (replay.formatVersion === undefined) return null;
  if (replay.formatVersion !== REPLAY_FORMAT_VERSION) {
    throw new Error(`Versão de replay ${replay.formatVersion} não suportada.`);
  }
  const expected = replay.checkpoints?.find(checkpoint => checkpoint.turn === turn);
  if (!expected) throw new Error(`Replay incompatível: checkpoint do turno ${turn} ausente.`);
  const actual = createReplayCheckpoint(turn, state);
  const prngDiverged = expected.prngState.seed !== actual.prngState.seed
    || expected.prngState.state !== actual.prngState.state
    || expected.prngState.cursor !== actual.prngState.cursor;
  if (expected.stateHash !== actual.stateHash || prngDiverged) {
    // Política de compatibilidade explícita para revisões que gravaram o hash dentro do
    // updater React: PRNG divergente = rejeição; apenas hash instável = aviso visível.
    if (!prngDiverged && UNSTABLE_CHECKPOINT_REVISIONS.has(replay.engineRevision)) {
      return unstableCheckpointWarning(turn, replay.engineRevision);
    }
    if (replay.engineRevision === '3.2.0' && stateBeforeTurn) {
      const premature = createReplayCheckpoint(turn, stateBeforeTurn);
      const matchesPrematurePrng = expected.prngState.seed === premature.prngState.seed
        && expected.prngState.state === premature.prngState.state
        && expected.prngState.cursor === premature.prngState.cursor;
      if (expected.stateHash === premature.stateHash && matchesPrematurePrng) {
        throw new Error(`Replay incompatível: a revisão 3.2.0 gravou o checkpoint do turno ${turn} antes das ações. O hash final não está disponível e não será substituído. Regrave a batalha na revisão ${REPLAY_ENGINE_REVISION}.`);
      }
    }
    const prngDetail = prngDiverged
      ? ` PRNG esperado ${stableSerialize(expected.prngState)}, obtido ${stableSerialize(actual.prngState)}.`
      : '';
    throw new Error(`Divergência de replay no turno ${turn}: hash esperado ${expected.stateHash}, hash obtido ${actual.stateHash}.${prngDetail} Reprodução interrompida.`);
  }
  return null;
};

interface CreateReplayEventOptions {
  turn: number;
  player: 1 | 2;
  type: BattleReplayEvent['actionType'];
  data: any;
  user: Pokemon;
  shouldTerastallize?: boolean;
  shouldMegaEvolve?: boolean;
  isForcedSwitch?: boolean;
  isBatonPass?: boolean;
}

export const createBattleReplayEvent = ({
  turn,
  player,
  type,
  data,
  user,
  shouldTerastallize,
  shouldMegaEvolve,
  isForcedSwitch,
  isBatonPass,
}: CreateReplayEventOptions): BattleReplayEvent => ({
  turn,
  actionType: type,
  actorId: player,
  actorInstanceId: user.instanceId,
  targetId: type === 'item' ? data?.targetId : undefined,
  targetInstanceId: type === 'item' ? data?.targetInstanceId : undefined,
  moveId: type === 'move' ? data?.name : undefined,
  switchId: type === 'switch' ? data?.id : undefined,
  switchInstanceId: type === 'switch' ? data?.instanceId : undefined,
  itemId: type === 'item' ? data?.itemId : undefined,
  moveName: type === 'item' ? data?.moveName : undefined,
  isGive: type === 'item' ? data?.isGive : undefined,
  shouldTerastallize,
  shouldMegaEvolve,
  isForcedSwitch,
  isBatonPass,
});

export const normalizeReplayTeams = (
  initialState: Pick<BattleReplay['initialState'], 'team1' | 'team2'>,
): { team1: Pokemon[]; team2: Pokemon[] } =>
  normalizeBattleTeams(initialState.team1, initialState.team2);

export const resolveReplaySwitchTarget = (
  state: BattleState,
  event: BattleReplayEvent,
): Pokemon | undefined => {
  const team = event.actorId === 1 ? state.team1 : state.team2;
  return resolvePokemonTarget(team, event.switchInstanceId, event.switchId);
};

export const buildReplayAction = (
  state: BattleState,
  event: BattleReplayEvent | undefined,
): Action | null => {
  if (!event) return null;

  const team = event.actorId === 1 ? state.team1 : state.team2;
  const currentUser = event.actorId === 1 ? state.currentPokemon1 : state.currentPokemon2;
  const user = event.actorInstanceId
    ? resolvePokemonTarget(team, event.actorInstanceId)
    : currentUser;
  if (!user) return null;

  let data: Action['data'];
  let priority = 6;

  if (event.actionType === 'move') {
    data = user.moves.find(move => move.name === event.moveId);
    if (!data) {
      // Recarga e Debater não fazem parte do moveset: usam a mesma definição da batalha ao vivo,
      // porque o objeto escolhido é gravado em `selectedMove` e entra no hash do checkpoint.
      data = createTemporaryActionData(event.moveId);
      if (!data) return null;
    }
    priority = data.priority || 0;
  } else if (event.actionType === 'switch') {
    data = resolveReplaySwitchTarget(state, event);
    if (!data) return null;
  } else {
    const target = resolvePokemonTarget(team, event.targetInstanceId, event.targetId);
    if (!target) return null;
    data = {
      itemId: event.itemId,
      targetId: target.id,
      targetInstanceId: target.instanceId,
      isGive: event.isGive,
      moveName: event.moveName,
    };
  }

  return {
    type: event.actionType,
    data,
    user,
    playerNum: event.actorId,
    priority,
    shouldTerastallize: event.shouldTerastallize,
    shouldMegaEvolve: event.shouldMegaEvolve,
  };
};

const replayCompatibilityError = (detail: string, turn: number): Error =>
  new Error(`Replay incompatível: ${detail} no turno ${turn}. A reprodução exige decisões gravadas e não chama IA.`);

export const buildReplayTurnAction = (
  state: BattleState,
  event: BattleReplayEvent | undefined,
  player: 1 | 2,
  turn: number,
): Action | undefined => {
  const active = player === 1 ? state.currentPokemon1 : state.currentPokemon2;
  if (!active || active.isFainted) return undefined;
  if (!event) {
    throw replayCompatibilityError(`decisão do Jogador ${player} ausente`, turn);
  }

  const action = buildReplayAction(state, event);
  if (!action) {
    throw replayCompatibilityError(`decisão gravada do Jogador ${player} inválida`, turn);
  }
  return action;
};

export const buildReplayForcedSwitchAction = (
  state: BattleState,
  event: BattleReplayEvent | undefined,
  player: 1 | 2,
  turn: number,
): Action => {
  if (!event) {
    throw replayCompatibilityError(`troca forçada do Jogador ${player} ausente`, turn);
  }

  const action = buildReplayAction(state, event);
  if (!action || action.type !== 'switch') {
    throw replayCompatibilityError(`troca forçada gravada do Jogador ${player} inválida`, turn);
  }
  return action;
};
