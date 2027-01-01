
import { Pokemon, LogEntry } from '../../../../types';
import { log } from '../../utils';

/**
 * Lógica para o movimento Truque de Poder (Power Trick).
 * Regra Oficial: o usuário troca seus valores de Ataque e Defesa enquanto o
 * efeito durar (volátil). A troca é dos valores calculados — base com IV/EV/
 * natureza e estágio de cada atributo —, não dos estágios: buffs específicos
 * de Ataque (Choice Band, Huge Power) e de Defesa (Marvel Scale) permanecem
 * no atributo original. Reutilizar o golpe reverte a troca; sair de campo
 * encerra o efeito; Baton Pass transmite o volátil ao substituto.
 */
export function handlePowerTrick(attacker: Pokemon, logs: LogEntry[]) {
  if (attacker.isFainted) return;

  if (attacker.statusEffects['power-trick']) {
    delete attacker.statusEffects['power-trick'];
    log(logs, `${attacker.name} reverteu a troca entre Ataque e Defesa!`, 'text-indigo-600 font-bold');
    return;
  }

  attacker.statusEffects['power-trick'] = {
    turns: -1,
    isVolatile: true,
    batonPassable: true,
    sourceMoveName: 'power-trick',
  };
  log(logs, `${attacker.name} trocou seu Ataque pela Defesa!`, 'text-indigo-600 font-bold');
}
