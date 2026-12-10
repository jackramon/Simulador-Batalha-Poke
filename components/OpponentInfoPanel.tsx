import React from 'react';
import { Pokemon, StatStages } from '../types';
import { getRawStat } from '../services/battleUtils';
import { TYPE_NAMES_PT } from '../data/types';
import { STATUS_TRANSLATIONS } from '../data/translations';
import { ABILITY_EFFECTS } from '../data/abilities';
import { ITEMS_DATA } from '../data/items';
import { HIDDEN_STATUSES } from './PokemonCard';

interface OpponentInfoPanelProps {
  opponent: Pokemon | null;
  weather: string;
  /** Habilidade do Pokémon ativo do jogador: usada apenas pelas regras da Ruína. */
  opponentAbility?: string;
}

const STAT_DISPLAY: Array<{ label: string; stat: keyof StatStages; description: string }> = [
  { label: 'ATK', stat: 'attack', description: 'Ataque' },
  { label: 'DEF', stat: 'defense', description: 'Defesa' },
  { label: 'SPA', stat: 'spAttack', description: 'Ataque Especial' },
  { label: 'SPD', stat: 'spDefense', description: 'Defesa Especial' },
  { label: 'VEL', stat: 'speed', description: 'Velocidade' },
];

// Status considerados "principais" na interface: são as condições que mais
// importam para a decisão de troca e têm tradução/badge no cartão.
const MAIN_STATUSES = ['paralysis', 'poison', 'toxic', 'burn', 'sleep', 'freeze'];

const VISUALLY_HIDDEN_STYLE: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  borderWidth: 0,
};

/**
 * Painel compacto e somente leitura com os dados do adversário ativo.
 *
 * Ele não calcula nem inventa valores: os atributos usam `getRawStat`, a mesma
 * função consumida pelo cartão do adversário, e os mapas de tipos, itens,
 * habilidades e status são os já existentes. Sem elementos interativos.
 */
