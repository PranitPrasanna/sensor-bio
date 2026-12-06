import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReading, validateReading } from '../src/health.mjs';

test('oxygen alerts escalate correctly at clinical boundaries', () => {
  for (const [value, severity] of [[100,'routine'],[95,'routine'],[94,'attention'],[93,'attention'],[92,'attention'],[89,'attention'],[88,'urgent'],[50,'urgent']]) {
    const result = evaluateReading({ metric:'oxygen', value });
    assert.equal(result.severity, severity, `SpO₂ ${value}`);
    if (value <= 88) assert.match(result.steps[0], /immediate medical attention/i);
    else if (value <= 92) assert.match(result.steps[0], /provider promptly/i);
  }
});

test('heart alerts account for resting versus active context', () => {
  for (const [value, severity] of [[59,'attention'],[60,'routine'],[100,'routine'],[101,'attention']]) {
    assert.equal(evaluateReading({ metric:'heart', value, context:'resting' }).severity, severity);
  }
  assert.equal(evaluateReading({ metric:'heart', value:140, context:'active' }).severity, 'routine');
  assert.match(evaluateReading({ metric:'heart', value:55 }).steps[1], /trained athletes/);
});

test('concerning symptoms override otherwise typical or active readings', () => {
  for (const input of [{metric:'heart',value:72},{metric:'heart',value:140,context:'active'},{metric:'oxygen',value:98}]) {
    const result = evaluateReading({...input, symptoms:true});
    assert.equal(result.severity, 'urgent');
    assert.match(result.steps[0], /emergency number/);
  }
});

test('invalid and empty input cannot create a reassuring reading', () => {
  for (const value of ['', ' ', NaN, Infinity, -1, 251, 'abc']) {
    assert.throws(() => validateReading({metric:'heart',value}));
  }
  assert.throws(() => validateReading({metric:'oxygen',value:101}));
  assert.throws(() => validateReading({metric:'unknown',value:72}));
  assert.equal(validateReading({metric:'heart',value:'72'}).value,72);
});
