// Landing state machine for a rate change.
import { VERDICT } from './verifier.js';

export const STATE = {
  AWAITING: 'AWAITING_CHANGE', // baseline captured, change not seen yet
  LANDED: 'LANDED',
  PARTIAL: 'PARTIAL',
  NOT_LANDED: 'NOT_LANDED',
  DRIFTED: 'DRIFTED', // was landed, no longer is
  EXPIRED: 'EXPIRED', // window over
  CANCELLED: 'CANCELLED',
};

/** applied: someone has said the change is applied in the pricing system. */
export function nextState(prev, verdict, windowOver, applied = false) {
  if (windowOver) return STATE.EXPIRED;
  if (verdict === VERDICT.LANDED) return STATE.LANDED;
  if ((prev === STATE.LANDED || prev === STATE.DRIFTED) && verdict !== VERDICT.NO_DATA) return STATE.DRIFTED;
  if (verdict === VERDICT.PARTIAL) return STATE.PARTIAL;
  if (verdict === VERDICT.NOT_LANDED) return prev === STATE.AWAITING && !applied ? STATE.AWAITING : STATE.NOT_LANDED;
  return prev;
}
