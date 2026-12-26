import React from 'react';
import type { Pokemon } from '../../types';
import { getRawStat } from '../../services/battleUtils';
import { ITEMS_DATA } from '../../data/items';
import { AnimatedHealthBar } from './HealthBar';

export interface BattleHudProps {
    pokemon: Pokemon;
    team: Pokemon[];
    isPlayer: boolean;
    opponentAbility?: string;
    weather: string;
    terrain: string;
    reducedMotion?: boolean;
}

const STATUS_ICONS: Record<string, string> = {
    poison: '☠️',
    toxic: '☠️',
    burn: '🔥',
    paralysis: '⚡',
    sleep: '💤',
    freeze: '🧊',
    confusion: '🐥',
    infatuation: '😍',
    'leech-seed': '🌱',
    bind: '🕸️',
    wrap: '🕸️',
    clamp: '🕸️',
    'snap-trap': '🕸️',
    'thunder-cage': '🕸️',
    infestation: '🕸️',
    'cant-escape': '⚓',
    'ingrain': '🌱',
    'fire-spin': '🌪️',
    'magma-storm': '🌪️',
    whirlpool: '🌀',
    'sand-tomb': '🏜️',
};

/**
 * HUD integrada à arena (nome, nível, HP animado, velocidade, status e time).
 * Fica dentro da camada de HUD e some durante trocas para não exibir dados do
 * Pokémon errado.
 */
export const BattleHud: React.FC<BattleHudProps> = ({
    pokemon,
    team,
    isPlayer,
    opponentAbility,
    weather,
    terrain,
    reducedMotion = false,
}) => {
    const ivPercentage = (): number => {
        if (!pokemon.ivs) return 100;
        const sum = (Object.values(pokemon.ivs) as number[]).reduce((a, b) => a + b, 0);
        return Math.round((sum / (31 * 6)) * 100);
    };
    const speed = getRawStat(pokemon, 'speed', weather, terrain, false, opponentAbility);
    const activeStatuses = Object.keys(pokemon.statusEffects || {}).filter(status => STATUS_ICONS[status]);
    const remaining = (team || []).filter(member => !member.isFainted).length;
    // Item equipado visível no card maximizado (ícone + nome; nome e efeito na
    // tooltip `title`, mesmo padrão de `PokemonCard`/`OpponentInfoPanel`).
    // Sem item (ou após consumo, quando `heldItem` volta a `null`) nenhum chip aparece.
    const itemData = pokemon.heldItem ? ITEMS_DATA[pokemon.heldItem] : undefined;
    const itemName = pokemon.heldItem ? (itemData?.name ?? pokemon.heldItem) : null;
    const itemDesc = pokemon.heldItem ? (itemData?.desc ?? pokemon.heldItem) : null;
    const itemTooltip = itemName && itemDesc ? `${itemName} — ${itemDesc}` : null;

    return (
        <div
            className={`scene-hud ${isPlayer ? 'scene-hud--p1 scene-hud--corner-tl' : 'scene-hud--p2 scene-hud--corner-br'}`}
            data-hud={isPlayer ? 'p1' : 'p2'}
        >
            <div className="hud-header">
                <span className="hud-name" data-hud-name="" title={pokemon.name ?? 'Pokémon'}>
                    {pokemon.name ?? 'Pokémon'}
                </span>
                <span className="hud-statuses">
                    {activeStatuses.map(status => (
                        <span
                            key={status}
                            className="hud-status"
                            data-status-icon={status}
                            title={status}
                            aria-label={`Status: ${status}`}
                        >
                            {STATUS_ICONS[status]}
                        </span>
                    ))}
                </span>
            </div>
            <div className="hud-meta">
                <span className="hud-gender">
                    {pokemon.gender === 'male' && <span className="text-sky-300">♂</span>}
                    {pokemon.gender === 'female' && <span className="text-pink-300">♀</span>}
                </span>
                <span className="hud-level">Nv. {pokemon.level || 50}</span>
                <span className="hud-iv">IV {ivPercentage()}%</span>
            </div>

            <AnimatedHealthBar
                hp={pokemon.hp ?? 0}
                maxHp={pokemon.maxHP ?? 0}
                reducedMotion={reducedMotion}
                identity={pokemon.instanceId ?? pokemon.id}
            />

            <div className="hud-footer">
                <span className="hud-speed" data-hud-speed="">
                    Vel: {speed}
                </span>
                {pokemon.heldItem && itemTooltip && (
                    <span
                        className="hud-item"
                        data-hud-item=""
                        tabIndex={0}
                        title={itemTooltip}
                        aria-label={`Item equipado: ${itemName}. ${itemDesc}`}
                    >
                        <span aria-hidden="true">🎁</span> {itemName}
                    </span>
                )}
                <span className="hud-team" aria-label={`${remaining} Pokémon restantes`}>
                    {(team || []).map((member, index) => (
                        <span
                            key={member.instanceId ?? index}
                            className={`team-dot ${member.isFainted ? 'team-dot--fainted' : 'team-dot--alive'}`}
                            data-team-dot={member.isFainted ? 'fainted' : 'alive'}
                            aria-hidden="true"
                        />
                    ))}
                </span>
            </div>
        </div>
    );
};