export const OpponentInfoPanel: React.FC<OpponentInfoPanelProps> = ({ opponent, weather, opponentAbility }) => {
  if (!opponent) return null;

  const hpPercent = ((opponent?.hp ?? 0) / (opponent?.maxHP || 1)) * 100;
  const hpColor = hpPercent > 50 ? 'bg-green-500' : hpPercent > 20 ? 'bg-yellow-500' : 'bg-red-500';

  const visibleStatuses = Object.keys(opponent?.statusEffects || {})
    .filter(effect => !HIDDEN_STATUSES.includes(effect));
  const mainStatus = MAIN_STATUSES.find(status => visibleStatuses.includes(status)) ?? visibleStatuses[0];

  const renderStat = (stat: keyof StatStages, label: string, description: string) => {
    const stage = opponent?.statStages?.[stat] ?? 0;
    const val = getRawStat(opponent, stat, weather, 'none', false, opponentAbility);
    const arrow = stage > 0 ? '▲' : stage < 0 ? '▼' : null;
    const colorClass = arrow
      ? (stage > 0 ? 'text-green-600 dark:text-green-300 font-bold' : 'text-red-600 dark:text-red-300 font-bold')
      : 'text-gray-800 dark:text-slate-100';

    return (
      <div
        key={stat}
        data-stat={stat}
        title={description}
        className="bg-white/80 dark:bg-slate-700/80 dark:border-slate-600 border p-1 rounded flex items-center justify-center gap-1"
      >
        <span className="text-gray-600 dark:text-slate-300 text-[10px] uppercase">{label}:</span>
        <span className={`text-xs ${colorClass}`}>{val}</span>
        {arrow && (
          <>
            <span className={`text-[10px] ${colorClass}`} aria-hidden="true">{arrow}</span>
            <span style={VISUALLY_HIDDEN_STYLE}>
              {stage > 0 ? `estágio de ${description} aumentado` : `estágio de ${description} reduzido`}
            </span>
          </>
        )}
      </div>
    );
  };

  return (
    <aside
      role="complementary"
      aria-label="Informações do adversário"
      data-testid="opponent-info-panel"
      className="w-full sm:w-80 lg:w-[19rem] lg:shrink-0 lg:sticky lg:top-0 bg-red-50 dark:bg-red-950/60 border-2 border-red-200 dark:border-red-900 rounded-xl p-3"
    >
      <h4 className="text-xs font-black text-red-700 dark:text-red-300 uppercase tracking-wide mb-2">
        Adversário
      </h4>

      <div className="flex items-center gap-2 mb-2">
        <img
          src={opponent?.spriteUrl ?? ''}
          alt={opponent?.name ?? 'Pokémon'}
          className="w-12 h-12 bg-white dark:bg-slate-800 rounded-full object-contain border border-red-200 dark:border-red-800 p-0.5"
          onError={(e) => { if (opponent?.fallbackUrls?.[0]) e.currentTarget.src = opponent.fallbackUrls[0]; }}
        />
        <div className="min-w-0">
          <div className="font-bold text-sm text-gray-800 dark:text-slate-100 break-words" title={opponent?.name ?? 'Pokémon'}>
            {opponent?.name ?? 'Pokémon'}
          </div>
          <div className="text-[11px] text-gray-600 dark:text-slate-300">Nv. {opponent?.level || 50}</div>
        </div>
      </div>

      <div className="flex gap-1 flex-wrap mb-2">
        {(opponent?.types || []).map(t => (
          <span key={t} className={`type-${t} text-white text-[10px] px-1.5 py-0.5 rounded font-bold`}>
            {TYPE_NAMES_PT[t] ?? t}
          </span>
        ))}
      </div>

      <div className="text-[11px] text-gray-700 dark:text-slate-200 font-semibold mb-1">
        PV: {opponent?.hp ?? 0}/{opponent?.maxHP ?? 0}
      </div>
      <div className="w-full bg-gray-200 dark:bg-slate-700 rounded-full h-1.5 mb-2" aria-hidden="true">
        <div className={`${hpColor} h-1.5 rounded-full transition-all`} style={{ width: `${hpPercent}%` }}></div>
      </div>

      {opponent?.ability && (
        <div className="text-[11px] text-purple-700 dark:text-purple-300 font-medium break-words" title={ABILITY_EFFECTS[opponent.ability]?.desc || ''}>
          Hab: {ABILITY_EFFECTS[opponent.ability]?.name || opponent.ability}
        </div>
      )}

      {opponent?.heldItem && (
        <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium break-words" title={ITEMS_DATA[opponent.heldItem]?.desc || ''}>
          Item: {ITEMS_DATA[opponent.heldItem]?.name || opponent.heldItem}
        </div>
      )}

      {opponent?.teraType && (
        <div className="text-[11px] font-bold text-gray-700 dark:text-slate-200 mt-1">
          <span aria-hidden="true">💎 </span>
          Tipo Tera: {TYPE_NAMES_PT[opponent.teraType] ?? opponent.teraType}
        </div>
      )}

      {opponent?.isTerastallized && (
        <div className="text-[10px] font-bold text-white bg-purple-600 rounded px-1.5 py-0.5 inline-block mt-1">
          Terastalizado
        </div>
      )}

      {opponent?.isMega && (
        <div className="text-[10px] font-bold text-white bg-pink-600 rounded px-1.5 py-0.5 inline-block mt-1 ml-1">
          Mega
        </div>
      )}

      {mainStatus && (
        <div className="mt-1">
          <span className={`status-badge status-${mainStatus} text-white text-[10px] px-1.5 py-0.5 rounded font-bold`}>
            {STATUS_TRANSLATIONS[mainStatus]?.name || mainStatus}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-1 mt-2">
        {STAT_DISPLAY.map(item => renderStat(item.stat, item.label, item.description))}
      </div>
    </aside>
  );
};