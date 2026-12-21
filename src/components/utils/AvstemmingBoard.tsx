import { Dispatch, Fragment, ReactNode, SetStateAction, useMemo, useState } from 'react'
import moment from 'moment'
import { BodyShort, Box, Button, Detail, Heading, HGrid, HStack, Table, Tag, Tooltip, VStack } from '@navikt/ds-react'
import {
    CalendarIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    ExclamationmarkTriangleIcon,
    FirstAidKitIcon,
    LinkIcon,
    RecycleIcon,
    SidebarRightIcon,
    XMarkOctagonIcon,
} from '@navikt/aksel-icons'
import { OverlappingSchedule, Schedules } from '../../types/types'
import { buildBytteIndex, findVaktForBytte, isBytte } from '../../utils/bytter'
import { getZeroTimeReason, NO_TIME_STATUS } from '../../utils/zeroTime'
import { getCalculationErrors, getCostSummary, GroupBy, groupSchedules } from '../../utils/avstemming'
import StatusTag, { statusColor, statusLabel } from './StatusTag'
import VaktActionMenu from './VaktActionMenu'
import VaktDetailPanel, { PanelTab } from './VaktDetailPanel'
import { buildChangeModel, ChangeModel, formatHours } from './VaktChanges'
import { useMediaQuery } from '../../utils/useMediaQuery'

export type AdminActions = {
    setLoading: Dispatch<SetStateAction<boolean>>
    setResponse: (response: any) => void
    setResponseError: (error: string) => void
    setSchedule: (schedule: Schedules) => void
    setIsOpen: (isOpen: boolean) => void
    setIsAuditOpen: (isOpen: boolean) => void
    setIsLoading: (loading: boolean) => void
    update_schedule: (schedule: Schedules, setResponse: any, setResponseError: any) => Promise<void>
    delete_schedule: (scheduleId: string, setResponse: any, setResponseError: any) => Promise<void>
    showErrorModal: (message: string) => void
    isAdmin: boolean
}

type Props = {
    vaktliste: Schedules[]
    relationSchedules?: Schedules[]
    groupBy: GroupBy
    groupKeyFn?: (s: Schedules) => string
    renderGroupHeader?: (groupKey: string, schedules: Schedules[]) => ReactNode
    renderGroupTags?: (groupKey: string, schedules: Schedules[]) => ReactNode
    renderGroupActions?: (groupKey: string, schedules: Schedules[]) => ReactNode
    renderRowTags?: (vakt: Schedules) => ReactNode
    renderRowAction?: (vakt: Schedules) => ReactNode
    renderPanelActions?: (vakt: Schedules) => ReactNode
    isDarkMode: boolean
    loading: boolean
    admin?: AdminActions
    showCost?: boolean
    emptyState?: ReactNode
    highlightGroup?: (groupKey: string) => boolean
    isMutedGroup?: (groupKey: string, schedules: Schedules[]) => boolean
    isMutedRow?: (vakt: Schedules) => boolean
    costLabel?: string
    /** Skjul handlingskolonnen når radhandlinger bare finnes for vakter uten beregnet kostnad (vises da i kostnadskolonnen). */
    hideActionColumn?: boolean
    titleColumn?: { header: string; title: (vakt: Schedules) => ReactNode; subtitle: (vakt: Schedules) => ReactNode }
}

type Derived = {
    model: ChangeModel
    zeroTimeReason: string | null
    overlapping: OverlappingSchedule[]
    errorCount: number
    bytteFra?: Schedules
}

