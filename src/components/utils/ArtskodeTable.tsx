import { useState } from 'react'
import { BodyShort, Button, CopyButton, Detail, HStack, ReadMore, Table, Tag, VStack } from '@navikt/ds-react'
import { Cost } from '../../types/types'
import { ARTSKODE_INFO } from './mapCost'

const RUN_TYPE: Record<number, string> = {
    1: 'Ordinær kjøring',
    2: 'Lønnsendring',
    3: 'Feilutregning/feil i Vaktor',
    4: 'Sekundærkjøring',
}

const kr = (n: number) => n.toLocaleString('no-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = (n: number, format: (n: number) => string) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${format(Math.abs(n))}`
const toneColor = (n: number) => (n < 0 ? 'var(--ax-text-danger)' : n > 0 ? 'var(--ax-text-success)' : 'var(--ax-text-neutral-subtle)')

export const sortCosts = (costs: Cost[]) => [...(costs ?? [])].sort((a, b) => Number(a.order_id) - Number(b.order_id))

const byType = (cost?: Cost) =>
    new Map((cost?.artskoder ?? []).map((a) => [String(a.type), { hours: Number(a.hours) || 0, sum: Number(a.sum) || 0 }]))

const ArtskodeTable = ({ costs }: { costs: Cost[] }) => {
    const [showAll, setShowAll] = useState(false)
    const runs = sortCosts(costs)
    if (runs.length === 0) return <BodyShort size="small">Ingen beregning foreligger.</BodyShort>

    const latest = runs[runs.length - 1]
    const previous = runs.length > 1 ? runs[runs.length - 2] : undefined
    const latestMap = byType(latest)
    const previousMap = byType(previous)

    const knownCodes = ARTSKODE_INFO.map((a) => a.kode)
    const extraCodes = Array.from(new Set([...latestMap.keys(), ...previousMap.keys()])).filter((c) => !knownCodes.includes(c))
    const codes = [...knownCodes, ...extraCodes.sort()]
    const rows = codes.map((code) => {
        const info = ARTSKODE_INFO.find((a) => a.kode === code)
        const now = latestMap.get(code) ?? { hours: 0, sum: 0 }
        const before = previousMap.get(code) ?? { hours: 0, sum: 0 }
        return { code, info, now, dHours: now.hours - before.hours, dSum: now.sum - before.sum }
    })
    const isEmpty = (r: (typeof rows)[number]) => r.now.hours === 0 && r.now.sum === 0 && r.dSum === 0 && r.dHours === 0
    const visibleRows = showAll ? rows : rows.filter((r) => !isEmpty(r))
    const hiddenCount = rows.length - visibleRows.length
    const totalHours = rows.reduce((s, r) => s + r.now.hours, 0)
    const totalSum = Number(latest.total_cost) || 0
    const totalDiff = previous ? totalSum - (Number(previous.total_cost) || 0) : 0

    return (
        <VStack gap="space-12">
            <Table size="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                <Table.Header>
                    <Table.Row>
                        <Table.HeaderCell scope="col">Kode</Table.HeaderCell>
                        <Table.HeaderCell scope="col">Navn</Table.HeaderCell>
                        <Table.HeaderCell scope="col" align="right">
                            Timer
                        </Table.HeaderCell>
                        <Table.HeaderCell scope="col" align="right">
                            Beløp
                        </Table.HeaderCell>
                        {previous && (
                            <Table.HeaderCell scope="col" align="right">
                                Endring
                            </Table.HeaderCell>
                        )}
                    </Table.Row>
                </Table.Header>
                <Table.Body>
                    {visibleRows.map((r) => {
                        const empty = isEmpty(r)
                        return (
                            <Table.Row key={r.code} style={{ opacity: empty ? 0.45 : 1 }}>
                                <Table.DataCell>
                                    <b>{r.code}</b>
                                </Table.DataCell>
                                <Table.DataCell title={r.info?.tidsrom}>{r.info?.navn ?? '–'}</Table.DataCell>
                                <Table.DataCell align="right">{r.now.hours}</Table.DataCell>
                                <Table.DataCell align="right">{kr(r.now.sum)}</Table.DataCell>
                                {previous && (
                                    <Table.DataCell align="right">
                                        {r.dSum !== 0 && <div style={{ color: toneColor(r.dSum) }}>{signed(r.dSum, kr)} kr</div>}
                                        {r.dHours !== 0 && <Detail style={{ color: toneColor(r.dHours) }}>{signed(r.dHours, String)} t</Detail>}
                                    </Table.DataCell>
                                )}
                            </Table.Row>
                        )
                    })}
                    <Table.Row>
                        <Table.DataCell colSpan={2}>
                            <b>Sum</b>
                        </Table.DataCell>
                        <Table.DataCell align="right">
                            <b>{totalHours}</b>
                        </Table.DataCell>
                        <Table.DataCell align="right">
                            <b>{kr(totalSum)}</b>
                        </Table.DataCell>
                        {previous && (
                            <Table.DataCell align="right">
                                <b style={{ color: toneColor(totalDiff) }}>{signed(totalDiff, kr)} kr</b>
                            </Table.DataCell>
                        )}
                    </Table.Row>
                </Table.Body>
            </Table>
            {(hiddenCount > 0 || showAll) && (
                <Button
                    size="xsmall"
                    variant="tertiary"
                    data-color="neutral"
                    onClick={() => setShowAll((v) => !v)}
                    style={{ alignSelf: 'flex-start' }}
                >
                    {showAll ? 'Skjul koder uten timer' : `Vis alle koder (${hiddenCount} uten timer)`}
                </Button>
            )}

            <VStack gap="space-4" as="ol" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                <Detail weight="semibold" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                    Beregninger ({runs.length})
                </Detail>
                {runs
                    .map((run, i) => ({ run, i, diff: i > 0 ? (Number(run.total_cost) || 0) - (Number(runs[i - 1].total_cost) || 0) : null }))
                    .reverse()
                    .map(({ run, i, diff }) => (
                        <VStack as="li" key={run.id} gap="space-2">
                            <HStack gap="space-8" align="center" wrap>
                                <Tag size="xsmall" variant={i === runs.length - 1 ? 'strong' : 'outline'} data-color="neutral">
                                    {i === runs.length - 1 ? 'Siste' : `#${i + 1}`}
                                </Tag>
                                <BodyShort size="small">{RUN_TYPE[Number(run.type_id)] ?? 'Ukjent kjøring'}</BodyShort>
                                <BodyShort size="small" weight="semibold">
                                    {kr(Number(run.total_cost) || 0)} kr
                                </BodyShort>
                                {diff !== null && diff !== 0 && (
                                    <BodyShort size="small" style={{ color: toneColor(diff) }}>
                                        {signed(diff, kr)}
                                    </BodyShort>
                                )}
                                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Koststed {run.koststed || 'ukjent'}</Detail>
                                <CopyButton size="xsmall" copyText={run.id} text="Kopier ID" activeText="Kopiert" title={run.id} />
                            </HStack>
                            <ReadMore size="small" header="Vis artskoder">
                                <HStack as="dl" gap="space-4 space-16" wrap style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
                                    {[...(run.artskoder ?? [])]
                                        .sort((a, b) => Number(a.type) - Number(b.type))
                                        .map((a) => (
                                            <HStack key={a.type} gap="space-4" wrap={false}>
                                                <Detail as="dt" weight="semibold">
                                                    {a.type}
                                                </Detail>
                                                <Detail as="dd" style={{ margin: 0 }}>
                                                    {Number(a.hours) || 0} t · {kr(Number(a.sum) || 0)} kr
                                                </Detail>
                                            </HStack>
                                        ))}
                                </HStack>
                            </ReadMore>
                        </VStack>
                    ))}
            </VStack>
        </VStack>
    )
}

export default ArtskodeTable
