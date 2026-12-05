import { ReactNode } from 'react'
import { BodyShort, Button, Detail, HStack, VStack } from '@navikt/ds-react'
import { ArrowUndoIcon, CheckmarkIcon, ChevronRightIcon, CogIcon } from '@navikt/aksel-icons'
import { statusColor } from './StatusTag'
import { Schedules } from '../../types/types'

type Step = { role: string; action: string; manual: boolean; detail: string; levels: number[] }

export const APPROVAL_STEPS: Step[] = [
    { role: 'Vakthaver', action: 'Godkjenn', manual: true, detail: 'Vakthaver godkjenner egen vakt i «Dine vakter»', levels: [0] },
    {
        role: 'Vaktsjef',
        action: 'Godkjenn',
        manual: true,
        detail: 'Vaktsjef i vaktlaget godkjenner. Er vakthaver selv vaktsjef, godkjenner leveranseleder.',
        levels: [1],
    },
    { role: 'System', action: 'Beregner kostnad', manual: false, detail: 'Kostnaden beregnes automatisk etter godkjenning', levels: [2, 6] },
    { role: 'BDM', action: 'Til utbetaling', manual: true, detail: 'BDM med tilgang til koststedet godkjenner til utbetaling', levels: [3] },
    { role: 'Vaktor', action: 'Sender til lønn', manual: false, detail: 'Vaktor sender perioden automatisk til lønn', levels: [4, 7] },
]

const PAID_LEVELS = [5, 8]
const DONE = { role: 'Overført', action: 'Utbetalt med lønn', detail: 'Perioden er overført til lønn', color: statusColor(5) }
const stepColor = (step: Step) => statusColor(step.levels[0])

export const approvalStepIndex = (level: number) => {
    if (PAID_LEVELS.includes(level)) return APPROVAL_STEPS.length
    const index = APPROVAL_STEPS.findIndex((s) => s.levels.includes(level))
    return index === -1 ? null : index
}

const ActionLabel = ({ action, manual, muted }: { action: string; manual: boolean; muted?: boolean }) => (
    <Detail
        as="span"
        weight={manual ? 'semibold' : undefined}
        style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            color: muted ? 'var(--ax-text-neutral-subtle)' : manual ? 'var(--ax-text-success)' : 'var(--ax-text-neutral-subtle)',
            whiteSpace: 'nowrap',
        }}
    >
        {manual ? <CheckmarkIcon aria-hidden /> : <CogIcon aria-hidden />}
        {action}
    </Detail>
)

type StepState = 'completed' | 'active' | 'uncompleted'

const STATE_TEXT: Record<StepState, string> = { completed: 'fullført', active: 'nåværende steg', uncompleted: 'ikke startet' }
const BAR_COLOR: Record<StepState, string> = {
    completed: 'var(--ax-bg-success-strong)',
    active: 'var(--ax-bg-accent-strong)',
    uncompleted: 'var(--ax-border-neutral-subtle)',
}

export const ApprovalProcess = ({ vakt }: { vakt: Schedules }) => {
    const level = vakt.approve_level
    const current = approvalStepIndex(level)

    if (current === null) {
        return <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Perioden er ikke i godkjenningsløpet (ingen tid).</Detail>
    }

    const isRerun = level >= 6 && level <= 8
    const steps = [...APPROVAL_STEPS.map((s) => ({ ...s, color: stepColor(s) })), { ...DONE, manual: false }]
    const stateOf = (i: number): StepState => {
        if (i < current) return 'completed'
        if (i === current) return current >= APPROVAL_STEPS.length ? 'completed' : 'active'
        return isRerun && steps[i].manual ? 'completed' : 'uncompleted'
    }
    const active = current < APPROVAL_STEPS.length ? APPROVAL_STEPS[current] : null

    const next =
        level === 6
            ? 'Rekjøring: venter på diff-utregning.'
            : level === 7
              ? 'Rekjøring: diff er utregnet og sendes med neste fil til lønn.'
              : level === 8
                ? 'Differansen etter rekjøring er overført til lønn.'
                : active
                  ? active.detail
                  : 'Ferdig – overført til lønn.'

    return (
        <VStack gap="space-6">
            <ol
                aria-label="Godkjenningsløp"
                style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'grid',
                    gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
                    gap: 'var(--ax-space-4)',
                }}
            >
                {steps.map((step, i) => {
                    const state = stateOf(i)
                    return (
                        <li key={step.role} aria-current={state === 'active' ? 'step' : undefined} title={step.detail}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: 14 }}>
                                <div
                                    style={{
                                        flex: 1,
                                        height: state === 'active' ? 8 : 6,
                                        borderRadius: 4,
                                        boxSizing: 'border-box',
                                        background:
                                            state === 'uncompleted'
                                                ? 'transparent'
                                                : state === 'active'
                                                  ? `var(--ax-bg-${step.color}-strong)`
                                                  : `var(--ax-border-${step.color})`,
                                        border: state === 'uncompleted' ? '1px dashed var(--ax-border-neutral)' : undefined,
                                    }}
                                />
                                {state === 'completed' && (
                                    <CheckmarkIcon aria-hidden style={{ flexShrink: 0, fontSize: 14, color: `var(--ax-text-${step.color})` }} />
                                )}
                            </div>
                            <Detail
                                weight={state === 'active' ? 'semibold' : undefined}
                                style={{
                                    marginTop: 2,
                                    color: state === 'uncompleted' ? 'var(--ax-text-neutral-subtle)' : `var(--ax-text-${step.color})`,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                            >
                                {step.role}
                                <span className="aksel-sr-only">
                                    {' '}
                                    ({step.action}), {STATE_TEXT[state]}
                                </span>
                            </Detail>
                        </li>
                    )
                })}
            </ol>
            {active && (
                <HStack gap="space-6" align="center" wrap>
                    <Detail weight="semibold">Venter på {active.role.toLowerCase()}</Detail>
                    <ActionLabel action={active.action} manual={active.manual} />
                </HStack>
            )}
            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{next}</Detail>
        </VStack>
    )
}

