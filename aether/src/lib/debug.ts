import { film, live } from '../film/state';
import { jumpTo as jump } from './scroll';
import { getState, setState } from './store';

/** Loaded only with ?debug. Used by the scripts in tests/. */
Object.assign(window, { __aether: { film, live, getState, setState, jump } });
