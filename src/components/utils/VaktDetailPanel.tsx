import { ReactNode } from 'react'
import moment from 'moment'
import { Alert, BodyShort, Box, Button, CopyButton, Detail, Heading, HStack, Tabs, Tag, VStack } from '@navikt/ds-react'
import { CalendarIcon, ClockDashedIcon, RecycleIcon, TableIcon, TasklistIcon, XMarkIcon } from '@navikt/aksel-icons'
import { OverlappingSchedule, Schedules } from '../../types/types'
import { formatTimestamp } from '../../utils/bytter'
import { getCalculationErrors, getCostSummary } from '../../utils/avstemming'
import StatusTag from './StatusTag'
import VaktActionMenu from './VaktActionMenu'
import ZeroTimeWarning from './ZeroTimeWarning'
import ArtskodeTable from './ArtskodeTable'
import MapAudit from './mapAudit'
import DoubleShiftDetails from './DoubleShiftDetails'
import { ChangeList, ChangeModel, Fordeling, formatHours } from './VaktChanges'

export type PanelTab = 'oversikt' | 'artskoder' | 'historikk'

type Props = {
    vakt: Schedules
    model: ChangeModel
    zeroTimeReason: string | null
    overlapping: OverlappingSchedule[]
    groupName: (groupId: string) => string
    isDarkMode: boolean
    tab: PanelTab
    onTabChange: (tab: PanelTab) => void
    loading: boolean
    onClose: () => void
    adminActions?: {
        isAdmin: boolean
        onEdit: () => void
        onAddAudit: () => void
        onSetStatus: (level: number) => Promise<void>
        onDelete: () => Promise<void>
        onSetNoTime: () => Promise<void>
    }
    showCost?: boolean
    actions?: ReactNode
    bytteFra?: Schedules
}

const kr = (n: number) => n.toLocaleString('no-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const Section = ({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) => (
    <VStack gap="space-6">
        <HStack gap="space-6" align="center">
            {icon && (
                <span aria-hidden style={{ display: 'flex', fontSize: 18, color: 'var(--ax-text-neutral-subtle)' }}>
                    {icon}
                </span>
            )}
            <Heading level="3" size="xsmall">
                {title}
            </Heading>
        </HStack>
        {children}
    </VStack>
)

