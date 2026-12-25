import { useSyncExternalStore } from 'react';

export type Tier = 'high' | 'medium' | 'low';
export type Mode = 'film' | 'configure';
export interface AppState {
  progress: number;           // real loading progress, 0 to 1
  ready: boolean;             // assets parsed and shaders compiled
  started: boolean;           // intro finished
  chapter: number;
  menu: boolean;
  form: boolean;
  mode: Mode;
  view: 'exterior' | 'interior';
  paint: number;
  wheel: number;
  lights: boolean;
  tier: Tier;
  unsupported: boolean;
  lost: boolean;
  atEnd: boolean;
}

let state: AppState = {
  progress: 0, ready: false, started: false, chapter: 0, menu: false, form: false, mode: 'film', view: 'exterior',
  paint: 0, wheel: 0, lights: true, tier: 'high', unsupported: false, lost: false, atEnd: false,
};
const subs = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<AppState>) {
  let changed = false;
  for (const k in patch) if (!Object.is(state[k as keyof AppState], patch[k as keyof AppState])) changed = true;
  if (!changed) return;
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => void subs.delete(f); };
export const useStore = <T,>(sel: (s: AppState) => T) => useSyncExternalStore(subscribe, () => sel(state));
