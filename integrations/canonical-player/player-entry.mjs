import previous from '../m40-player-entry-20261201.mjs';export * from '../m40-player-entry-20261201.mjs';import {installStudioGames} from './player-wrapper.mjs';
import {installPersistentPortal} from '../persistent-portal.mjs';
import {canonicalNavigation} from '../canonical-navigation.mjs';
export default canonicalNavigation(installPersistentPortal(installStudioGames(previous)));
