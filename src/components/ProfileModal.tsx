import { BodyShort, Detail, HStack, Modal, Tag, VStack } from '@navikt/ds-react'
import { Chat2Icon, PersonCircleIcon, PersonGroupIcon, TasklistIcon } from '@navikt/aksel-icons'
import { useAuth } from '../context/AuthContext'
import { EditableText, InfoRow, useSerializedUserSave } from './utils/ProfileFields'

const ProfileModal = ({ onClose }: { onClose: () => void }) => {
    const { user, refreshUser } = useAuth()

    const { save: saveField, saving } = useSerializedUserSave(user, refreshUser)

    const groups = Array.from(
        new Set([...(user.groups ?? []).map((g) => g.name), ...(user.group_roles ?? []).map((gr) => gr.group_name)].filter(Boolean))
    )
    const roles = Array.from(new Set((user.roles ?? []).map((r) => r.title).filter(Boolean)))

    return (
        <Modal
            open
            onClose={onClose}
            header={{ heading: user.name ?? 'Min profil', label: 'Min profil', size: 'small' }}
            width="small"
            closeOnBackdropClick
        >
            <Modal.Body>
                <VStack gap="space-16">
                    <InfoRow icon={<PersonCircleIcon />} label="Ressursnummer">
                        <BodyShort size="small">{user.id?.toUpperCase()}</BodyShort>
                        {user.email && <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{user.email}</Detail>}
                    </InfoRow>
                    {(groups.length > 0 || roles.length > 0) && (
                        <InfoRow icon={<PersonGroupIcon />} label="Vaktlag og roller">
                            <HStack gap="space-4" wrap>
                                {groups.map((g) => (
                                    <Tag key={g} size="xsmall" variant="moderate" data-color="info">
                                        {g}
                                    </Tag>
                                ))}
                                {roles.map((r) => (
                                    <Tag key={r} size="xsmall" variant="outline" data-color="neutral">
                                        {r}
                                    </Tag>
                                ))}
                            </HStack>
                        </InfoRow>
                    )}
                    <InfoRow icon={<Chat2Icon />} label="Kontaktinfo">
                        <EditableText
                            label="Kontaktinfo"
                            value={user.contact_info ?? ''}
                            editable
                            onSave={saveField('contact_info')}
                            disabled={saving}
                        />
                    </InfoRow>
                    <InfoRow icon={<TasklistIcon />} label="Beskrivelse">
                        <EditableText
                            label="Beskrivelse"
                            value={user.description ?? ''}
                            editable
                            onSave={saveField('description')}
                            disabled={saving}
                        />
                    </InfoRow>
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                        Kontaktinfo og beskrivelse vises for andre når de åpner vaktene dine i tidslinja.
                    </Detail>
                </VStack>
            </Modal.Body>
        </Modal>
    )
}

export default ProfileModal
