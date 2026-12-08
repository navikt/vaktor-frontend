import { useEffect, useMemo, useState } from 'react'
import {
    Alert,
    BodyShort,
    Box,
    Button,
    Chips,
    DatePicker,
    Detail,
    Heading,
    HStack,
    Modal,
    Radio,
    RadioGroup,
    Select,
    UNSAFE_Combobox,
    useDatepicker,
    VStack,
} from '@navikt/ds-react'
import moment from 'moment'
import { Schedules, User } from '../../types/types'
import { Interval, subtractIntervals } from '../../utils/bytter'
import { ChangeModel, formatHours } from '../utils/VaktChanges'
import ShiftBar from './ShiftBar'

type Action = 'bytte' | 'bistand' | 'replace'
type Preset = 'hele' | 'resten' | 'idag' | 'helg' | 'egen'

/** Speiler MIN_REMAINING_TIME i backend (vaktor-plan): et bytte må la opprinnelig vakthaver beholde minst én time. */
const MIN_REMAINING_SEC = 3600

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const fmt = (ts: number) => moment(ts * 1000).format('ddd D. MMM HH:mm')
const sum = (intervals: Interval[]) => intervals.reduce((acc, [s, e]) => acc + (e - s), 0)
const clip = (s: number, e: number, vs: number, ve: number): Interval | null => {
    const a = Math.max(s, vs)
    const b = Math.min(e, ve)
    return b > a ? [a, b] : null
}
const atHour = (date: Date, hour: number) => moment(date).startOf('day').hour(hour).unix()

const ACTIONS: { value: Action; label: string; description: string }[] = [
    {
        value: 'bytte',
        label: 'Bytte deler av vakta',
        description: 'Den som tar over, får betalt for sin del. Vakthaver får betalt for resten.',
    },
    {
        value: 'bistand',
        label: 'Bistand',
        description: 'Noen hjelper vakthaver, for eksempel ved sykdom. Begge får betalt for perioden.',
    },
    {
        value: 'replace',
        label: 'Overta hele vakta',
        description: 'Hele vakta flyttes til en annen. Skal ikke brukes ved sykdom.',
    },
]

type Props = {
    vakt: Schedules
    model: ChangeModel
    bytter: Schedules[]
    ownerColor: string
    onClose: () => void
    onSaved: () => void
    now: number
    colorFor: (userId: string) => string
}

