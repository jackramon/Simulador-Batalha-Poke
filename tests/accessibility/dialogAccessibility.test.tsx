/** @vitest-environment happy-dom */
import React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchModal } from '../../components/BattleModals';
import { createPokemon } from '../factories';

const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const team = [
  createPokemon({ id: 1, name: 'Venusaur', instanceId: 'p1-slot-0', spriteUrl: pixel }),
  createPokemon({ id: 2, name: 'Charizard', instanceId: 'p1-slot-1', spriteUrl: pixel }),
];

const pressKey = (element: Element, key: string, shiftKey = false) => {
  element.dispatchEvent(new window.KeyboardEvent('keydown', {
    key,
    shiftKey,
    bubbles: true,
    cancelable: true,
  }));
};

describe('acessibilidade dos diálogos de batalha', () => {
  let container: HTMLDivElement;
  let root: Root | undefined;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) await act(async () => root!.unmount());
    root = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderSwitch = (canCancel: boolean, onSelect = vi.fn(), onCancel = vi.fn()) => {
    act(() => {
      root = createRoot(container);
      root.render(
        <SwitchModal
          player={1}
          team={team}
          currentActive={team[0]}
          opponent={null}
          weather="none"
          aiHighlightId={null}
          onSelect={onSelect}
          onCancel={onCancel}
          canCancel={canCancel}
        />,
      );
    });
    return { onSelect, onCancel };
  };

  it('expõe papel, modalidade, título acessível e foco inicial', () => {
    renderSwitch(true);

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(dialog!.getAttribute('aria-labelledby')!);
    expect(title?.textContent).toContain('Escolha um Pokémon');
    expect(document.activeElement?.textContent).toContain('Charizard');
  });

  it('prende Tab e Shift+Tab e restaura o foco ao desmontar', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Trocar Pokémon';
    document.body.insertBefore(opener, container);
    opener.focus();
    renderSwitch(true);

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const focusable = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const first = focusable[0];
    const last = focusable.at(-1)!;
    expect(document.activeElement).toBe(first);

    pressKey(first, 'Tab', true);
    expect(document.activeElement).toBe(last);
    pressKey(last, 'Tab');
    expect(document.activeElement).toBe(first);

    await act(async () => root!.unmount());
    root = undefined;
    expect(document.activeElement).toBe(opener);
  });

  it.each([
    { canCancel: true, expectedCalls: 1 },
    { canCancel: false, expectedCalls: 0 },
  ])('respeita Escape com canCancel=$canCancel', ({ canCancel, expectedCalls }) => {
    const { onCancel } = renderSwitch(canCancel);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;

    pressKey(dialog, 'Escape');

    expect(onCancel).toHaveBeenCalledTimes(expectedCalls);
  });

  it('usa botões nativos nomeados para selecionar os cartões', () => {
    const { onSelect } = renderSwitch(true);
    const card = Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Charizard'))!;

    expect(card.tagName).toBe('BUTTON');
    expect(card.disabled).toBe(false);
    card.click();

    expect(onSelect).toHaveBeenCalledWith(team[1]);
  });
});
