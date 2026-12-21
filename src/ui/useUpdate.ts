import { useSyncExternalStore } from 'react';
import { getUpdateState, subscribeUpdate, type UpdateState } from '../update.ts';

export const useUpdate = (): UpdateState => useSyncExternalStore(subscribeUpdate, getUpdateState, getUpdateState);
