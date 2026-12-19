import { getPoisonAnimation } from './status/poison';
import { getBurnAnimation } from './status/burn';
import { getParalysisAnimation } from './status/paralysis';
import { getSleepAnimation } from './status/sleep';
import { getFreezeAnimation } from './status/freeze';
import { getConfusionAnimation } from './status/confusion';
import { getInfatuationAnimation } from './status/infatuation';
import { getFlinchAnimation } from './status/flinch';

export const getStatusAnimation = (
    statusType: 'poison' | 'burn' | 'paralysis' | 'sleep' | 'freeze' | 'confusion' | 'infatuation' | 'flinch',
    isPlayer: boolean = false
) => {
  switch (statusType) {
    case 'poison': return getPoisonAnimation();
    case 'burn': return getBurnAnimation();
    case 'paralysis': return getParalysisAnimation();
    case 'sleep': return getSleepAnimation();
    case 'freeze': return getFreezeAnimation();
    case 'confusion': return getConfusionAnimation();
    case 'infatuation': return getInfatuationAnimation();
    case 'flinch': return getFlinchAnimation(isPlayer);
    default: return {};
  }
};
