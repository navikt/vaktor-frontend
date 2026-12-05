import moment from 'moment'
import { getHolidayName } from './holidays'
import { Interval } from './bytter'

type Window = [number, number]
export type Coverage = { weekday: Window | null; weekend: Window | null }

const parseWindow = (type: string, key: string): Window | null => {
    const match = type.match(new RegExp(`${key}\\s*:?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*[-–]\\s*(\\d{1,2})(?::(\\d{2}))?`, 'i'))
    if (!match) return null
    return [Number(match[1]) * 60 + Number(match[2] ?? 0), Number(match[3]) * 60 + Number(match[4] ?? 0)]
}

export const parseCoverage = (type: string | undefined): Coverage | null => {
    if (!type || !/delvis dekning/i.test(type)) return null
    const weekday = parseWindow(type, 'hverdag')
    const weekend = parseWindow(type, 'helg')
    if (!weekday && !weekend) return null
    return { weekday, weekend }
}

export const formatCoverage = (coverage: Coverage) => {
    const fmt = ([s, e]: Window) => {
        const p = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''}`
        return `${p(s)}–${p(e)}`
    }
    return [coverage.weekday && `Hverdag ${fmt(coverage.weekday)}`, coverage.weekend && `helg ${fmt(coverage.weekend)}`].filter(Boolean).join(' · ')
}

const atLocalTime = (day: moment.Moment, minutes: number) =>
    minutes >= 24 * 60
        ? day.clone().add(1, 'day').startOf('day')
        : day
              .clone()
              .hour(Math.floor(minutes / 60))
              .minute(minutes % 60)
              .second(0)
              .millisecond(0)

export const coverageIntervals = (coverage: Coverage, startSec: number, endSec: number): Interval[] => {
    const result: Interval[] = []
    for (let day = moment.unix(startSec).startOf('day'); day.unix() < endSec; day = day.clone().add(1, 'day')) {
        const offDay = day.isoWeekday() >= 6 || !!getHolidayName(day.toDate())
        const window = offDay ? coverage.weekend : coverage.weekday
        if (!window) continue
        const s = Math.max(atLocalTime(day, window[0]).unix(), startSec)
        const e = Math.min(atLocalTime(day, window[1]).unix(), endSec)
        if (e > s) result.push([s, e])
    }
    return result
}
