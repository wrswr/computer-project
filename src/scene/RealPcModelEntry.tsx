import { lazy } from 'react';
import type { RealPcModelProps } from './realPcV42/RealPcModelV42';

const CurrentModel = lazy(() => import('./realPcV42/ResilientRealPcModel').then((module) => ({ default: module.RealPcModel })));
const LegacyModel = lazy(() => import('./realPc/RealPcModel').then((module) => ({ default: module.RealPcModel })));

// The release build can select the previous complete asset set for rollback.
const Model = import.meta.env.VITE_REAL_PC_MODEL_VERSION === 'v41' ? LegacyModel : CurrentModel;

export function RealPcModelEntry(props: RealPcModelProps) {
  return <Model {...props} />;
}
