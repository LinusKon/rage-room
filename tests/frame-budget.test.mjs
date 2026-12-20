import test from 'node:test';
import assert from 'node:assert/strict';
import { frameBudget } from '../src/render/frame-budget.js';

test('a stalled GPU coalesces frames, then accepts fresh work as soon as its oldest frame finishes', () => {
  let issued = 0, finished = 0;
  const gpu = frameBudget({
    TIMEOUT_EXPIRED: 1,
    fenceSync: () => ++issued,
    clientWaitSync(fence, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return fence <= finished ? 0 : this.TIMEOUT_EXPIRED;
    },
    deleteSync(fence) {
      assert.ok(fence <= finished);
    },
  });
  function present() {
    if (!gpu.available()) return false;
    gpu.submitted();
    return true;
  }
  assert.ok(present());
  assert.ok(present());
  for (let i = 0; i < 30; i++) assert.equal(present(), false);
  finished = 1;
  assert.ok(present());
  assert.equal(present(), false);
  for (let i = 0; i < 30; i++) {
    finished = issued;
    assert.ok(present());
  }
  finished = 0;
  gpu.lost();
  assert.ok(present());
  assert.ok(present(), 'a lost fence must not block the restored GPU');
});

test('a failed fence can recover, but repeated driver errors cannot freeze the room in place', () => {
  let lost = false, failures = 0, status = -1, next = 0;
  const retired = [];
  const budget = frameBudget({
    WAIT_FAILED: -1,
    TIMEOUT_EXPIRED: 1,
    isContextLost: () => lost,
    fenceSync: () => ++next,
    clientWaitSync: () => status,
    deleteSync: (fence) => retired.push(fence),
  }, () => failures++);
  function draw() {
    if (!budget.available()) return false;
    budget.submitted();
    return true;
  }
  assert.ok(draw() && draw() && draw());
  status = 0;
  assert.ok(draw());
  assert.deepEqual(retired, [1, 2]);
  status = -1;
  assert.ok(draw());
  assert.equal(failures, 0);
  assert.equal(draw(), false);
  assert.equal(failures, 1);
  budget.lost();
  assert.ok(draw() && draw());
  lost = true;
  assert.equal(draw(), false);
  assert.equal(failures, 1);
});

test('a driver refusing to allocate fences cannot leave the render queue unbounded', () => {
  let failures = 0;
  const budget = frameBudget({
    isContextLost: () => false,
    fenceSync: () => null,
  }, () => failures++);
  budget.submitted();
  assert.equal(failures, 0);
  budget.submitted();
  assert.equal(failures, 1);
});
