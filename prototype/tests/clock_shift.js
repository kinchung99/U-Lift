'use strict';
/**
 * Clock-shift preload for the demo tests.
 *
 * Usage:  CLOCK_AT=12:00 node --require ./tests/clock_shift.js tests/smoke.js
 *
 * It replaces the global Date with a subclass whose no-argument constructor and
 * Date.now() are shifted by a fixed offset, so the whole run happens as if the
 * wall clock were at CLOCK_AT (UTC, today).  This proves the demo's wear chain
 * reaches grade D at any hour of the day, not just in the early UTC morning.
 *
 * CLOCK_AT is "HH:MM" in UTC.  The offset is computed from today's date at
 * CLOCK_AT in UTC, minus the real now, so "now" lands on CLOCK_AT today.
 * With no CLOCK_AT the preload does nothing (the tests run at the real time).
 */
const RealDate = global.Date;

// "HH:MM" -> minutes since midnight; null when unset/invalid.
function parseClockAt(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

const target = parseClockAt(process.env.CLOCK_AT);

if (target != null) {
  const now = new RealDate();
  // Today's date at CLOCK_AT, in UTC.
  const targetDate = new RealDate(Date.UTC(
    now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
    Math.floor(target / 60), target % 60, 0, 0
  ));
  const offsetMs = targetDate.getTime() - now.getTime();

  class ShiftedDate extends RealDate {
    constructor(...args) {
      // No argument (or undefined): the shifted "now".  With arguments: as-is,
      // so parsing and date maths keep working normally.
      if (args.length === 0) {
        super(RealDate.now() + offsetMs);
      } else {
        super(...args);
      }
    }

    static now() {
      return RealDate.now() + offsetMs;
    }
  }

  global.Date = ShiftedDate;
  process.env.ULIFT_CLOCK_SHIFTED_AT = new ShiftedDate().toISOString();
  console.log(`[clock_shift] clock shifted ${offsetMs >= 0 ? '+' : ''}${offsetMs} ms` +
    ` -> ${new ShiftedDate().toISOString()} (CLOCK_AT=${process.env.CLOCK_AT} UTC)`);
}
