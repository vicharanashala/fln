import assert from 'node:assert';
import { describe, it } from 'node:test';
import { parseOrderList, planOrder } from './trackOrder';

const tracks = ['Circles in real - life.', '9. Identify single object', 'Big and small', 'Odd one out', 'Circle the missing numbers', 'Inside / Outside/above /below', 'Extra track'].map((name, i) => ({ id: `t${i}`, name }));

describe('track order list', () => {
  it('splits numbered names, even when glued together', () => {
    assert.deepStrictEqual(parseOrderList('7. Big and small8.  Odd one out\n9. Identify single object'), ['Big and small', 'Odd one out', 'Identify single object']);
  });
  it('matches names loosely and puts unmentioned tracks last', () => {
    const plan = planOrder(tracks, '4. Circles in real - life. \n7. Big and small8.  Odd one out\n9. Identify single object\n27. Circle the missing number\n16. Inside / Outside/above /below\n99. Not a track');
    assert.deepStrictEqual(plan.ids, ['t0', 't2', 't3', 't1', 't4', 't5', 't6']);
    assert.deepStrictEqual(plan.unmatched, ['Not a track']);
    assert.deepStrictEqual(plan.unlisted, ['Extra track']);
  });
});
