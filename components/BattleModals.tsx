
import React, { useId } from 'react';
import { Pokemon, Move } from '../types';
import { TYPE_NAMES_PT } from '../data/types';
import { calculateTypeEffectiveness, getRawStat } from '../services/battleUtils';
import * as Refrigerate from '../services/engine/handlers/abilities/refrigerate';
import * as LiquidVoice from '../services/engine/handlers/abilities/liquid_voice';
import { ITEMS_DATA } from '../data/items';
import { ABILITY_EFFECTS } from '../data/abilities';
import { isSamePokemonInstance } from '../utils/pokemonIdentity';
import { useDialogAccessibility } from '../hooks/useDialogAccessibility';
import { OpponentInfoPanel } from './OpponentInfoPanel';
import { PlayerInventory } from '../types';
import { getAssignableMegaStones, formatMegaStoneHint } from '../utils/megaStoneHints';

interface SwitchModalProps {
  player: 1 | 2;
  team: Pokemon[];
  currentActive: Pokemon | null;
  opponent: Pokemon | null;
  weather: string;
  aiHighlightId: number | null;
  onSelect: (p: Pokemon) => void;
  onCancel: () => void;
  canCancel: boolean;
  // Mochila do jogador: permite sinalizar pedras Mega equipáveis aos Pokémon já exibidos.
  inventory?: PlayerInventory;
}

