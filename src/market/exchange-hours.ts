// Exchange hours the plugin keeps as a local file, for the days the fetched calendars do not cover:
// CME Globex equity index futures (NQ, ES) and NYSE stock holidays. Times are US Eastern. A day
// inside `covers` that is not listed trades its regular hours; a day outside `covers` is estimated.
// Update by hand from the sources in `basis` when the exchanges publish the next year; nothing here
// is fetched.

/** CME: a trade date that does not trade at all, or one that halts early (`halt`, ET). `confirmed` false: the sources disagree or the exchange sets it later. */
export type CmeDay = { closed: true; note: string; confirmed: boolean } | { closed: false; halt: string; note: string; confirmed: boolean }
/** NYSE: closed, or an early `close` (ET). */
export type NyseDay = { closed: true; note: string } | { closed: false; close: string; note: string }

export type HoursTable<T> = { covers: { from: string; to: string }; basis: string; checked: string; days: Record<string, T> }

/** Regular CME Globex equity index session: Sunday–Friday 17:00–16:00 CT (18:00–17:00 ET), daily halt 16:00–17:00 CT. */
export const CME_EQUITY: HoursTable<CmeDay> = {
  covers: { from: '2026-12-01', to: '2027-12-31' },
  basis:
    'CME Group Holiday and Trading Hours（cmegroup.com/trading-hours.html，2027 元旦页）；其余日期为第三方整理的 CME 假日时段（crosstrade.io「CME Trading Hours 2027」、marketframework.com「CME Holiday Schedule 2026-2027」），2026-12-12 核对。耶稣受难日 CME 每年另行公布，未确认。',
  checked: '2026-12-12',
  days: {
    '2026-12-24': { closed: false, halt: '13:15', note: '圣诞前提前收市', confirmed: true },
    '2026-12-25': { closed: true, note: '圣诞节', confirmed: true },
    '2027-01-01': { closed: true, note: '元旦', confirmed: true },
    '2027-01-18': { closed: false, halt: '13:00', note: '马丁·路德·金纪念日，提前收市', confirmed: true },
    '2027-02-15': { closed: false, halt: '13:00', note: '总统日，提前收市', confirmed: true },
    '2027-03-26': { closed: true, note: '耶稣受难日（CME 当年另行公布，未确认）', confirmed: false },
    '2027-05-31': { closed: false, halt: '13:00', note: '阵亡将士纪念日，提前收市', confirmed: true },
    '2027-06-18': { closed: false, halt: '13:00', note: '六月节（补休），提前收市', confirmed: true },
    '2027-07-05': { closed: false, halt: '13:00', note: '独立日（补休），提前收市', confirmed: true },
    '2027-09-06': { closed: false, halt: '13:00', note: '劳动节，提前收市', confirmed: true },
    '2027-11-25': { closed: false, halt: '13:00', note: '感恩节，提前收市', confirmed: true },
    '2027-11-26': { closed: false, halt: '13:15', note: '感恩节次日提前收市', confirmed: true },
    '2027-12-24': { closed: true, note: '圣诞节（补休）', confirmed: true }
  }
}

/** NYSE regular session 09:30–16:00 ET. */
export const NYSE: HoursTable<NyseDay> = {
  covers: { from: '2026-12-01', to: '2027-12-31' },
  basis: 'NYSE 公布的 2026、2027 年休市和提前收市日（经第三方汇总核对：stockmarkethours.org「NYSE Holidays 2027」、lynxtrades.com「NYSE holidays and hours for 2026 and 2027」），2026-12-12 核对。',
  checked: '2026-12-12',
  days: {
    '2026-12-24': { closed: false, close: '13:00', note: '圣诞前提前收市' },
    '2026-12-25': { closed: true, note: '圣诞节' },
    '2027-01-01': { closed: true, note: '元旦' },
    '2027-01-18': { closed: true, note: '马丁·路德·金纪念日' },
    '2027-02-15': { closed: true, note: '总统日' },
    '2027-03-26': { closed: true, note: '耶稣受难日' },
    '2027-05-31': { closed: true, note: '阵亡将士纪念日' },
    '2027-06-18': { closed: true, note: '六月节（补休）' },
    '2027-07-05': { closed: true, note: '独立日（补休）' },
    '2027-09-06': { closed: true, note: '劳动节' },
    '2027-11-25': { closed: true, note: '感恩节' },
    '2027-11-26': { closed: false, close: '13:00', note: '感恩节次日提前收市' },
    '2027-12-24': { closed: true, note: '圣诞节（补休）' }
  }
}

export const covered = (t: HoursTable<unknown>, day: string) => t.covers.from <= day && day <= t.covers.to
