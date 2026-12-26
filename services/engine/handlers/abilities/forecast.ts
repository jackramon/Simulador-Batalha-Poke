import { Pokemon, BattleState } from '../../../../types';
import { log } from '../../utils';
import { TYPE_NAMES_PT } from '../../../../data/types';
import { isSnowyWeather } from '../../mechanics/weather';
import * as NeutralizingGas from './neutralizing_gas';
import * as AirLock from './air_lock';

/**
 * Lógica para a habilidade Previsão (Forecast).
 * Exclusiva de Castform.
 * Regra Oficial (Gen V+): muda forma/tipo/aparência conforme o clima em campo.
 * - Sol: Castform Forma Ensolarada, Fogo (ID 10013)
 * - Chuva: Castform Forma Chuvosa, Água (ID 10014)
 * - Neve/Granizo: Castform Forma de Neve, Gelo (ID 10015)
 * - Outros/Nenhum: Castform, Normal (ID 351)
 * Reverte para a forma base ao sair de campo ou quando a habilidade é
 * suprimida/perdida (Gás Neutralizante, Ácido Gástrico, Air Lock/Cloud Nine).
 * Apelidos customizados do jogador são preservados; apenas a forma
 * canônica de Castform é renomeada.
 */

interface CastformFormSpec {
  type: string;
  spriteId: number;
  displayName: string;
}

const CASTFORM_FORMS: Record<string, CastformFormSpec> = {
  none: { type: 'normal', spriteId: 351, displayName: 'Castform' },
  sun: { type: 'fire', spriteId: 10013, displayName: 'Castform Forma Ensolarada' },
  rain: { type: 'water', spriteId: 10014, displayName: 'Castform Forma Chuvosa' },
  sand: { type: 'normal', spriteId: 351, displayName: 'Castform' },
  snow: { type: 'ice', spriteId: 10015, displayName: 'Castform Forma de Neve' },
  hail: { type: 'ice', spriteId: 10015, displayName: 'Castform Forma de Neve' },
};

const CASTFORM_CANONICAL_NAMES = new Set(Object.values(CASTFORM_FORMS).map((form) => form.displayName));

const spriteUrlsFor = (spriteId: number, isShiny: boolean | undefined) => {
  const base = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
  const shiny = isShiny ? '/shiny' : '';
  return {
    spriteUrl: `${base}/other/official-artwork${shiny}/${spriteId}.png`,
    backSpriteUrl: `${base}/back${shiny}/${spriteId}.png`,
    pixelSpriteUrl: `${base}${shiny}/${spriteId}.png`,
  };
};

/** Verdadeiro para qualquer instância da família Castform (specieId base ou forma legada). */
export function isCastformFamily(pokemon: Pokemon | null | undefined): boolean {
  if (!pokemon) return false;
  const speciesId = (pokemon.speciesId ?? '').toLowerCase();
  return speciesId === 'castform'
    || speciesId.startsWith('castform-')
    || (pokemon.id === 351 && pokemon.ability === 'forecast');
}

/**
 * Reverte o Pokémon para a forma base Castform (Normal), restaurando tipo,
 * sprites e — apenas se o nome atual for um nome canônico de forma — o nome
 * "Castform". Apelidos customizados são preservados. Retorna true se mudou.
 */
export function resetCastformForm(pokemon: Pokemon, logs: { message: string, color: string }[]): boolean {
  if (!isCastformFamily(pokemon) || pokemon.isFainted) {
    return false;
  }

  const baseForm = CASTFORM_FORMS.none;
  const sprites = spriteUrlsFor(baseForm.spriteId, pokemon.isShiny);
  const alreadyBase = pokemon.types.length === 1
    && pokemon.types[0] === baseForm.type
    && pokemon.spriteUrl === sprites.spriteUrl
    && pokemon.backSpriteUrl === sprites.backSpriteUrl
    && pokemon.pixelSpriteUrl === sprites.pixelSpriteUrl
    && (pokemon.name === baseForm.displayName || !CASTFORM_CANONICAL_NAMES.has(pokemon.name));

  if (alreadyBase) {
    return false;
  }

  pokemon.types = [baseForm.type];
  pokemon.spriteUrl = sprites.spriteUrl;
  pokemon.backSpriteUrl = sprites.backSpriteUrl;
  pokemon.pixelSpriteUrl = sprites.pixelSpriteUrl;
  if (CASTFORM_CANONICAL_NAMES.has(pokemon.name)) {
    pokemon.name = baseForm.displayName;
  }

  log(logs, `${pokemon.name} voltou à sua forma normal!`, 'text-gray-500 italic');
  return true;
}

export function handleForecast(pokemon: Pokemon, state: BattleState, logs: { message: string, color: string }[]): boolean {
  if (pokemon.ability !== 'forecast' || pokemon.isFainted) {
    return false;
  }

  // Se o Gás Neutralizante estiver ativo, Castform volta/fica na forma Normal
  const isSuppressed = !NeutralizingGas.canAbilityTrigger(pokemon, state);

  // Se Air Lock/Cloud Nine estiver ativo, o clima é tratado como "none" para o Forecast
  const isWeatherSuppressed = AirLock.isWeatherSuppressed(state);
  const effectiveWeather = (isSuppressed || isWeatherSuppressed) ? 'none' : state.weather;
  const form = CASTFORM_FORMS[effectiveWeather] ?? CASTFORM_FORMS.none;

  if (!isCastformFamily(pokemon)) {
    // Outro Pokémon com Previsão (customizado): só o tipo muda, nome/sprites ficam.
    if (pokemon.types.length === 1 && pokemon.types[0] === form.type) {
      return false;
    }
    pokemon.types = [form.type];
    const typeName = TYPE_NAMES_PT[form.type] || form.type;
    if (form.type === 'normal') {
      log(logs, `${pokemon.name} voltou à sua forma normal!`, 'text-gray-500 italic');
    } else {
      log(logs, `A Previsão de ${pokemon.name} alterou sua forma para o tipo ${typeName}!`, 'text-indigo-600 font-bold italic');
    }
    return true;
  }

  const sprites = spriteUrlsFor(form.spriteId, pokemon.isShiny);
  const alreadyInForm = pokemon.types.length === 1
    && pokemon.types[0] === form.type
    && pokemon.spriteUrl === sprites.spriteUrl
    && pokemon.backSpriteUrl === sprites.backSpriteUrl
    && pokemon.pixelSpriteUrl === sprites.pixelSpriteUrl
    && (pokemon.name === form.displayName || !CASTFORM_CANONICAL_NAMES.has(pokemon.name));

  if (alreadyInForm) {
    return false;
  }

  // Aplica a transformação completa (tipo + nome canônico + os três sprites).
  pokemon.types = [form.type];
  pokemon.spriteUrl = sprites.spriteUrl;
  pokemon.backSpriteUrl = sprites.backSpriteUrl;
  pokemon.pixelSpriteUrl = sprites.pixelSpriteUrl;
  if (CASTFORM_CANONICAL_NAMES.has(pokemon.name)) {
    pokemon.name = form.displayName;
  }

  const typeName = TYPE_NAMES_PT[form.type] || form.type;
  if (form.type === 'normal') {
    log(logs, `${pokemon.name} voltou à sua forma normal!`, 'text-gray-500 italic');
  } else {
    log(logs, `A Previsão de ${pokemon.name} alterou sua forma para o tipo ${typeName}!`, 'text-indigo-600 font-bold italic');
  }

  return true;
}

/** Reexporta o classificador de clima gelado para os chamadores que já o usavam via forecast. */
export { isSnowyWeather };
