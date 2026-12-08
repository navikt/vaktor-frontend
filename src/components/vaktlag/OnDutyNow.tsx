import { BodyShort, Button, CopyButton, Detail, HStack, Link, Tag, VStack } from '@navikt/ds-react'
import { ArrowRightIcon, FirstAidKitIcon, PhoneIcon } from '@navikt/aksel-icons'
import moment from 'moment'
import { Schedules } from '../../types/types'
import { bistandAt, buildDutyIntervals, dutyAt, dutyEndFor, nextDuty } from '../../utils/onDuty'

type Props = {
    schedules: Schedules[]
    phone: string | null
    colorFor: (userId: string) => string
    myId?: string
    loading: boolean
    failed?: boolean
    onRetry?: () => void
    now: number
}

const relative = (ts: number) => moment(ts * 1000).fromNow()
const when = (ts: number) => moment(ts * 1000).format('ddd D. MMM HH:mm')

const Dot = ({ color }: { color: string }) => (
    <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
)

const OnDutyNow = ({ schedules, phone, colorFor, myId, loading, failed, onRetry, now }: Props) => {
    const intervals = buildDutyIntervals(schedules)
    const current = dutyAt(intervals, now)
    const currentEnd = current ? dutyEndFor(intervals, current) : null
    const next = nextDuty(intervals, now, current)
    const bistand = bistandAt(schedules, now)
    const isMe = (id?: string) => !!myId && id?.toUpperCase() === myId.toUpperCase()

    return (
        <HStack gap="space-24" align="center" wrap>
            <VStack gap="space-2" style={{ minWidth: 220 }}>
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>På vakt nå</Detail>
                {current ? (
                    <>
                        <HStack gap="space-8" align="center" wrap={false}>
                            <span
                                aria-hidden
                                className="on-duty-pulse"
                                style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--ax-bg-success-strong)', flexShrink: 0 }}
                            />
                            <BodyShort weight="semibold" size="large">
                                {current.user.name}
                                {isMe(current.user.id) ? ' (deg)' : ''}
                            </BodyShort>
                            {current.kind === 'bytte' && (
                                <Tag size="xsmall" variant="moderate" data-color="warning">
                                    Bytte for {current.vakt.user.name}
                                </Tag>
                            )}
                        </HStack>
                        {currentEnd && (
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Til {when(currentEnd)} ({relative(currentEnd)})
                            </Detail>
                        )}
                    </>
                ) : failed ? (
                    <HStack gap="space-8" align="center" wrap={false}>
                        <BodyShort style={{ color: 'var(--ax-text-danger)' }}>Klarte ikke å hente hvem som har vakt</BodyShort>
                        {onRetry && (
                            <Button size="xsmall" variant="tertiary" onClick={onRetry}>
                                Prøv igjen
                            </Button>
                        )}
                    </HStack>
                ) : (
                    <BodyShort style={{ color: 'var(--ax-text-neutral-subtle)' }}>{loading ? 'Henter …' : 'Ingen på vakt akkurat nå'}</BodyShort>
                )}
            </VStack>

            {bistand.length > 0 && (
                <VStack gap="space-2">
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Bistand nå
                    </Detail>
                    {bistand.map((b) => (
                        <HStack key={b.id} gap="space-6" align="center" wrap={false}>
                            <FirstAidKitIcon aria-hidden style={{ color: 'var(--ax-text-info)' }} />
                            <BodyShort size="small" weight="semibold">
                                {b.user.name}
                            </BodyShort>
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>til {when(b.end_timestamp)}</Detail>
                        </HStack>
                    ))}
                </VStack>
            )}

            {next && (
                <VStack gap="space-2">
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Neste</Detail>
                    <HStack gap="space-6" align="center" wrap={false}>
                        <ArrowRightIcon aria-hidden style={{ color: 'var(--ax-text-neutral-subtle)' }} />
                        <Dot color={colorFor(next.vakt.user_id)} />
                        <BodyShort size="small" weight="semibold">
                            {next.user.name}
                            {isMe(next.user.id) ? ' (deg)' : ''}
                        </BodyShort>
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                            fra {when(next.start)} ({relative(next.start)})
                        </Detail>
                    </HStack>
                </VStack>
            )}

            {phone && (
                <VStack gap="space-2" style={{ marginLeft: 'auto' }}>
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Vakttelefon
                    </Detail>
                    <HStack gap="space-4" align="center" wrap={false}>
                        <PhoneIcon aria-hidden />
                        <Link href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</Link>
                        <CopyButton size="xsmall" copyText={phone} title="Kopier telefonnummer" />
                    </HStack>
                </VStack>
            )}
        </HStack>
    )
}

export default OnDutyNow