const VaktDetailPanel = ({
    vakt,
    model,
    zeroTimeReason,
    overlapping,
    groupName,
    isDarkMode,
    tab,
    onTabChange,
    loading,
    onClose,
    adminActions,
    showCost = true,
    actions,
    bytteFra,
}: Props) => {
    const activeTab = !showCost && tab === 'artskoder' ? 'oversikt' : tab
    const cost = getCostSummary(vakt)
    const errors = getCalculationErrors(vakt)
    const changeCount = model.bytter.length + model.bistand.length + model.overlaps.length
    const startWeek = moment(vakt.start_timestamp * 1000).week()
    const endWeek = moment(vakt.end_timestamp * 1000).week()
    const type = vakt.type === 'bakvakt' ? 'bistand' : vakt.type

    return (
        <Box
            as="aside"
            aria-label={`Detaljer for ${vakt.user.name}`}
            background="raised"
            borderColor="neutral-subtle"
            borderWidth="1"
            borderRadius="12"
            padding="space-20"
        >
            <VStack gap="space-16">
                <HStack justify="space-between" align="start" gap="space-8" wrap={false}>
                    <VStack gap="space-2" style={{ minWidth: 0 }}>
                        <HStack gap="space-6" align="center">
                            <Heading level="2" size="small">
                                {vakt.user.name}
                            </Heading>
                            {vakt.user.ekstern && (
                                <Tag size="xsmall" variant="strong" data-color="danger">
                                    Ekstern
                                </Tag>
                            )}
                            {vakt.user.sluttet_dato && (
                                <Tag size="xsmall" variant="outline" data-color="neutral">
                                    Sluttet {moment(vakt.user.sluttet_dato).format('DD.MM.YYYY')}
                                </Tag>
                            )}
                        </HStack>
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                            {vakt.user.id.toUpperCase()} · {vakt.group.name}
                            {showCost && cost.koststed ? ` · Koststed ${cost.koststed}` : ''}
                            {type !== 'ordinær vakt' ? ` · ${type}` : ''}
                        </Detail>
                    </VStack>
                    <HStack gap="space-2" wrap={false}>
                        {adminActions && <VaktActionMenu vakt={vakt} loading={loading} {...adminActions} />}
                        <Button size="small" variant="tertiary" data-color="neutral" icon={<XMarkIcon title="Lukk detaljer" />} onClick={onClose} />
                    </HStack>
                </HStack>

                <HStack justify="space-between" align="end" gap="space-8">
                    <VStack gap="space-4">
                        {showCost && (
                            <HStack gap="space-8" align="center">
                                <Heading level="3" size="medium" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                    {cost.total === null ? 'Ikke beregnet' : `${kr(cost.total)} kr`}
                                </Heading>
                                {cost.diff !== null && cost.diff !== 0 && (
                                    <Tag size="xsmall" variant="moderate" data-color={cost.diff < 0 ? 'danger' : 'success'}>
                                        {cost.diff > 0 ? '+' : '−'}
                                        {kr(Math.abs(cost.diff))}
                                    </Tag>
                                )}
                            </HStack>
                        )}
                        <StatusTag level={vakt.approve_level} />
                    </VStack>
                    <BodyShort weight="semibold">{formatHours(model.totalSec).replace(' t', ' timer')}</BodyShort>
                </HStack>

                {actions && (
                    <Box background="neutral-soft" borderRadius="8" padding="space-12">
                        {actions}
                    </Box>
                )}

                <Tabs size="small" fill value={activeTab} onChange={(v) => onTabChange(v as PanelTab)}>
                    <Tabs.List>
                        <Tabs.Tab value="oversikt" label="Oversikt" icon={<TasklistIcon aria-hidden />} />
                        {showCost && <Tabs.Tab value="artskoder" label="Artskoder" icon={<TableIcon aria-hidden />} />}
                        <Tabs.Tab value="historikk" label="Historikk" icon={<ClockDashedIcon aria-hidden />} />
                    </Tabs.List>

                    <Tabs.Panel value="oversikt" style={{ paddingTop: 'var(--ax-space-16)' }}>
                        <VStack gap="space-20">
                            {errors.length > 0 && (
                                <Alert variant="error" size="small">
                                    {errors.map((e) => (
                                        <div key={e.id}>{e.error}</div>
                                    ))}
                                </Alert>
                            )}
                            {zeroTimeReason && <ZeroTimeWarning vakt={vakt} reason={zeroTimeReason} onSetNoTime={adminActions?.onSetNoTime} />}

                            <Section title={model.bytter.length > 0 ? 'Reell vakt etter bytter' : 'Vaktperiode'} icon={<CalendarIcon />}>
                                {model.bytter.length > 0 ? (
                                    <>
                                        {model.remaining.length === 0 ? (
                                            <BodyShort size="small">Hele vakta er byttet bort.</BodyShort>
                                        ) : (
                                            model.remaining.map(([a, b]) => (
                                                <BodyShort key={a} size="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                                    {formatTimestamp(a)} – {formatTimestamp(b)}
                                                </BodyShort>
                                            ))
                                        )}
                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)', fontVariantNumeric: 'tabular-nums' }}>
                                            {formatHours(model.remainingSec)} egen tid av {formatHours(model.totalSec)} · opprinnelig{' '}
                                            {formatTimestamp(vakt.start_timestamp)} – {formatTimestamp(vakt.end_timestamp)}
                                        </Detail>
                                    </>
                                ) : (
                                    <>
                                        <BodyShort size="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                            {formatTimestamp(vakt.start_timestamp)} – {formatTimestamp(vakt.end_timestamp)}
                                        </BodyShort>
                                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                            Uke {startWeek}
                                            {endWeek !== startWeek ? `–${endWeek}` : ''} · {formatHours(model.totalSec)}
                                        </Detail>
                                    </>
                                )}
                            </Section>

                            {bytteFra && (
                                <Section title="Byttet fra" icon={<RecycleIcon />}>
                                    <BodyShort size="small" weight="semibold">
                                        {bytteFra.user.name}
                                    </BodyShort>
                                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)', fontVariantNumeric: 'tabular-nums' }}>
                                        Opprinnelig vakt {formatTimestamp(bytteFra.start_timestamp)} – {formatTimestamp(bytteFra.end_timestamp)}
                                    </Detail>
                                </Section>
                            )}

                            <Section title="Fordeling">
                                <Fordeling model={model} />
                            </Section>

                            {changeCount > 0 && (
                                <Section title={`Endringer (${changeCount})`}>
                                    <ChangeList model={model} />
                                </Section>
                            )}

                            {overlapping.length > 0 && (
                                <DoubleShiftDetails vakter={vakt} overlapping={overlapping} groupName={groupName} isDarkMode={isDarkMode} />
                            )}

                            <HStack gap="space-4" align="center">
                                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Vakt-ID {vakt.id}</Detail>
                                <CopyButton size="xsmall" copyText={vakt.id} title="Kopier vakt-ID" />
                            </HStack>
                        </VStack>
                    </Tabs.Panel>

                    {showCost && (
                        <Tabs.Panel value="artskoder" style={{ paddingTop: 'var(--ax-space-16)' }}>
                            <ArtskodeTable costs={vakt.cost} />
                        </Tabs.Panel>
                    )}

                    <Tabs.Panel value="historikk" style={{ paddingTop: 'var(--ax-space-16)' }}>
                        {vakt.audits.length > 0 ? <MapAudit audits={vakt.audits} /> : <BodyShort size="small">Ingen hendelser.</BodyShort>}
                    </Tabs.Panel>
                </Tabs>
            </VStack>
        </Box>
    )
}

export default VaktDetailPanel
