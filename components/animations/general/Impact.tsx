import React from 'react';
import { ImpactEffect, type ImpactEffectProps } from '../ImpactEffect';

/** Compatibilidade: o impacto agora vive em ImpactEffect (variante crítica). */
export const Impact: React.FC<ImpactEffectProps> = (props) => <ImpactEffect {...props} />;