const kr = (n: number) => n.toLocaleString('no-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const shortDate = (ts: number) => moment(ts * 1000).format('DD.MM.YY HH:mm')

const AvstemmingBoard = ({
    vaktliste,
    relationSchedules,
    groupBy,
    groupKeyFn,
    renderGroupHeader,
    renderGroupTags,
    renderGroupActions,
    renderRowTags,
    renderRowAction,
    renderPanelActions,
    isDarkMode,
    loading,
    admin,
    showCost = true,
    emptyState,
    titleColumn,
    highlightGroup,
    isMutedGroup,
    isMutedRow,
    costLabel = 'Kostnad',
    hideActionColumn = false,
}: Props) => {
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [tab, setTab] = useState<PanelTab>('oversikt')
    const [expanded, setExpanded] = useState<Map<string, boolean>>(new Map())
    const sidePanel = useMediaQuery('(min-width: 1280px)')
    const showActionColumn = !!admin || !hideActionColumn
    const columnCount = 6 + (showCost ? 1 : 0) + (showActionColumn ? 1 : 0)

    const { derived, groupName, links } = useMemo(() => {
        const others = relationSchedules ?? vaktliste
        const index = buildBytteIndex(others)
        const names = new Map(others.map((s) => [s.group_id, s.group.name]))
        const nameOf = (id: string) => names.get(id) ?? id
        const map = new Map<string, Derived>()
        for (const v of vaktliste) {
            const overlapping = v.overlapping_schedules ?? []
            map.set(v.id, {
                model: buildChangeModel(v, others, overlapping, nameOf, index),
                zeroTimeReason: getZeroTimeReason(v, others, index),
                overlapping,
                errorCount: getCalculationErrors(v).length,
                bytteFra: isBytte(v) ? findVaktForBytte(v, others) : undefined,
            })
        }
        const links = new Map<string, Set<string>>()
        const link = (a: string, b: string) => {
            if (!links.has(a)) links.set(a, new Set())
            links.get(a)!.add(b)
        }
        for (const [id, d] of map) {
            for (const span of [...d.model.bytter, ...d.model.bistand, ...d.model.overlaps]) {
                link(id, span.id)
                link(span.id, id)
            }
        }
        return { derived: map, groupName: nameOf, links }
    }, [vaktliste, relationSchedules])

    const related = useMemo(() => {
        const result = new Set<string>()
        if (!selectedId) return result
        for (const near of links.get(selectedId) ?? []) {
            result.add(near)
            for (const far of links.get(near) ?? []) result.add(far)
        }
        result.delete(selectedId)
        return result
    }, [links, selectedId])

    const groups = useMemo(() => groupSchedules(vaktliste, groupBy, groupKeyFn), [vaktliste, groupBy, groupKeyFn])
    const selected = selectedId ? vaktliste.find((v) => v.id === selectedId) : undefined
    const selectedDerived = selected ? derived.get(selected.id) : undefined

    const handlers = (vakt: Schedules) =>
        admin && {
            isAdmin: admin.isAdmin,
            onEdit: () => {
                admin.setSchedule(vakt)
                admin.setIsOpen(true)
            },
            onAddAudit: () => {
                admin.setSchedule(vakt)
                admin.setIsAuditOpen(true)
            },
            onSetStatus: async (level: number) => {
                admin.setIsLoading(true)
                await admin.update_schedule({ ...vakt, approve_level: level }, admin.setResponse, admin.setResponseError)
            },
            onSetNoTime: async () => {
                admin.setIsLoading(true)
                await admin.update_schedule({ ...vakt, approve_level: NO_TIME_STATUS }, admin.setResponse, admin.setResponseError)
            },
            onDelete: async () => {
                admin.setLoading(true)
                try {
                    await admin.delete_schedule(vakt.id, admin.setResponse, admin.setResponseError)
                } catch (error) {
                    admin.showErrorModal(`Feilet ved sletting av vakt: ${error instanceof Error ? error.message : 'En ukjent feil oppstod.'}`)
                } finally {
                    admin.setLoading(false)
                }
            },
        }

    const toggleGroup = (key: string, isOpen: boolean) => setExpanded((prev) => new Map(prev).set(key, !isOpen))

    const renderPanel = () =>
        selected && selectedDerived ? (
            <VaktDetailPanel
                vakt={selected}
                model={selectedDerived.model}
                zeroTimeReason={selectedDerived.zeroTimeReason}
                overlapping={selectedDerived.overlapping}
                groupName={groupName}
                isDarkMode={isDarkMode}
                tab={tab}
                onTabChange={setTab}
                loading={loading}
                onClose={() => setSelectedId(null)}
                adminActions={handlers(selected) || undefined}
                showCost={showCost}
                actions={renderPanelActions?.(selected)}
                bytteFra={selectedDerived.bytteFra}
            />
        ) : null

    let rowNumber = 0

    return (
        <HGrid columns={{ xs: 1, xl: 'minmax(0, 1fr) 420px' }} gap="space-16" align="start" style={{ marginBottom: 'var(--ax-space-32)' }}>
            <VStack gap="space-16" style={{ minWidth: 0 }}>
                {groups.length === 0 && (
                    <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-24">
                        {loading ? <BodyShort>Henter vakter …</BodyShort> : (emptyState ?? <BodyShort>Ingen vakter matcher utvalget.</BodyShort>)}
                    </Box>
                )}
                {groups.map(({ key, schedules }) => {
                    const muted = isMutedGroup?.(key, schedules) ?? false
                    const isOpen = expanded.get(key) ?? !muted
                    const koststeder = Array.from(new Set(schedules.map((s) => getCostSummary(s).koststed).filter(Boolean))) as string[]
                    const sum = schedules.reduce((acc, s) => acc + (getCostSummary(s).total ?? 0), 0)
                    const withChanges = schedules.filter((s) => derived.get(s.id)?.model.hasChanges).length
                    const withIssues = schedules.filter((s) => {
                        const d = derived.get(s.id)
                        return d && (d.zeroTimeReason || d.errorCount > 0)
                    }).length
                    const groupTags = renderGroupTags?.(key, schedules)
                    const firstRow = rowNumber
                    rowNumber += schedules.length

                    const highlighted = highlightGroup?.(key) ?? false
                    return (
                        <Box
                            key={key || 'alle'}
                            background="raised"
                            borderColor={highlighted ? 'accent' : 'neutral-subtle'}
                            borderWidth="1"
                            borderRadius="12"
                            style={{
                                overflow: 'hidden',
                                boxShadow: highlighted
                                    ? '0 0 0 1px var(--ax-border-accent), 0 0 18px -2px color-mix(in srgb, var(--ax-border-accent) 55%, transparent)'
                                    : undefined,
                            }}
                        >
                            <VStack
                                gap="space-4"
                                className="group-header"
                                onClick={() => toggleGroup(key, isOpen)}
                                style={{
                                    padding: 'var(--ax-space-12) var(--ax-space-16)',
                                    opacity: muted && !isOpen ? 0.6 : undefined,
                                    cursor: 'pointer',
                                }}
                            >
                                <HStack justify="space-between" align="center" gap="space-12" wrap={false}>
                                    <Button
                                        size="small"
                                        variant="tertiary"
                                        data-color="neutral"
                                        aria-expanded={isOpen}
                                        icon={isOpen ? <ChevronDownIcon aria-hidden /> : <ChevronRightIcon aria-hidden />}
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            toggleGroup(key, isOpen)
                                        }}
                                        style={{ minWidth: 0 }}
                                    >
                                        <Heading
                                            as="span"
                                            size="xsmall"
                                            style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                                        >
                                            {key || 'Alle vakter'}
                                        </Heading>
                                    </Button>
                                    <HStack gap="space-16" align="center" wrap={false} style={{ flexShrink: 0 }}>
                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)', whiteSpace: 'nowrap' }}>
                                            {schedules.length} {schedules.length === 1 ? 'vakt' : 'vakter'}
                                            {withChanges > 0 && ` · ${withChanges} med endringer`}
                                        </Detail>
                                        {withIssues > 0 && (
                                            <Tag
                                                size="xsmall"
                                                variant="moderate"
                                                data-color="warning"
                                                icon={<ExclamationmarkTriangleIcon aria-hidden />}
                                            >
                                                {withIssues} avvik
                                            </Tag>
                                        )}
                                        {showCost && (
                                            <BodyShort weight="semibold" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                                {kr(sum)} kr
                                            </BodyShort>
                                        )}
                                        {renderGroupActions && (
                                            <span onClick={(e) => e.stopPropagation()} style={{ display: 'contents' }}>
                                                {renderGroupActions(key, schedules)}
                                            </span>
                                        )}
                                    </HStack>
                                </HStack>
                                {(groupTags || (showCost && groupBy === 'group' && koststeder.length > 0)) && (
                                    <HStack gap="space-8" align="center" wrap style={{ paddingLeft: 'var(--ax-space-40)' }}>
                                        {showCost &&
                                            groupBy === 'group' &&
                                            koststeder.map((k) => (
                                                <Tag key={k} size="xsmall" variant="moderate" data-color="success">
                                                    Koststed {k}
                                                </Tag>
                                            ))}
                                        {groupTags}
                                    </HStack>
                                )}
                            </VStack>

                            {isOpen && (
                                <>
                                    {renderGroupHeader && (
                                        <div style={{ padding: '0 var(--ax-space-16) var(--ax-space-8)' }}>{renderGroupHeader(key, schedules)}</div>
                                    )}
                                    <Table size="small">
                                        <Table.Header>
                                            <Table.Row>
                                                <Table.HeaderCell scope="col" style={{ width: 40, paddingLeft: 'var(--ax-space-16)' }}>
                                                    #
                                                </Table.HeaderCell>
                                                <Table.HeaderCell scope="col">{titleColumn?.header ?? 'Navn'}</Table.HeaderCell>
                                                <Table.HeaderCell scope="col">Periode</Table.HeaderCell>
                                                <Table.HeaderCell scope="col" align="right">
                                                    Timer
                                                </Table.HeaderCell>
                                                <Table.HeaderCell scope="col">Status</Table.HeaderCell>
                                                {showCost && (
                                                    <Table.HeaderCell scope="col" align="right">
                                                        {costLabel}
                                                    </Table.HeaderCell>
                                                )}
                                                <Table.HeaderCell aria-label="Varsler" style={{ width: 36 }} />
                                                {showActionColumn && (
                                                    <Table.HeaderCell aria-label="Handlinger" style={{ width: admin ? 48 : undefined }} />
                                                )}
                                            </Table.Row>
                                        </Table.Header>
                                        <Table.Body>
                                            {schedules.map((vakt, i) => {
                                                const d = derived.get(vakt.id)!
                                                const cost = getCostSummary(vakt)
                                                const isSelected = vakt.id === selectedId
                                                const isRelated = related.has(vakt.id)
                                                const type = vakt.type === 'bakvakt' ? 'bistand' : vakt.type
                                                const swapped = d.model.bytter.length > 0
                                                const segments = d.model.remaining
                                                const realStart = swapped && segments.length > 0 ? segments[0][0] : vakt.start_timestamp
                                                const realEnd = swapped && segments.length > 0 ? segments[segments.length - 1][1] : vakt.end_timestamp
                                                const startWeek = moment(realStart * 1000).week()
                                                const endWeek = moment(realEnd * 1000).week()
                                                const changeCount = d.model.bytter.length + d.model.bistand.length + d.model.overlaps.length
                                                const select = () => setSelectedId(isSelected ? null : vakt.id)
                                                const rowMuted = !isSelected && (isMutedRow?.(vakt) ?? false)
                                                const actionInCost = showCost && cost.total === null && !!renderRowAction
                                                return (
                                                    <Fragment key={vakt.id}>
                                                        <Table.Row
                                                            selected={isSelected}
                                                            onRowClick={select}
                                                            className={[
                                                                'vakt-row',
                                                                type === 'bytte' || type === 'bistand' ? `vakt-row--${type}` : '',
                                                                isRelated ? 'vakt-row--related' : '',
                                                                isSelected && related.size > 0 ? 'vakt-row--linked' : '',
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' ')}
                                                            style={{ cursor: 'pointer', opacity: rowMuted ? 0.55 : undefined }}
                                                        >
                                                            <Table.DataCell
                                                                style={{
                                                                    paddingLeft: 'var(--ax-space-16)',
                                                                    color: 'var(--ax-text-neutral-subtle)',
                                                                    boxShadow: `inset 4px 0 0 var(--ax-border-${statusColor(vakt.approve_level)})`,
                                                                }}
                                                                title={statusLabel(vakt.approve_level)}
                                                            >
                                                                {isRelated ? (
                                                                    <Tooltip content="Hører sammen med valgt vakt">
                                                                        <LinkIcon
                                                                            title="Hører sammen med valgt vakt"
                                                                            style={{ color: 'var(--ax-text-accent)' }}
                                                                        />
                                                                    </Tooltip>
                                                                ) : (
                                                                    firstRow + i + 1
                                                                )}
                                                            </Table.DataCell>
                                                            <Table.DataCell>
                                                                <HStack gap="space-4" align="center" wrap={false}>
                                                                    {type === 'bistand' && (
                                                                        <FirstAidKitIcon aria-hidden style={{ color: 'var(--ax-text-info)' }} />
                                                                    )}
                                                                    {type === 'bytte' && (
                                                                        <RecycleIcon aria-hidden style={{ color: 'var(--ax-text-warning)' }} />
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation()
                                                                            select()
                                                                        }}
                                                                        aria-pressed={isSelected}
                                                                        className="vakt-name-button"
                                                                        style={{
                                                                            all: 'unset',
                                                                            cursor: 'pointer',
                                                                            fontWeight: 600,
                                                                            color: 'var(--ax-text-neutral)',
                                                                        }}
                                                                    >
                                                                        {titleColumn ? titleColumn.title(vakt) : vakt.user.name}
                                                                    </button>
                                                                    {type === 'bytte' && (
                                                                        <Tag size="xsmall" variant="moderate" data-color="warning">
                                                                            Bytte
                                                                        </Tag>
                                                                    )}
                                                                    {type === 'bistand' && (
                                                                        <Tag size="xsmall" variant="moderate" data-color="info">
                                                                            Bistand
                                                                        </Tag>
                                                                    )}
                                                                    {vakt.user.ekstern && (
                                                                        <Tag size="xsmall" variant="strong" data-color="danger">
                                                                            Ekstern
                                                                        </Tag>
                                                                    )}
                                                                    {renderRowTags?.(vakt)}
                                                                </HStack>
                                                                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                                                    {titleColumn
                                                                        ? titleColumn.subtitle(vakt)
                                                                        : `${vakt.user.id.toUpperCase()} · ${vakt.group.name}`}
                                                                </Detail>
                                                            </Table.DataCell>
                                                            <Table.DataCell>
                                                                <HStack gap="space-6" align="center" wrap={false}>
                                                                    <CalendarIcon
                                                                        aria-hidden
                                                                        style={{ color: 'var(--ax-text-neutral-subtle)', flexShrink: 0 }}
                                                                    />
                                                                    <BodyShort size="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                                                        {swapped && segments.length === 0 ? (
                                                                            'Hele vakta er byttet bort'
                                                                        ) : (
                                                                            <>
                                                                                <span style={{ whiteSpace: 'nowrap' }}>{shortDate(realStart)} –</span>{' '}
                                                                                <span style={{ whiteSpace: 'nowrap' }}>{shortDate(realEnd)}</span>
                                                                            </>
                                                                        )}
                                                                    </BodyShort>
                                                                </HStack>
                                                                <Detail
                                                                    style={{ color: 'var(--ax-text-neutral-subtle)', paddingLeft: 26 }}
                                                                    title={
                                                                        swapped
                                                                            ? `Opprinnelig vakt: ${shortDate(vakt.start_timestamp)} – ${shortDate(vakt.end_timestamp)}`
                                                                            : undefined
                                                                    }
                                                                >
                                                                    Uke {startWeek}
                                                                    {endWeek !== startWeek ? `–${endWeek}` : ''}
                                                                    {changeCount > 0 &&
                                                                        ` · ${changeCount} ${changeCount === 1 ? 'endring' : 'endringer'}`}
                                                                    {swapped &&
                                                                        ` · opprinnelig ${moment(vakt.start_timestamp * 1000).format('DD.MM')}–${moment(vakt.end_timestamp * 1000).format('DD.MM')}`}
                                                                    {segments.length > 1 && ` · delt i ${segments.length}`}
                                                                </Detail>
                                                            </Table.DataCell>
                                                            <Table.DataCell
                                                                align="right"
                                                                style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                                                            >
                                                                {d.model.remainingSec !== d.model.totalSec ? (
                                                                    <Tooltip
                                                                        content={`${formatHours(d.model.remainingSec)} egen tid av ${formatHours(d.model.totalSec)}`}
                                                                    >
                                                                        <span>{formatHours(d.model.remainingSec)}</span>
                                                                    </Tooltip>
                                                                ) : (
                                                                    formatHours(d.model.totalSec)
                                                                )}
                                                            </Table.DataCell>
                                                            <Table.DataCell>
                                                                <StatusTag level={vakt.approve_level} />
                                                            </Table.DataCell>
                                                            {showCost && (
                                                                <Table.DataCell
                                                                    align="right"
                                                                    style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                                                                >
                                                                    {actionInCost ? (
                                                                        <div
                                                                            className="cost-or-action"
                                                                            onClick={(e) => {
                                                                                if (e.currentTarget.childElementCount > 0) e.stopPropagation()
                                                                            }}
                                                                            style={{ display: 'flex', justifyContent: 'flex-end' }}
                                                                        >
                                                                            {renderRowAction(vakt)}
                                                                        </div>
                                                                    ) : cost.total === null ? (
                                                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                                                            Ikke beregnet
                                                                        </Detail>
                                                                    ) : (
                                                                        <BodyShort size="small" weight="semibold">
                                                                            {kr(cost.total)} kr
                                                                        </BodyShort>
                                                                    )}
                                                                    {cost.diff !== null && cost.diff !== 0 && (
                                                                        <Detail
                                                                            style={{
                                                                                color:
                                                                                    cost.diff < 0
                                                                                        ? 'var(--ax-text-danger)'
                                                                                        : 'var(--ax-text-success)',
                                                                            }}
                                                                        >
                                                                            {cost.diff > 0 ? '+' : '−'}
                                                                            {kr(Math.abs(cost.diff))}
                                                                        </Detail>
                                                                    )}
                                                                </Table.DataCell>
                                                            )}
                                                            <Table.DataCell>
                                                                {d.errorCount > 0 ? (
                                                                    <Tooltip content={`${d.errorCount} feil i beregning`}>
                                                                        <XMarkOctagonIcon
                                                                            role="img"
                                                                            aria-label="Feil i beregning"
                                                                            style={{ color: 'var(--ax-text-danger)', fontSize: 20 }}
                                                                        />
                                                                    </Tooltip>
                                                                ) : d.zeroTimeReason ? (
                                                                    <Tooltip content={`Ingen tid: ${d.zeroTimeReason}`}>
                                                                        <ExclamationmarkTriangleIcon
                                                                            role="img"
                                                                            aria-label="Ingen tid"
                                                                            style={{ color: 'var(--ax-text-warning)', fontSize: 20 }}
                                                                        />
                                                                    </Tooltip>
                                                                ) : null}
                                                            </Table.DataCell>
                                                            {showActionColumn && (
                                                                <Table.DataCell onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                                                                    <HStack gap="space-4" align="center" justify="end" wrap={false}>
                                                                        {!actionInCost && renderRowAction?.(vakt)}
                                                                        {admin && (
                                                                            <VaktActionMenu vakt={vakt} loading={loading} {...handlers(vakt)!} />
                                                                        )}
                                                                    </HStack>
                                                                </Table.DataCell>
                                                            )}
                                                        </Table.Row>
                                                        {isSelected && !sidePanel && selectedDerived && (
                                                            <Table.Row>
                                                                <Table.DataCell
                                                                    colSpan={columnCount}
                                                                    style={{ padding: 'var(--ax-space-8) var(--ax-space-12) var(--ax-space-16)' }}
                                                                >
                                                                    {renderPanel()}
                                                                </Table.DataCell>
                                                            </Table.Row>
                                                        )}
                                                    </Fragment>
                                                )
                                            })}
                                        </Table.Body>
                                    </Table>
                                </>
                            )}
                        </Box>
                    )
                })}
            </VStack>

            {sidePanel && (
                <div style={{ position: 'sticky', top: 'var(--ax-space-16)', maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' }}>
                    {selected && selectedDerived ? (
                        renderPanel()
                    ) : (
                        <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-24">
                            <VStack gap="space-8" align="center" style={{ textAlign: 'center', color: 'var(--ax-text-neutral-subtle)' }}>
                                <SidebarRightIcon aria-hidden style={{ fontSize: 32 }} />
                                <BodyShort size="small">
                                    {showCost
                                        ? 'Velg en vakt for å se fordeling, endringer, artskoder og historikk.'
                                        : 'Velg en vakt for å se fordeling, endringer og historikk.'}
                                </BodyShort>
                            </VStack>
                        </Box>
                    )}
                </div>
            )}
        </HGrid>
    )
}

export default AvstemmingBoard