export const SwitchModal: React.FC<SwitchModalProps> = ({ player, team, currentActive, opponent, weather, aiHighlightId, onSelect, onCancel, canCancel, inventory }) => {
  const titleId = useId();
  const dialogRef = useDialogAccessibility({
    canCancel: canCancel && !aiHighlightId,
    onCancel,
  });

  // O diálogo é a camada ativa: o fundo da batalha não deve rolar
  // horizontalmente enquanto a escolha de substituto está aberta.
  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const body = document.body;
    const root = document.documentElement;
    if (!body || !root || !body.style || !root.style) return;
    const previousBodyOverflowX = body.style.overflowX;
    const previousRootOverflowX = root.style.overflowX;
    body.style.overflowX = 'hidden';
    root.style.overflowX = 'hidden';
    return () => {
      body.style.overflowX = previousBodyOverflowX;
      root.style.overflowX = previousRootOverflowX;
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white dark:bg-slate-800 dark:text-slate-100 p-4 sm:p-6 rounded-xl shadow-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto border-4 border-indigo-200 dark:border-slate-600"
      >
        <h3 id={titleId} className="text-2xl font-bold mb-4 text-gray-800 dark:text-slate-100 flex items-center gap-2">
          Escolha um Pokémon ({player === 1 ? 'Jogador 1' : 'Jogador 2'})
          {aiHighlightId && <span className="text-xs bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200 px-2 py-1 rounded border border-amber-300 dark:border-amber-700 animate-pulse">IA escolhendo...</span>}
        </h3>
        <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4 w-full lg:w-auto lg:flex-1 lg:min-w-0">
          {team.map((p, index) => {
            if (!p) return null;
            const isCurrent = isSamePokemonInstance(currentActive, p);
            const isAiHighlighted = aiHighlightId === p.id;
            const megaStones = getAssignableMegaStones(p, inventory);
            const megaHint = megaStones.length > 0 && !p.isFainted ? formatMegaStoneHint(megaStones) : '';
            let matchup = null;
            if (opponent && !p.isFainted) {
              const isWeak = opponent?.types?.some(t => calculateTypeEffectiveness(t, p?.types || [], p?.ability || '').multiplier >= 2);
              const isStrong = p?.moves?.some(m => m?.damageClass !== 'status' && calculateTypeEffectiveness(m?.type, opponent?.types || [], opponent?.ability || '').multiplier >= 2);
              if (isStrong && !isWeak) matchup = { text: 'Forte', class: 'bg-green-100 text-green-700 border-green-200 dark:bg-green-900/50 dark:text-green-200 dark:border-green-700' };
              else if (isStrong && isWeak) matchup = { text: 'Arriscado', class: 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/50 dark:text-yellow-200 dark:border-yellow-700' };
              else if (!isStrong && isWeak) matchup = { text: 'Fraco', class: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/50 dark:text-red-200 dark:border-red-700' };
              else matchup = { text: 'Neutro', class: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600' };
            }

            return (
              <button
                type="button"
                key={p.instanceId ?? `${p.id}-${index}`}
                disabled={isCurrent || p.isFainted || !!aiHighlightId}
                aria-label={`Escolher ${p.name ?? 'Pokémon'}, ${p.hp ?? 0} de ${p.maxHP ?? 0} PV${megaHint ? `, ${megaHint}` : ''}`}
                className={`w-full text-left border-2 rounded-xl p-3 flex items-center gap-3 transition-all ${isAiHighlighted ? 'btn-ai-selected scale-105 bg-white dark:bg-slate-800' : isCurrent ? 'border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-950/60' : p.isFainted ? 'opacity-50 grayscale border-gray-200 bg-white dark:border-slate-600 dark:bg-slate-900/60' : 'cursor-pointer border-gray-200 bg-white hover:border-indigo-300 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:hover:border-indigo-500 dark:hover:bg-slate-700'}`}
                onClick={() => onSelect(p)}
              >
                <div className="relative">
                  <img src={p.spriteUrl} alt={p.name ?? 'Pokémon'} className="w-16 h-16 bg-gray-100 dark:bg-slate-700 rounded-full object-contain" />
                  {isCurrent && <span className="absolute -top-1 -right-1 bg-indigo-600 text-white text-[10px] px-1 rounded-full shadow-sm">Ativo</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start">
                    <div className="font-bold text-gray-800 dark:text-slate-100 break-words">
                        {p.name ?? 'Pokémon'}
                        <span className="text-sm text-gray-500 dark:text-slate-400 font-normal ml-1">Lv. {p.level || 50}</span>
                    </div>
                    {matchup && <span className={`text-[10px] px-1.5 py-0.5 rounded border font-bold shrink-0 ${matchup.class}`}>{matchup.text}</span>}
                  </div>
                  <div className="text-sm text-gray-600 dark:text-slate-300">PV: {p.hp ?? 0}/{p.maxHP ?? 0} | Vel: {getRawStat(p, 'speed', weather)}</div>
                  
                  {/* Item Display */}
                  {p.heldItem && (
                    <div className="text-xs text-amber-600 dark:text-amber-300 font-medium break-words">
                      Item: {ITEMS_DATA[p.heldItem]?.name || p.heldItem}
                    </div>
                  )}

                  {/* Pedra Mega equipável: selo de apresentação, sem estado próprio. */}
                  {megaHint && (
                    <div
                      data-mega-stone-hint
                      className="text-xs font-bold text-fuchsia-700 dark:text-fuchsia-300 bg-fuchsia-100 dark:bg-fuchsia-900/60 border border-fuchsia-300 dark:border-fuchsia-700 rounded-full px-2 py-0.5 mt-1 inline-block max-w-full break-words"
                    >
                      {megaHint}
                    </div>
                  )}

                  {/* Ability Display */}
                  {p.ability && (
                    <div className="text-xs text-purple-600 dark:text-purple-300 font-medium break-words" title={ABILITY_EFFECTS[p.ability]?.desc || ''}>
                      Hab: {ABILITY_EFFECTS[p.ability]?.name || p.ability}
                    </div>
                  )}

                  <div className="flex gap-1 mt-1 flex-wrap">
                    {p.types?.map(t => <span key={t} className={`text-[10px] px-1.5 py-0.5 rounded text-white font-bold type-${t}`}>{TYPE_NAMES_PT[t]}</span>)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <OpponentInfoPanel opponent={opponent} weather={weather} opponentAbility={currentActive?.ability} />
        </div>
        {canCancel && !aiHighlightId && (
          <button className="mt-6 w-full bg-gray-500 dark:bg-slate-600 text-white font-bold py-3 rounded-lg hover:bg-gray-600 dark:hover:bg-slate-500" onClick={onCancel}>Cancelar</button>
        )}
      </div>
    </div>
  );
};

interface DetailsModalProps {
  pokemon: Pokemon;
  opponent: Pokemon | null;
  onSelect: (p: Pokemon) => void;
  onBack: () => void;
}

// `calculateTypeEffectiveness` devolve cores do tema claro (tons 400/500/600).
// Sobre a superfície escura elas perdem contraste, então a mesma família sobe
// para o tom 300 no modo escuro, sem alterar a cor original do tema claro.
const DARK_EFFECT_COLORS: Record<string, string> = {
  'text-gray-600': 'dark:text-slate-300',
  'text-gray-500': 'dark:text-slate-300',
  'text-gray-400': 'dark:text-slate-400',
  'text-red-600': 'dark:text-red-300',
  'text-blue-600': 'dark:text-blue-300',
  'text-blue-500': 'dark:text-blue-300',
  'text-green-500': 'dark:text-green-300',
  'text-yellow-600': 'dark:text-yellow-300',
  'text-indigo-500': 'dark:text-indigo-300',
  'text-orange-500': 'dark:text-orange-300',
};

const getDarkEffectColor = (color: string) =>
  color.split(' ').map(token => DARK_EFFECT_COLORS[token]).find(Boolean) ?? 'dark:text-slate-300';

export const DetailsModal: React.FC<DetailsModalProps> = ({ pokemon, opponent, onSelect, onBack }) => {
  const titleId = useId();
  const dialogRef = useDialogAccessibility({ onCancel: onBack });
  if (!pokemon) return null;
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white dark:bg-slate-800 dark:text-slate-100 p-6 rounded-xl shadow-2xl w-full max-w-md border-4 border-indigo-200 dark:border-slate-600"
      >
        <h3 id={titleId} className="text-xl font-bold mb-3 text-gray-800 dark:text-slate-100">{pokemon.name ?? 'Pokémon'}</h3>
        
        {/* Ability Badge */}
        <div className="mb-4 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-800 p-2 rounded-lg">
            <div className="text-xs font-bold text-indigo-400 dark:text-indigo-300 uppercase mb-0.5">Habilidade</div>
            <div className="text-sm font-bold text-indigo-900 dark:text-indigo-100 flex justify-between items-center">
                {pokemon.ability ? (ABILITY_EFFECTS[pokemon.ability]?.name || pokemon.ability) : 'Nenhuma'}
            </div>
            <div className="text-xs text-indigo-700 dark:text-indigo-200 italic mt-0.5 leading-snug">
                {pokemon.ability ? (ABILITY_EFFECTS[pokemon.ability]?.desc || "Efeito desconhecido.") : ''}
            </div>
        </div>

        <h4 className="text-sm font-bold text-gray-500 dark:text-slate-300 uppercase mb-2">Golpes</h4>
        <div className="space-y-2">
          {pokemon.moves?.map(m => {
            if (!m) return null;
            const effectiveType = (() => {
              let t = m.type;
              t = LiquidVoice.getModifiedType(pokemon, { ...m, type: t });
              t = Refrigerate.getEffectiveMoveType(pokemon, { ...m, type: t });
              return t;
            })();
            const eff = opponent ? calculateTypeEffectiveness(effectiveType, opponent?.types || [], opponent?.ability || '') : { message: '', color: '' };
            return (
              <div key={m.name} className="border p-2 rounded text-sm bg-gray-50 dark:bg-slate-700 dark:border-slate-600">
                <div className="font-bold flex justify-between">
                  <span className="text-gray-800 dark:text-slate-100">{m.displayName ?? m.name}</span>
                  <span className={`text-xs px-1 rounded text-white type-${effectiveType}`}>{TYPE_NAMES_PT[effectiveType] || effectiveType}</span>
                </div>
                <div className="text-xs text-gray-500 dark:text-slate-300">Poder: {m.power} | Acc: {m.accuracy} | Usos: {m.uses}/{m.maxUses}</div>
                <div className={`text-xs font-bold ${eff.color} ${eff.color ? getDarkEffectColor(eff.color) : ''}`}>{eff.message}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <button disabled={pokemon.isFainted} className={`text-white py-3 rounded-lg font-bold shadow-md transform transition active:scale-95 ${pokemon.isFainted ? 'bg-gray-400 dark:bg-slate-600 dark:text-slate-100 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700 dark:bg-green-700 dark:hover:bg-green-600'}`} onClick={() => onSelect(pokemon)}>
            {pokemon.isFainted ? 'Desmaiado' : 'Escolher este Pokémon'}
          </button>
          <button className="bg-gray-500 dark:bg-slate-600 text-white py-2 rounded-lg hover:bg-gray-600 dark:hover:bg-slate-500" onClick={onBack}>Voltar</button>
        </div>
      </div>
    </div>
  );
};
