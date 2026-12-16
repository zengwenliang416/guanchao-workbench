import { assert, test } from 'orca/testing'
import { isStale, tradingDaysSince, zoneTimes } from './time'

const at = (iso: string) => new Date(iso)
const weekdays = (day: string) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())

test('counts trading days after the data day; stale after more than two', () => {
  const friday = '2026-12-04T16:30:00+08:00'
  assert.equal(tradingDaysSince(at(friday), at('2026-12-06T10:00:00+08:00'), weekdays), 0)
  assert.equal(tradingDaysSince(at(friday), at('2026-12-08T10:00:00+08:00'), weekdays), 2)
  assert.equal(isStale(friday, at('2026-12-08T23:00:00+08:00'), weekdays), false)
  assert.equal(isStale(friday, at('2026-12-09T09:00:00+08:00'), weekdays), true)
  assert.equal(isStale('2026-12-08', at('2026-12-08T20:00:00+08:00'), weekdays), false)
  assert.equal(isStale(null, at('2030-01-01T00:00:00Z'), weekdays), false)
})

test('a holiday is not a trading day', () => {
  const nationalDay = (day: string) => weekdays(day) && !(day >= '2026-10-01' && day <= '2026-10-08')
  assert.equal(isStale('2026-09-30T16:00:00+08:00', at('2026-10-09T10:00:00+08:00'), nationalDay), false)
  assert.equal(isStale('2026-09-30T16:00:00+08:00', at('2026-10-09T10:00:00+08:00'), weekdays), true)
})

test('shows US Eastern with daylight saving from the tz database', () => {
  assert.deepEqual(zoneTimes(at('2026-07-01T12:30:00Z')), { bjDay: '2026-07-01', bjTime: '20:30', etDay: '2026-07-01', etTime: '08:30', etZone: 'EDT' })
  assert.deepEqual(zoneTimes(at('2026-12-10T13:30:00Z')), { bjDay: '2026-12-10', bjTime: '21:30', etDay: '2026-12-10', etTime: '08:30', etZone: 'EST' })
  assert.equal(zoneTimes(at('2026-12-09T01:30:00Z')).etDay, '2026-12-08')
})
