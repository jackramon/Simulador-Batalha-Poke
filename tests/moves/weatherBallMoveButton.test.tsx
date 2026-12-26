// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createMove, createPokemon } from '../factories';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MoveButton } from '../../components/MoveButton';
import { createBattleState } from '../factories';
import type { Pokemon } from '../../types';

// Bola Climática no botão: tipo e poder exibidos seguem o clima atual.
// Sol: Fogo/100 (captura do usuário); sem clima: Normal/50; areia: Pedra/100.

const ball = createMove({
  name: 'weather-ball',
  displayName: 'Bola Climática',
  type: 'normal',
  power: 50,
  accuracy: 100,
  isStatus: false,
  damageClass: 'special',
  uses: 10,
  maxUses: 10,
});

const castformSunny = createPokemon({
  id: 351,
  name: 'Castform Forma Ensolarada',
  speciesId: 'castform',
  ability: 'forecast',
  types: ['fire'],
  hp: 89,
  maxHP: 132,
  spAttackStat: 83,
  speedStat: 140,
  level: 50,
  moves: [ball],
});

const blastoise = createPokemon({
  id: 9,
  name: 'Blastoise',
  speciesId: 'blastoise',
  ability: 'rain-dish',
  types: ['water'],
  hp: 99,
  maxHP: 148,
  spDefenseStat: 105,
  level: 50,
});

const renderButton = (weather: string, user = castformSunny, target: Pokemon = blastoise) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      React.createElement(MoveButton, {
        move: ball,
        user,
        target,
        weather,
        terrain: 'none',
        gravity: false,
        onSelect: () => {},
        disabled: false,
        showUses: true,
        isAiSelected: false,
      }),
    );
  });
  const text = container.innerText.replace(/\s+/g, ' ');
  act(() => root.unmount());
  container.remove();
  return text;
};

describe('Bola Climática — botão de golpe por clima', () => {
  it('sol forte: exibe Fogo e Poder 100', () => {
    const text = renderButton('sun');
    expect(text).toContain('Fogo');
    expect(text).toContain('Poder: 100');
    expect(text).not.toContain('Poder: 50');
  });

  it('sem clima: exibe Normal e Poder 50', () => {
    const text = renderButton('none');
    expect(text).toContain('Normal');
    expect(text).toContain('Poder: 50');
  });

  it('chuva: exibe Água e Poder 100', () => {
    const text = renderButton('rain');
    expect(text).toContain('Água');
    expect(text).toContain('Poder: 100');
  });

  it('areia: exibe Pedra e Poder 100', () => {
    const text = renderButton('sand');
    expect(text).toContain('Pedra');
    expect(text).toContain('Poder: 100');
  });

  it('neve: exibe Gelo e Poder 100', () => {
    const text = renderButton('snow');
    expect(text).toContain('Gelo');
    expect(text).toContain('Poder: 100');
  });
});