export const APPROVAL_FLOW_NODES = [...APPROVAL_STEPS.map((s) => ({ role: s.role, levels: s.levels })), { role: DONE.role, levels: PAID_LEVELS }]

type PipelineProps = {
    schedules: Schedules[]
    selected?: number | null
    onSelect?: (index: number) => void
    onClear?: () => void
    aside?: ReactNode
}

export const ApprovalPipeline = ({ schedules, selected = null, onSelect, onClear, aside }: PipelineProps) => {
    const nodes = [
        ...APPROVAL_STEPS.map((step) => ({
            ...step,
            color: stepColor(step),
            count: schedules.filter((s) => step.levels.includes(s.approve_level)).length,
        })),
        { ...DONE, manual: false, count: schedules.filter((s) => PAID_LEVELS.includes(s.approve_level)).length },
    ]

    return (
        <div>
            <HStack justify="space-between" align="center" gap="space-12" wrap style={{ minHeight: 40, marginBottom: 'var(--ax-space-8)' }}>
                <HStack gap="space-6" align="center">
                    <BodyShort size="small" weight="semibold">
                        Godkjenningsløpet
                    </BodyShort>
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                        · hvem som gjør hva, og hvor mange vakter som venter på hvert steg{onSelect ? ' – klikk for å filtrere' : ''}
                    </Detail>
                </HStack>
                <HStack gap="space-12" align="center" style={{ marginLeft: 'auto' }}>
                    {onClear && (
                        <Button size="xsmall" variant="tertiary" icon={<ArrowUndoIcon aria-hidden />} onClick={onClear}>
                            Vis alle vakter
                        </Button>
                    )}
                    {aside}
                </HStack>
            </HStack>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: 'var(--ax-space-4)' }}>
                {nodes.map((node, i) => {
                    const hasAny = node.count > 0
                    const content = (
                        <span
                            style={{
                                display: 'block',
                                padding: 'var(--ax-space-8) var(--ax-space-12)',
                                borderRadius: 'var(--ax-radius-8)',
                                background: hasAny ? `var(--ax-bg-${node.color}-soft)` : 'var(--ax-bg-neutral-soft)',
                                borderTop: `3px solid ${hasAny ? `var(--ax-border-${node.color})` : 'var(--ax-border-neutral-subtle)'}`,
                            }}
                        >
                            <HStack as="span" justify="space-between" align="center" gap="space-8" wrap={false}>
                                <BodyShort
                                    as="span"
                                    size="small"
                                    weight="semibold"
                                    style={{ color: hasAny ? `var(--ax-text-${node.color})` : undefined }}
                                >
                                    {node.role}
                                </BodyShort>
                                <BodyShort
                                    as="span"
                                    weight="semibold"
                                    style={{
                                        fontVariantNumeric: 'tabular-nums',
                                        color: hasAny ? `var(--ax-text-${node.color})` : 'var(--ax-text-neutral-subtle)',
                                    }}
                                >
                                    {node.count}
                                    <span className="aksel-sr-only"> {i === nodes.length - 1 ? 'overført' : 'venter'}</span>
                                </BodyShort>
                            </HStack>
                            <ActionLabel action={node.action} manual={node.manual} muted={!hasAny} />
                        </span>
                    )
                    return (
                        <li
                            key={node.role}
                            title={node.detail}
                            style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-4)', flex: '1 1 140px' }}
                        >
                            {i > 0 && <ChevronRightIcon aria-hidden style={{ flexShrink: 0, color: 'var(--ax-text-neutral-subtle)' }} />}
                            {onSelect ? (
                                <button
                                    type="button"
                                    className="flow-step-button"
                                    aria-pressed={selected === i}
                                    onClick={() => onSelect(i)}
                                    style={{ flex: 1, minWidth: 0 }}
                                >
                                    {content}
                                </button>
                            ) : (
                                <div style={{ flex: 1, minWidth: 0 }}>{content}</div>
                            )}
                        </li>
                    )
                })}
            </ol>
        </div>
    )
}
