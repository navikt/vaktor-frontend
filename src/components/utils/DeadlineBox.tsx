import moment from 'moment'
import { BodyShort, Detail, HStack } from '@navikt/ds-react'
import { ClockIcon } from '@navikt/aksel-icons'

const DeadlineBox = ({ deadline }: { deadline: string | null }) => {
    if (!deadline) return null
    const due = moment(deadline)
    const daysLeft = due.diff(moment(), 'days', true)
    const passed = daysLeft < 0
    const urgent = !passed && daysLeft <= 7
    const accent = passed ? 'var(--ax-text-neutral-subtle)' : 'var(--ax-text-danger)'

    return (
        <div
            className={urgent ? 'deadline-box--urgent' : undefined}
            role="status"
            aria-label={`Neste frist for godkjenning: ${due.format('dddd D. MMMM [kl.] HH:mm')}`}
            style={{
                padding: 2,
                borderRadius: 'var(--ax-radius-12)',
                background: passed
                    ? 'var(--ax-border-neutral-subtle)'
                    : 'conic-gradient(from var(--deadline-angle, 0deg), var(--ax-border-danger) 0deg, var(--ax-border-warning) 50deg, var(--ax-bg-warning-strong) 70deg, var(--ax-border-warning) 90deg, var(--ax-border-danger) 140deg, var(--ax-border-danger) 360deg)',
            }}
        >
            <HStack
                gap="space-8"
                align="center"
                wrap={false}
                style={{
                    padding: 'var(--ax-space-6) var(--ax-space-12)',
                    borderRadius: 'calc(var(--ax-radius-12) - 2px)',
                    background: 'var(--ax-bg-raised)',
                    whiteSpace: 'nowrap',
                }}
            >
                <ClockIcon aria-hidden style={{ fontSize: 22, flexShrink: 0, color: accent }} />
                <Detail weight="semibold" style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Frist
                </Detail>
                <BodyShort size="small" weight="semibold">
                    {due.format('dddd D. MMMM [kl.] HH:mm')}
                </BodyShort>
                <Detail weight="semibold" style={{ color: accent }}>
                    · {passed ? 'passert' : due.fromNow()}
                </Detail>
            </HStack>
        </div>
    )
}

export default DeadlineBox
