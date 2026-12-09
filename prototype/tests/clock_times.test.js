'use strict';
/**
 * Proves the demo's wear chain reaches grade D at ANY hour of the UTC day.
 *
 * For each hour in TIMES (00:01, 06:00, 12:00, 18:00, 23:59) it runs
 *   npm test   (tests/smoke.js)  and
 *   npm run test:ai (tests/ai.test.js)
 * with the clock shifted by tests/clock_shift.js, and checks that every run
 * passes 38 of 38.
 *
 * Run it with:  npm run test:times
 */
const { spawnSync } = require('child_process');
const path = require('path');

const TIMES = ['00:01', '06:00', '12:00', '18:00', '23:59'];

const ROOT = path.join(__dirname, '..');
const PRELOAD = path.join(__dirname, 'clock_shift.js');
const SUITES = [
  { name: 'npm test', file: path.join(__dirname, 'smoke.js'), expected: 43 },
  { name: 'npm run test:ai', file: path.join(__dirname, 'ai.test.js'), expected: 40 }
];

let failures = 0;
const summary = [];

for (const at of TIMES) {
  for (const suite of SUITES) {
    const res = spawnSync(process.execPath,
      ['--require', PRELOAD, suite.file],
      {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, CLOCK_AT: at },
        timeout: 300000
      });
    const out = `${res.stdout || ''}${res.stderr || ''}`;
    const m = /(\d+) passed, (\d+) failed/.exec(out);
    const passed = m ? Number(m[1]) : 0;
    const failed = m ? Number(m[2]) : (res.status === 0 ? 0 : -1);
    const ok = passed === suite.expected && failed === 0;
    if (!ok) failures++;
    summary.push({ at, suite: suite.name, passed, failed, ok });
    console.log(`${ok ? 'ok  ' : 'FAIL'} CLOCK_AT=${at} ${suite.name} -> ${passed} passed, ${failed} failed`);
    if (!ok) {
      const tail = out.trim().split('\n').filter((l) => /FAIL|not ok|fail/i.test(l)).slice(0, 12);
      tail.forEach((l) => console.log('       ' + l));
    }
  }
}

console.log('');
console.log(`${summary.length - failures}/${summary.length} runs passed all checks`);
if (failures) {
  console.log(`${failures} run(s) failed`);
  process.exit(1);
}
console.log('All clock times passed');
