import { describe, expect, it } from 'vitest';
import {
  applyForecast,
  driveWeatherChange,
  makeCastform,
  makeDummy,
  runEntry,
  switchIn,
} from './castformForecast.helpers';
import { createBattleState } from '../factories';
import { performSwitch } from '../../services/engine/switching';
import { handleForecast } from '../../services/engine/handlers/abilities/forecast';

// Forma canônica do Castform por clima (Previsão/Forecast).
// Matriz: none/sand → Normal; sun → Fire; rain → Water; snow/hail → Ice.
// Nome, tipo, spriteUrl, backSpriteUrl e pixelSpriteUrl mudam juntos.

const EXPECTED = {
  none: { type: 'normal', name: 'Castform', artwork: '351.png', back: 'back/351.png', pixel: '351.png' },
  sun: { type: 'fire', name: 'Castform Forma Ensolarada', artwork: '10013.png', back: 'back/10013.png', pixel: '10013.png' },
  rain: { type: 'water', name: 'Castform Forma Chuvosa', artwork: '10014.png', back: 'back/10014.png', pixel: '10014.png' },
  sand: { type: 'normal', name: 'Castform', artwork: '351.png', back: 'back/351.png', pixel: '351.png' },
  snow: { type: 'ice', name: 'Castform Forma de Neve', artwork: '10015.png', back: 'back/10015.png', pixel: '10015.png' },
  hail: { type: 'ice', name: 'Castform Forma de Neve', artwork: '10015.png', back: 'back/10015.png', pixel: '10015.png' },
} as const;

const expectForm = (pokemon: ReturnType<typeof makeCastform>, weather: keyof typeof EXPECTED) => {
  const expected = EXPECTED[weather];
  expect(pokemon.types).toEqual([expected.type]);
  expect(pokemon.name).toBe(expected.name);
  expect(pokemon.spriteUrl).toContain(expected.artwork);
  expect(pokemon.backSpriteUrl).toContain(expected.back);
  expect(pokemon.pixelSpriteUrl).toContain(expected.pixel);
};

describe('Castform — forma canônica por clima', () => {
  it.each(Object.keys(EXPECTED) as Array<keyof typeof EXPECTED>)(
    'clima %s produz nome/tipo/sprites da forma correta',
    (weather) => {
      const castform = makeCastform();
      applyForecast(castform, weather);
      expectForm(castform, weather);
    },
  );

  it('log de mudança menciona o nome novo da forma, sem duplicar no no-op', () => {
    const castform = makeCastform();
    const first = applyForecast(castform, 'rain');
    expect(first.changed).toBe(true);
    expect(first.logs.some((log) => log.message.includes('Castform Forma Chuvosa'))).toBe(true);

    const second = applyForecast(castform, 'rain');
    expect(second.changed).toBe(false);
    expect(second.logs).toHaveLength(0);
  });

  it('transições em campo: sol → chuva → neve → sem clima, sempre pela forma canônica', () => {
    const castform = makeCastform();

    driveWeatherChange(castform, 'none', 'sun');
    expectForm(castform, 'sun');

    driveWeatherChange(castform, 'sun', 'rain');
    expectForm(castform, 'rain');

    driveWeatherChange(castform, 'rain', 'snow');
    expectForm(castform, 'snow');

    driveWeatherChange(castform, 'snow', 'none');
    expectForm(castform, 'none');
  });

  it('reversão ao sair para a reserva: volta à forma base Normal', () => {
    const castform = makeCastform();
    const reserve = makeDummy({ id: 3, name: 'Reserva' });
    const opponent = makeDummy({ id: 999, name: 'Oponente' });
    const state = createBattleState([castform, reserve], [opponent], { weather: 'sun', weatherTurns: 5 });
    applyForecast(castform, 'sun');
    expectForm(castform, 'sun');

    const result = performSwitch(state, reserve, 1, true);
    const benched = result.newState.team1.find((pokemon) => pokemon.instanceId === castform.instanceId);
    expect(benched).toBeDefined();
    expectForm(benched!, 'none');
    expect(benched!.types).toEqual(['normal']);
  });

  it('reentrada com sol já ativo: entra direto na Forma Ensolarada', () => {
    const castform = makeCastform();
    const { state } = switchIn(castform, 'sun');
    expectForm(state.currentPokemon1!, 'sun');
    expect(state.team1.find((pokemon) => pokemon.instanceId === castform.instanceId)?.name).toBe(
      'Castform Forma Ensolarada',
    );
  });

  it('reentrada com chuva já ativa: entra direto na Forma Chuvosa', () => {
    const castform = makeCastform();
    const { state } = switchIn(castform, 'rain');
    expectForm(state.currentPokemon1!, 'rain');
  });

  it('entrada inicial com sol ativo (handleEntryAbilities): forma ensolarada', () => {
    const castform = makeCastform();
    const { state } = runEntry(castform, 'sun');
    expectForm(state.currentPokemon1!, 'sun');
  });

  it('entrada inicial sem clima: forma base', () => {
    const castform = makeCastform();
    const { state } = runEntry(castform, 'none');
    expectForm(state.currentPokemon1!, 'none');
  });

  it('Gás Neutralizante em campo reverte para a forma base', () => {
    const castform = makeCastform();
    const { state } = switchIn(castform, 'sun', 'neutralizing-gas');
    expectForm(state.currentPokemon1!, 'none');
  });

  it('Air Lock em campo mantém a forma base mesmo com sol', () => {
    const castform = makeCastform();
    const { state } = switchIn(castform, 'sun', 'air-lock');
    expectForm(state.currentPokemon1!, 'none');
  });

  it('Gastro Acid (gastro-acid) reverte e impede a mudança de forma', () => {
    const castform = makeCastform({ statusEffects: { 'gastro-acid': { turns: -1 } } });
    const { changed } = applyForecast(castform, 'rain');
    expect(changed).toBe(false);
    expectForm(castform, 'none');
  });

  it('apelido customizado é preservado (não vira o nome da forma)', () => {
    const castform = makeCastform({ name: 'Nuvem' });
    applyForecast(castform, 'rain');
    expect(castform.name).toBe('Nuvem');
    expect(castform.types).toEqual(['water']);
    expect(castform.spriteUrl).toContain('10014.png');
  });

  it('outro Pokémon com Forecast não-Castform não é renomeado', () => {
    const other = makeCastform({
      id: 9999,
      name: 'Climatizador',
      speciesId: 'custommon',
      ability: 'forecast',
      types: ['normal'],
    });
    applyForecast(other, 'sun');
    expect(other.name).toBe('Climatizador');
    expect(other.types).toEqual(['fire']);
  });
});