const ChangeShiftModal = ({ vakt, model, bytter, ownerColor, onClose, onSaved, now, colorFor }: Props) => {
    const vs = vakt.start_timestamp
    const ve = vakt.end_timestamp

    const [members, setMembers] = useState<User[] | null>(null)
    const [action, setAction] = useState<Action | ''>('')
    const [personId, setPersonId] = useState('')
    const [preset, setPreset] = useState<Preset | null>(null)
    const [fromHour, setFromHour] = useState(moment(vs * 1000).hour())
    const [toHour, setToHour] = useState(moment(ve * 1000).hour())
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const from = useDatepicker({ fromDate: new Date(vs * 1000), toDate: new Date(ve * 1000), defaultSelected: new Date(vs * 1000) })
    const to = useDatepicker({ fromDate: new Date(vs * 1000), toDate: new Date(ve * 1000), defaultSelected: new Date(ve * 1000) })

    useEffect(() => {
        let active = true
        fetch(`/api/get_my_groupmembers?group_id=${vakt.group_id}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((data: User[]) => active && setMembers(Array.isArray(data) ? data : []))
            .catch(() => active && setMembers([]))
        return () => {
            active = false
        }
    }, [vakt.group_id])

    const presets = useMemo(() => {
        const list: { value: Preset; label: string; range: Interval | null }[] = [{ value: 'hele', label: 'Hele vakta', range: [vs, ve] }]
        if (now > vs && now < ve) {
            const next = moment().add(1, 'hour').startOf('hour').unix()
            list.push({ value: 'resten', label: 'Resten fra nå', range: clip(next, ve, vs, ve) })
        }
        const today = moment().startOf('day')
        list.push({ value: 'idag', label: 'I dag', range: clip(today.unix(), today.clone().add(1, 'day').unix(), vs, ve) })
        const sat = moment(vs * 1000).startOf('day')
        while (sat.day() !== 6) sat.add(1, 'day')
        list.push({ value: 'helg', label: 'Helgen (lør–søn)', range: clip(sat.unix(), sat.clone().add(2, 'day').unix(), vs, ve) })
        return list.filter((p) => p.range !== null)
    }, [vs, ve, now])

    const customRange: Interval | null =
        from.selectedDay && to.selectedDay ? [atHour(from.selectedDay, fromHour), atHour(to.selectedDay, toHour)] : null
    const range: Interval | null =
        action === 'replace' ? [vs, ve] : preset === 'egen' ? customRange : (presets.find((p) => p.value === preset)?.range ?? null)

    const coversAll = !!range && range[0] <= vs && range[1] >= ve
    const effectiveAction: Action | '' = action === 'bytte' && coversAll ? 'replace' : action
    const person = members?.find((m) => m.id === personId)
    const options = (members ?? [])
        .filter((m) => m.id.toUpperCase() !== vakt.user_id.toUpperCase())
        .map((m) => ({ label: m.name, value: m.id }))
        .sort((a, b) => a.label.localeCompare(b.label))

    const rangeError = !range
        ? 'Velg et tidsrom.'
        : range[0] >= range[1]
          ? 'Slutt må være etter start.'
          : range[0] < vs || range[1] > ve
            ? `Tidsrommet må ligge innenfor vakta (${fmt(vs)} – ${fmt(ve)}).`
            : null

    const overlapping = range && effectiveAction === 'bytte' ? model.bytter.filter((b) => b.start < range[1] && range[0] < b.end) : []

    const remainingAfter = range && effectiveAction === 'bytte' ? model.remaining.flatMap((r) => subtractIntervals(r, [range])) : model.remaining
    const tooLittleLeft = effectiveAction === 'bytte' && overlapping.length === 0 && sum(remainingAfter) < MIN_REMAINING_SEC

    // Ved «Overta hele vakta» beholder backend eksisterende bytter. Bytter som den nye vakthaveren
    // allerede har, blir da en del av egen vakt og regnes ikke lenger som bytte.
    const isPerson = (userId?: string) => !!personId && userId?.toUpperCase() === personId.toUpperCase()
    const absorbed = model.bytter.filter((b) => isPerson(bytter.find((s) => s.id === b.id)?.user_id))
    const keptBytter = model.bytter.filter((b) => !absorbed.includes(b))
    const replaceRemaining = subtractIntervals(
        [vs, ve],
        keptBytter.map((b): Interval => [b.start, b.end])
    )
    const replacePreview: ChangeModel = {
        ...model,
        bytter: keptBytter,
        remaining: replaceRemaining,
        remainingSec: sum(replaceRemaining),
        hasChanges: keptBytter.length + model.bistand.length + model.overlaps.length > 0,
    }

    const preview: ChangeModel | null =
        range && !rangeError && overlapping.length === 0 && effectiveAction && person
            ? effectiveAction === 'replace'
                ? replacePreview
                : effectiveAction === 'bytte'
                  ? {
                        ...model,
                        remaining: remainingAfter,
                        remainingSec: sum(remainingAfter),
                        bytter: [...model.bytter, { id: 'ny', start: range[0], end: range[1], label: person.name }].sort((a, b) => a.start - b.start),
                        hasChanges: true,
                    }
                  : {
                        ...model,
                        bistand: [...model.bistand, { id: 'ny', start: range[0], end: range[1], label: person.name }],
                        hasChanges: true,
                    }
            : null

    const canSave = !!effectiveAction && !!person && !rangeError && overlapping.length === 0 && !tooLittleLeft && !saving

    const save = async () => {
        if (!canSave || !range) return
        setSaving(true)
        setError(null)
        try {
            const params = new URLSearchParams({
                schedule_id: vakt.id,
                action: effectiveAction,
                selectedVakthaver: personId,
                group_id: vakt.group_id,
                dateFrom: String(range[0]),
                dateTo: String(range[1]),
            })
            const response = await fetch(`/api/update_schedule?${params}`)
            const data = await response.json().catch(() => ({}))
            if (!response.ok) {
                setError(data.detail || data.message || 'Noe gikk galt ved lagring av endringen.')
                return
            }
            onSaved()
        } catch {
            setError('Kunne ikke koble til serveren. Prøv igjen senere.')
        } finally {
            setSaving(false)
        }
    }

    const stepHeading = (n: number, text: string) => (
        <Heading size="xsmall" level="3">
            <span style={{ color: 'var(--ax-text-neutral-subtle)' }}>{n}.</span> {text}
        </Heading>
    )

    return (
        <Modal
            open
            portal
            onClose={onClose}
            width="medium"
            header={{
                heading: `Endre vakt for ${vakt.user.name}`,
                label: `${fmt(vs)} – ${fmt(ve)}`,
                size: 'small',
            }}
        >
            <Modal.Body>
                <VStack gap="space-24">
                    <VStack gap="space-8">
                        {stepHeading(1, 'Hva skal gjøres?')}
                        <RadioGroup legend="Type endring" hideLegend value={action} onChange={(v: Action) => setAction(v)}>
                            {ACTIONS.map((a) => (
                                <Radio key={a.value} value={a.value} description={a.description}>
                                    {a.label}
                                </Radio>
                            ))}
                        </RadioGroup>
                    </VStack>

                    {action && (
                        <VStack gap="space-8">
                            {stepHeading(2, action === 'bistand' ? 'Hvem bistår?' : 'Hvem tar over?')}
                            <div style={{ maxWidth: 360 }}>
                                <UNSAFE_Combobox
                                    label="Person"
                                    hideLabel
                                    size="small"
                                    isLoading={members === null}
                                    options={options}
                                    selectedOptions={options.filter((o) => o.value === personId)}
                                    onToggleSelected={(value, isSelected) => setPersonId(isSelected ? value : '')}
                                    shouldAutocomplete
                                />
                            </div>
                        </VStack>
                    )}

                    {action && action !== 'replace' && (
                        <VStack gap="space-8">
                            {stepHeading(3, 'Når?')}
                            <Chips size="small">
                                {presets.map((p) => (
                                    <Chips.Toggle key={p.value} selected={preset === p.value} checkmark={false} onClick={() => setPreset(p.value)}>
                                        {p.label}
                                    </Chips.Toggle>
                                ))}
                                <Chips.Toggle selected={preset === 'egen'} checkmark={false} onClick={() => setPreset('egen')}>
                                    Velg selv
                                </Chips.Toggle>
                            </Chips>
                            {preset === 'egen' ? (
                                <HStack gap="space-16" wrap>
                                    {(
                                        [
                                            ['Fra', from, fromHour, setFromHour],
                                            ['Til', to, toHour, setToHour],
                                        ] as const
                                    ).map(([label, picker, hour, setHour]) => (
                                        <HStack key={label} gap="space-8" align="end" wrap={false}>
                                            <DatePicker {...picker.datepickerProps} showWeekNumber>
                                                <DatePicker.Input {...picker.inputProps} label={label} size="small" />
                                            </DatePicker>
                                            <Select
                                                label={`${label} klokken`}
                                                size="small"
                                                value={hour}
                                                onChange={(e) => setHour(Number(e.target.value))}
                                            >
                                                {HOURS.map((h) => (
                                                    <option key={h} value={h}>
                                                        {String(h).padStart(2, '0')}:00
                                                    </option>
                                                ))}
                                            </Select>
                                        </HStack>
                                    ))}
                                </HStack>
                            ) : (
                                range && (
                                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                        {fmt(range[0])} – {fmt(range[1])} ({formatHours(range[1] - range[0])})
                                    </Detail>
                                )
                            )}
                            {rangeError && preset === 'egen' && customRange && (
                                <Alert variant="error" size="small">
                                    {rangeError}
                                </Alert>
                            )}
                        </VStack>
                    )}

                    {action && (
                        <VStack gap="space-8">
                            {stepHeading(action === 'replace' ? 3 : 4, 'Slik blir det')}
                            <Box background="neutral-soft" borderRadius="8" padding="space-12">
                                <VStack gap="space-12">
                                    <VStack gap="space-4">
                                        <Detail weight="semibold">Nå</Detail>
                                        <ShiftBar model={model} ownerColor={ownerColor} ownerName={vakt.user.name} now={now} />
                                    </VStack>
                                    {preview && person && range ? (
                                        <VStack gap="space-4">
                                            <Detail weight="semibold">Etter endringen</Detail>
                                            <ShiftBar
                                                model={preview}
                                                ownerColor={effectiveAction === 'replace' ? colorFor(personId) : ownerColor}
                                                ownerName={effectiveAction === 'replace' ? person.name : vakt.user.name}
                                                now={now}
                                                spanColor={(id) => (id === 'ny' ? colorFor(personId) : undefined)}
                                            />
                                            <BodyShort size="small">
                                                {effectiveAction === 'replace'
                                                    ? [
                                                          keptBytter.length > 0
                                                              ? `${person.name} overtar vakta etter ${vakt.user.name} og får betalt for ${formatHours(replacePreview.remainingSec)}. Byttene som allerede er registrert, blir stående.`
                                                              : `${person.name} overtar hele vakta (${formatHours(ve - vs)}) og får betalt for den. ${vakt.user.name} får ikke betalt for denne vakta.`,
                                                          absorbed.length > 0 &&
                                                              `Byttet ${person.name} allerede har på vakta, blir en del av den egne vakta.`,
                                                      ]
                                                          .filter(Boolean)
                                                          .join(' ')
                                                    : effectiveAction === 'bytte'
                                                      ? `${person.name} tar ${formatHours(range[1] - range[0])} og får betalt for den delen. ${vakt.user.name} beholder ${formatHours(sum(remainingAfter))} av ${formatHours(ve - vs)}.`
                                                      : `${person.name} bistår i ${formatHours(range[1] - range[0])}. Både ${vakt.user.name} og ${person.name} får betalt for perioden.`}
                                            </BodyShort>
                                        </VStack>
                                    ) : (
                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                            Velg {!person ? 'person' : 'tidsrom'} for å se hvordan vakta blir.
                                        </Detail>
                                    )}
                                </VStack>
                            </Box>
                            {overlapping.length > 0 && !rangeError && (
                                <Alert variant="warning" size="small">
                                    Tidsrommet overlapper{' '}
                                    {overlapping.map((b) => `byttet til ${b.label} (${fmt(b.start)} – ${fmt(b.end)})`).join(' og ')}. Velg et annet
                                    tidsrom, eller slett byttet først.
                                </Alert>
                            )}
                            {action === 'bytte' && coversAll && (
                                <Alert variant="info" size="small">
                                    Byttet dekker hele vakta, så det registreres som «Overta hele vakta».
                                </Alert>
                            )}
                            {tooLittleLeft && !rangeError && (
                                <Alert variant="warning" size="small">
                                    <VStack gap="space-8" align="start">
                                        <span>
                                            Byttet gir {vakt.user.name} mindre enn én time igjen av vakta.{' '}
                                            {model.bytter.length > 0
                                                ? 'Kort ned byttet.'
                                                : `Kort ned byttet, eller la ${person?.name ?? 'personen'} overta hele vakta.`}
                                        </span>
                                        {model.bytter.length === 0 && (
                                            <Button size="xsmall" variant="secondary" onClick={() => setAction('replace')}>
                                                Overta hele vakta i stedet
                                            </Button>
                                        )}
                                    </VStack>
                                </Alert>
                            )}
                        </VStack>
                    )}

                    {error && (
                        <Alert variant="error" size="small" closeButton onClose={() => setError(null)}>
                            {error}
                        </Alert>
                    )}
                </VStack>
            </Modal.Body>
            <Modal.Footer>
                <Button onClick={save} loading={saving} disabled={!canSave}>
                    Lagre endring
                </Button>
                <Button variant="tertiary" onClick={onClose} disabled={saving}>
                    Avbryt
                </Button>
            </Modal.Footer>
        </Modal>
    )
}

export default ChangeShiftModal
