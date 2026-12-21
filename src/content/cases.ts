import caseCatalog from './cases-data.json';
import type { GameCase } from '../game/types';

export const gameCases = caseCatalog.cases as GameCase[];
export { componentNames } from './component-names';
