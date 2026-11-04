import assert from 'node:assert/strict';
import { test } from 'node:test';
import card, { dryerCycle } from './tumble-dryer-card.mjs';

const statesFor = (overrides = {}) => Object.fromEntries(Object.entries({
  'sensor.tumble_dryer': 'in_use',
  'sensor.tumble_dryer_elapsed_time': '20',
  'sensor.tumble_dryer_remaining_time': '92',
  'sensor.tumble_dryer_programme': 'cottons_eco',
  'sensor.tumble_dryer_programme_phase': 'drying',
  'sensor.tumble_dryer_start': '2026-11-04T17:24:00+00:00',
  'sensor.tumble_dryer_finish': '2026-11-04T19:16:00+00:00',
  'sensor.tumble_dryer_start_in': '0',
  'binary_sensor.tumble_dryer_problem': 'off',
  ...overrides,
}).map(([entityId, state]) => [entityId, { state }]));
const formatTime = (date) => new Date(date).toISOString().slice(11, 16);
const cycle = (overrides) => dryerCycle(statesFor(overrides), formatTime);

test('calculates estimated progress from elapsed and remaining minutes', () => {
  const result = cycle();
  assert.equal(result.percent, 18);
  assert.equal(result.status, 'Running');
  assert.match(result.summary, /1h 32m/);
  assert.match(result.summary, /Cottons Eco/);
  assert.match(result.progress, /role="progressbar"/);
  assert.match(result.progress, /aria-valuenow="18"/);
  assert.match(result.timing, /17:24/);
  assert.match(result.timing, /19:16/);
});

test('tracks revised dryer estimates rather than a fixed original duration', () => {
  assert.equal(cycle({ 'sensor.tumble_dryer_remaining_time': '40' }).percent, 33);
  assert.equal(cycle({ 'sensor.tumble_dryer_remaining_time': '180' }).percent, 10);
});

test('does not invent progress when either duration is invalid', () => {
  for (const value of ['unknown', 'unavailable', '', '-1', 'Infinity', 'not a number']) {
    for (const entity of ['sensor.tumble_dryer_remaining_time', 'sensor.tumble_dryer_elapsed_time']) {
      const result = cycle({ [entity]: value });
      assert.equal(result.percent, null);
      assert.doesNotMatch(result.progress, /aria-valuenow/);
      assert.doesNotMatch(JSON.stringify(result), /NaN|Infinity/);
    }
  }
});

test('zero elapsed time is valid, but zero total duration is not', () => {
  assert.equal(cycle({ 'sensor.tumble_dryer_elapsed_time': '0' }).percent, 0);
  assert.equal(cycle({
    'sensor.tumble_dryer_elapsed_time': '0',
    'sensor.tumble_dryer_remaining_time': '0',
  }).percent, null);
});

test('an active cycle with zero remaining time is finishing, not finished', () => {
  const result = cycle({ 'sensor.tumble_dryer_remaining_time': '0' });
  assert.equal(result.percent, 99);
  assert.match(result.summary, /Finishing/);
  assert.doesNotMatch(result.summary, /Ready to unload/);
});

test('paused progress uses reported durations and suppresses a stale finish estimate', () => {
  const result = cycle({ 'sensor.tumble_dryer': 'pause' });
  assert.equal(result.status, 'Paused');
  assert.equal(result.percent, 18);
  assert.match(result.timing, /On hold/);
  assert.doesNotMatch(result.timing, /19:16/);
});

test('completion and anti-crease explicitly show a completed cycle', () => {
  for (const overrides of [
    { 'sensor.tumble_dryer': 'program_ended' },
    { 'sensor.tumble_dryer_programme_phase': 'anti_crease' },
    { 'sensor.tumble_dryer_programme_phase': 'finished' },
  ]) {
    const result = cycle(overrides);
    assert.equal(result.percent, 100);
    assert.match(result.summary, /Ready to unload/);
    assert.match(result.progress, /aria-valuenow="100"/);
    assert.doesNotMatch(result.timing, /Estimated finish/);
  }
});

test('idle and off states hide stale programme, progress, and timestamps', () => {
  for (const state of ['idle', 'off', 'on']) {
    const result = cycle({ 'sensor.tumble_dryer': state, 'sensor.tumble_dryer_programme_phase': 'finished' });
    assert.equal(result.percent, null);
    assert.match(result.summary, /Ready for a load/);
    assert.doesNotMatch(result.summary + result.timing, /Cottons Eco|17:24|19:16/);
  }
});

test('unavailable or missing entities render safely', () => {
  for (const state of ['unavailable', 'unknown', 'not_connected']) {
    const result = cycle({ 'sensor.tumble_dryer': state });
    assert.equal(result.status, 'Offline');
    assert.equal(result.percent, null);
    assert.doesNotMatch(result.timing, /17:24|19:16/);
  }
  assert.equal(dryerCycle({}, formatTime).status, 'Offline');
});

test('faults and interrupted programmes are not presented as running or complete', () => {
  for (const overrides of [
    { 'sensor.tumble_dryer': 'failure' },
    { 'sensor.tumble_dryer': 'program_interrupted' },
    { 'binary_sensor.tumble_dryer_problem': 'on' },
    { 'sensor.tumble_dryer': 'off', 'binary_sensor.tumble_dryer_problem': 'on' },
  ]) {
    const result = cycle(overrides);
    assert.equal(result.percent, null);
    assert.match(result.accent, /--error-color/);
    assert.doesNotMatch(result.progress, /aria-valuenow/);
    assert.doesNotMatch(result.timing, /19:16/);
  }
});

test('scheduled start uses hours and does not show previous cycle progress', () => {
  const result = cycle({ 'sensor.tumble_dryer': 'waiting_to_start', 'sensor.tumble_dryer_start_in': '1.5' });
  assert.equal(result.status, 'Scheduled');
  assert.equal(result.percent, null);
  assert.match(result.summary, /1h 30m/);
  assert.doesNotMatch(result.timing, /17:24|19:16/);
});

test('invalid timestamps do not throw or leak invalid dates', () => {
  const result = cycle({ 'sensor.tumble_dryer_start': 'unknown', 'sensor.tumble_dryer_finish': 'unavailable' });
  assert.doesNotMatch(result.timing, /Invalid Date|NaN/);
  assert.match(result.timing, /Not available/);
});

test('escapes entity-provided text before inserting HTML', () => {
  const result = cycle({ 'sensor.tumble_dryer_programme': '<img src=x onerror=alert(1)>' });
  assert.doesNotMatch(result.summary, /<img/i);
  assert.match(result.summary, /&lt;img/i);
});

test('serialized button-card templates run without module-scope dependencies', () => {
  const states = statesFor();
  const helpers = { formatTime };
  const evaluate = (template, variables = {}) => new Function('states', 'helpers', 'variables', template.slice(3, -3))(states, helpers, variables);
  const variables = { cycle: evaluate(card.variables.cycle) };
  assert.equal(variables.cycle.percent, 18);
  for (const template of Object.values(card.custom_fields)) {
    assert.equal(typeof evaluate(template, variables), 'string');
  }
});

test('card actions only open more-info and configuration has no service calls', () => {
  assert.equal(card.entity, 'sensor.tumble_dryer');
  assert.equal(card.tap_action.action, 'more-info');
  assert.equal(card.hold_action.action, 'none');
  assert.equal(card.double_tap_action.action, 'none');
  assert.doesNotMatch(JSON.stringify(card), /call-service|perform-action|toggle/);
});
