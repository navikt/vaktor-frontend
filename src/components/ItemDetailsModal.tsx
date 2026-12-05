import { useState } from 'react'
import moment from 'moment'
import { Alert, BodyShort, Box, Button, CopyButton, Detail, Heading, HStack, Link, Modal, Tag, VStack } from '@navikt/ds-react'
import { Chat2Icon, PhoneIcon, ScissorsIcon, TasklistIcon } from '@navikt/aksel-icons'
import { Schedules, User } from '../types/types'
import { useAuth } from '../context/AuthContext'
import { EditableText, InfoRow, useSerializedUserSave } from './utils/ProfileFields'
import { hasAnyRole } from '../utils/roles'
import { formatShiftTime, KIND_COLOR, KIND_LABEL, shiftDuration, ShiftKind, shiftStatus } from './utils/TimelineHoverCard'

type Props = {
    onClose: () => void
    schedule: Schedules
    name: string
    kind: ShiftKind
    start: number
    end: number
    color: string
    canEdit: boolean
}

const ItemDetailsModal = ({ onClose, schedule, name, kind, start, end, color, canEdit }: Props) => {
    const { user, refreshUser } = useAuth()
    const isOwn = !!user.id && schedule.user.id?.toUpperCase() === user.id.toUpperCase()
    const [person, setPerson] = useState<User>(isOwn ? user : schedule.user)
    const [splitting, setSplitting] = useState(false)
    const [splitError, setSplitError] = useState<string | null>(null)
    const status = shiftStatus(start, end)
    const phone = schedule.group.phone && schedule.group.phone !== '??' ? schedule.group.phone : null
    const startWeek = moment(start * 1000).isoWeek()
    const endWeek = moment(end * 1000).isoWeek()

    const { save: saveField, saving } = useSerializedUserSave(person, async (updated) => {
        setPerson(updated)
        if (isOwn) await refreshUser()
    })

    const splitSchedule = async () => {
        setSplitting(true)
        setSplitError(null)
        try {
            const response = await fetch(`/api/split_schedule/?schedule_id=${schedule.id}`)
            if (!response.ok) throw new Error(`Status ${response.status}`)
            onClose()
        } catch {
            setSplitError('Klarte ikke å dele vakta.')
        } finally {
            setSplitting(false)
        }
    }

    return (
        <Modal open onClose={onClose} header={{ heading: name, label: schedule.group.name, size: 'small' }} width="small" closeOnBackdropClick>
            <Modal.Body>
                <VStack gap="space-20">
                    <Box background="neutral-soft" borderRadius="12" padding="space-16" style={{ borderLeft: `6px solid ${color}` }}>
                        <VStack gap="space-8">
                            <HStack gap="space-6" wrap>
                                <Tag size="xsmall" variant="moderate" data-color={KIND_COLOR[kind]}>
                                    {KIND_LABEL[kind]}
                                </Tag>
                                <Tag size="xsmall" variant="moderate" data-color={status.color}>
                                    {status.label}
                                </Tag>
                                {isOwn && (
                                    <Tag size="xsmall" variant="strong" data-color="accent">
                                        Din vakt
                                    </Tag>
                                )}
                            </HStack>
                            <Heading level="2" size="xsmall" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                {formatShiftTime(start)} → {formatShiftTime(end)}
                            </Heading>
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Uke {startWeek}
                                {endWeek !== startWeek ? `–${endWeek}` : ''} · {shiftDuration(start, end)}
                            </Detail>
                            {status.progress > 0 && status.progress < 1 && (
                                <div
                                    role="progressbar"
                                    aria-label="Hvor langt vakta har kommet"
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={Math.round(status.progress * 100)}
                                    style={{ height: 6, borderRadius: 3, background: 'var(--ax-border-neutral-subtle)', overflow: 'hidden' }}
                                >
                                    <div style={{ width: `${status.progress * 100}%`, height: '100%', background: 'var(--ax-bg-success-strong)' }} />
                                </div>
                            )}
                        </VStack>
                    </Box>

                    <VStack gap="space-16">
                        <InfoRow icon={<PhoneIcon />} label="Vaktnummer">
                            {phone ? (
                                <HStack gap="space-4" align="center">
                                    <Link href={`tel:+47${phone.replace(/\s/g, '')}`}>(+47) {phone}</Link>
                                    <CopyButton size="xsmall" copyText={phone} title="Kopier vaktnummer" />
                                </HStack>
                            ) : (
                                <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                    Ikke oppgitt
                                </BodyShort>
                            )}
                        </InfoRow>
                        <InfoRow icon={<Chat2Icon />} label="Kontaktinfo">
                            <EditableText
                                label="Kontaktinfo"
                                value={person.contact_info ?? ''}
                                editable={canEdit}
                                onSave={saveField('contact_info')}
                                disabled={saving}
                            />
                        </InfoRow>
                        <InfoRow icon={<TasklistIcon />} label="Beskrivelse">
                            <EditableText
                                label="Beskrivelse"
                                value={person.description ?? ''}
                                editable={canEdit}
                                onSave={saveField('description')}
                                disabled={saving}
                            />
                        </InfoRow>
                    </VStack>

                    {splitError && (
                        <Alert variant="error" size="small">
                            {splitError}
                        </Alert>
                    )}
                </VStack>
            </Modal.Body>
            <Modal.Footer>
                <Button type="button" onClick={onClose}>
                    Lukk
                </Button>
                {hasAnyRole(user, ['admin']) && (
                    <Button type="button" variant="secondary" icon={<ScissorsIcon aria-hidden />} loading={splitting} onClick={splitSchedule}>
                        Del vakt
                    </Button>
                )}
            </Modal.Footer>
        </Modal>
    )
}

export default ItemDetailsModal
