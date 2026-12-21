import { gameCases } from './cases';
import { buildCampaignCases } from './campaign-core';

export * from './campaign-core';

// Full campaign catalog retained for offline validators and server-side tooling.
// The browser application imports campaign-core and loads cases on demand.
export const campaignCases = buildCampaignCases(gameCases);
