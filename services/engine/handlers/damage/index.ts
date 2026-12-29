
import { Pokemon, Move, BattleState, Action } from '../../../../types';
import { log } from '../../utils';
import { BATTLE_MESSAGES } from '../../../../data/battleMessages';
import * as TechnoBlast from '../moves/technoBlast';
import * as TerrainPulse from '../moves/terrainPulse';
import * as WeatherBall from '../moves/weatherBall';
import * as LastRespects from '../moves/lastRespects';
import * as AirLock from '../abilities/air_lock';
import * as Normal from './normal';
import * as Fire from './fire';
import * as Water from './water';
import * as Grass from './grass';
import * as Electric from './electric';
import * as Ice from './ice';
import * as Fighting from './fighting';
import * as Poison from './poison';
import * as Ground from './ground';
import * as Flying from './flying';
import * as Psychic from './psychic';
import * as Bug from './bug';
import * as Rock from './rock';
import * as Ghost from './ghost';
import * as Dragon from './dragon';
import * as Steel from './steel';
import * as Dark from './dark';
import * as Fairy from './fairy';
import { BattlePRNG } from '../../../../utils/prng';

const typeHandlers: Record<string, any> = {
    'normal': Normal.getNormalMovePower,
    'fire': Fire.getFireMovePower,
    'water': Water.getWaterMovePower,
    'grass': Grass.getGrassMovePower,
    'electric': Electric.getElectricMovePower,
    'ice': Ice.getIceMovePower,
    'fighting': Fighting.getFightingMovePower,
    'poison': Poison.getPoisonMovePower,
    'ground': Ground.getGroundMovePower,
    'flying': Flying.getFlyingMovePower,
    'psychic': Psychic.getPsychicMovePower,
    'bug': Bug.getBugMovePower,
    'rock': Rock.getRockMovePower,
    'ghost': Ghost.getGhostMovePower,
    'dragon': Dragon.getDragonMovePower,
    'steel': Steel.getSteelMovePower,
    'dark': Dark.getDarkMovePower,
    'fairy': Fairy.getFairyMovePower,
};

export function calculateBasePower(
    attacker: Pokemon,
    defender: Pokemon,
    move: Move,
    effectiveMoveType: string,
    state: BattleState | undefined,
    hitIndex: number,
    logs: {message: string, color: string}[],
    defenderAction?: Action,
    prng?: BattlePRNG
): number {
    if (move.name === 'terrain-pulse') {
        const terrain = state?.terrain || 'none';
        const res = TerrainPulse.getTerrainPulsePower(attacker, move.power, terrain);
        if (res.isBoosted && hitIndex === 0) {
            log(logs, BATTLE_MESSAGES.TERRAIN_PULSE_BOOST(), 'text-purple-600 font-bold italic');
        }
        return res.power;
    }

    if (move.name === 'techno-blast') {
        // Rota por nome (como Weather Ball): o pipeline já reescreveu
        // move.type para o tipo do Drive, então o despacho por tipo nunca
        // chegaria ao handler normal — poder 120 com Drive, 100 sem.
        return TechnoBlast.getPower(attacker);
    }

    if (move.name === 'weather-ball') {
        // O pipeline já reescreveu `move.type` para o tipo efetivo do clima,
        // então o despacho por tipo nunca chegaria ao handler normal: o poder
        // dobrado é resolvido aqui pelo nome, com o clima efetivo (Air Lock
        // suspende). Sem clima, volta ao caminho normal abaixo (50).
        const weather = AirLock.isWeatherSuppressed(state) ? 'none' : (state?.weather || 'none');
        const boosted = WeatherBall.getPower(move.power, weather);
        if (boosted !== move.power && hitIndex === 0) {
            log(logs, `A Bola Climática mudou de tipo e dobrou de força!`, 'text-indigo-600 font-bold italic');
        }
        return boosted;
    }

    if (move.name === 'last-respects') {
        // Rota por nome (como Weather Ball): o poder cresce com os desmaios
        // acumulados do time do usuário nesta batalha, então o handler de
        // Fantasma (que só enxerga o poder base) não pode resolvê-lo — e o
        // pipeline pode ter reescrito move.type para outro tipo efetivo.
        return LastRespects.getLastRespectsPowerForAttacker(state, attacker);
    }

    const handler = typeHandlers[move.type];

    if (handler) {
        return handler(attacker, defender, move, state, hitIndex, logs, defenderAction, prng);
    }

    return move.power;
}
