import { BodyShort, CopyButton, Detail, HStack, Link, Modal, Tag, VStack } from '@navikt/ds-react'
import { PhoneIcon } from '@navikt/aksel-icons'

type Props = { onClose: () => void; groupName: string; groupType?: string; groupTelephone?: string; color?: string }

const GroupDetailsModal = ({ onClose, groupName, groupType, groupTelephone, color }: Props) => {
    const phone = groupTelephone && groupTelephone !== '??' ? groupTelephone : null
    const type = groupType === 'Midlertidlig' ? 'Midlertidig' : groupType

    return (
        <Modal open onClose={onClose} header={{ heading: groupName, label: 'Vaktlag', size: 'small' }} width="small" closeOnBackdropClick>
            <Modal.Body>
                <VStack
                    gap="space-16"
                    style={{ borderLeft: color ? `6px solid ${color}` : undefined, paddingLeft: color ? 'var(--ax-space-16)' : 0 }}
                >
                    {type && (
                        <VStack gap="space-4">
                            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Vakttype</Detail>
                            <div>
                                <Tag size="small" variant="moderate" data-color={type === 'Midlertidig' ? 'meta-purple' : 'neutral'}>
                                    {type}
                                </Tag>
                            </div>
                        </VStack>
                    )}
                    <VStack gap="space-4">
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Vaktnummer</Detail>
                        {phone ? (
                            <HStack gap="space-6" align="center">
                                <PhoneIcon aria-hidden />
                                <Link href={`tel:+47${phone.replace(/\s/g, '')}`}>(+47) {phone}</Link>
                                <CopyButton size="xsmall" copyText={phone} title="Kopier vaktnummer" />
                            </HStack>
                        ) : (
                            <BodyShort size="small" style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                                Ikke oppgitt
                            </BodyShort>
                        )}
                    </VStack>
                </VStack>
            </Modal.Body>
        </Modal>
    )
}

export default GroupDetailsModal
