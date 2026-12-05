import { ReactNode, useId, useState } from 'react'
import { BodyShort, Box, Button, Heading, HStack, Tag, VStack } from '@navikt/ds-react'
import { ArrowUndoIcon, ChevronDownIcon, ChevronUpIcon, FilterIcon } from '@navikt/aksel-icons'

type ColorRole = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'meta-purple' | 'accent'

export type SummaryItem = {
    label: string
    value: string
    icon: ReactNode
    color: ColorRole
    tone?: 'danger' | 'success'
    title?: string
    onClick?: () => void
    active?: boolean
}

type Props = {
    title: string
    subtitle?: ReactNode
    titleExtra?: ReactNode
    badge?: { label: string; color: ColorRole }
    summary: SummaryItem[]
    actions?: ReactNode
    controls: ReactNode
    controlsEnd?: ReactNode
    filters?: ReactNode
    toggles?: ReactNode
    activeFilterCount?: number
    onResetFilters?: () => void
    footer?: ReactNode
}

const TONE_COLOR = { danger: 'var(--ax-text-danger)', success: 'var(--ax-text-success)' }

const Stat = ({ item, inline }: { item: SummaryItem; inline: boolean }) => (
    <HStack gap="space-16" align="center" wrap={false} title={item.title}>
        <span
            aria-hidden
            style={{
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                width: 48,
                height: 48,
                borderRadius: '50%',
                fontSize: 24,
                background: `var(--ax-bg-${item.color}-moderate)`,
                color: `var(--ax-text-${item.color})`,
            }}
        >
            {item.icon}
        </span>
        <span style={{ minWidth: 0, display: 'block' }}>
            <BodyShort as={inline ? 'span' : 'dt'} size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                {item.label}
            </BodyShort>
            <Heading
                as={inline ? 'span' : 'dd'}
                size="medium"
                style={{
                    margin: 0,
                    display: 'block',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    color: item.tone ? TONE_COLOR[item.tone] : undefined,
                }}
            >
                {item.value}
            </Heading>
        </span>
    </HStack>
)

const AvstemmingHeader = ({
    title,
    subtitle,
    titleExtra,
    badge,
    summary,
    actions,
    controls,
    controlsEnd,
    filters,
    toggles,
    activeFilterCount = 0,
    onResetFilters,
    footer,
}: Props) => {
    const [showFilters, setShowFilters] = useState(false)
    const interactive = summary.some((s) => s.onClick)
    const SummaryList = interactive ? 'div' : 'dl'
    const filtersId = useId()

    return (
        <VStack gap="space-12" style={{ marginBottom: 'var(--ax-space-16)' }}>
            <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-20">
                <HStack justify="space-between" align="center" gap="space-12" wrap>
                    <VStack gap="space-4">
                        <HStack gap="space-12" align="center" wrap>
                            <Heading level="1" size="large">
                                {title}
                            </Heading>
                            {badge && (
                                <Tag size="small" variant="moderate" data-color={badge.color}>
                                    {badge.label}
                                </Tag>
                            )}
                            {titleExtra}
                        </HStack>
                        {subtitle && <BodyShort style={{ color: 'var(--ax-text-neutral-subtle)' }}>{subtitle}</BodyShort>}
                    </VStack>
                    {actions && (
                        <HStack gap="space-8" align="center" wrap>
                            {actions}
                        </HStack>
                    )}
                </HStack>

                <div
                    style={{
                        marginTop: 'var(--ax-space-20)',
                        paddingTop: 'var(--ax-space-20)',
                        borderTop: '1px solid var(--ax-border-neutral-subtle)',
                    }}
                >
                    <SummaryList
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                            gap: 'var(--ax-space-16) 0',
                            margin: '0 0 0 calc(-1 * var(--ax-space-24))',
                            overflow: 'hidden',
                        }}
                    >
                        {summary.map((s) => (
                            <div
                                key={s.label}
                                style={{
                                    marginLeft: -1,
                                    padding: '0 var(--ax-space-24)',
                                    borderLeft: '1px solid var(--ax-border-neutral-subtle)',
                                }}
                            >
                                {s.onClick ? (
                                    <button type="button" className="stat-button" aria-pressed={!!s.active} onClick={s.onClick} title={s.title}>
                                        <Stat item={s} inline />
                                    </button>
                                ) : (
                                    <Stat item={s} inline={interactive} />
                                )}
                            </div>
                        ))}
                    </SummaryList>
                </div>
                {footer && (
                    <div
                        style={{
                            marginTop: 'var(--ax-space-20)',
                            paddingTop: 'var(--ax-space-16)',
                            borderTop: '1px solid var(--ax-border-neutral-subtle)',
                        }}
                    >
                        {footer}
                    </div>
                )}
            </Box>

            <Box background="raised" borderColor="neutral-subtle" borderWidth="1" borderRadius="12" padding="space-16">
                <HStack gap="space-12" align="center" wrap>
                    {controls}
                    {filters && (
                        <Button
                            size="small"
                            variant="secondary"
                            data-color={activeFilterCount > 0 || showFilters ? undefined : 'neutral'}
                            icon={showFilters ? <ChevronUpIcon aria-hidden /> : <ChevronDownIcon aria-hidden />}
                            iconPosition="right"
                            aria-expanded={showFilters}
                            aria-controls={filtersId}
                            onClick={() => setShowFilters((v) => !v)}
                        >
                            <HStack as="span" gap="space-6" align="center" wrap={false}>
                                <FilterIcon aria-hidden />
                                Filtre{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                            </HStack>
                        </Button>
                    )}
                    <HStack gap="space-12" align="center" style={{ marginLeft: 'auto' }}>
                        {controlsEnd}
                        {activeFilterCount > 0 && onResetFilters && (
                            <Button size="small" variant="tertiary" icon={<ArrowUndoIcon aria-hidden />} onClick={onResetFilters}>
                                Nullstill filtre
                            </Button>
                        )}
                    </HStack>
                </HStack>

                {filters && showFilters && (
                    <Box id={filtersId} background="neutral-soft" borderRadius="8" padding="space-16" style={{ marginTop: 'var(--ax-space-12)' }}>
                        <VStack gap="space-16">
                            <div
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                                    gap: 'var(--ax-space-16)',
                                    alignItems: 'end',
                                }}
                            >
                                {filters}
                            </div>
                            {toggles}
                        </VStack>
                    </Box>
                )}
            </Box>
        </VStack>
    )
}

export const formatKr = (n: number) => `${n.toLocaleString('no-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr`

export default AvstemmingHeader
