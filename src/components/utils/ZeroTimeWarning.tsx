import { useState } from 'react'
import { BodyShort, Button, InlineMessage, Modal, VStack } from '@navikt/ds-react'
import { Schedules } from '../../types/types'

type Props = {
    vakt: Schedules
    reason: string
    onSetNoTime?: () => Promise<void>
}

const ZeroTimeWarning = ({ vakt, reason, onSetNoTime }: Props) => {
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [busy, setBusy] = useState(false)

    return (
        <VStack gap="space-4" align="start" style={{ marginTop: 'var(--ax-space-8)' }}>
            <InlineMessage status="warning" size="small">
                Ingen tid: {reason}
            </InlineMessage>
            {onSetNoTime && (
                <Button size="xsmall" variant="secondary" data-color="neutral" onClick={() => setConfirmOpen(true)}>
                    Sett status til «Ingen tid»
                </Button>
            )}
            {onSetNoTime && (
                <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} width="small" header={{ heading: 'Sett status til «Ingen tid»' }}>
                    <Modal.Body>
                        <BodyShort spacing>
                            {vakt.user.name} · {vakt.group.name}
                        </BodyShort>
                        <BodyShort>{reason} Vil du endre status til «Ingen tid» slik at perioden ikke behandles videre?</BodyShort>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button
                            loading={busy}
                            onClick={async () => {
                                setBusy(true)
                                try {
                                    await onSetNoTime()
                                } finally {
                                    setBusy(false)
                                    setConfirmOpen(false)
                                }
                            }}
                        >
                            Endre status
                        </Button>
                        <Button variant="tertiary" onClick={() => setConfirmOpen(false)} disabled={busy}>
                            Avbryt
                        </Button>
                    </Modal.Footer>
                </Modal>
            )}
        </VStack>
    )
}

export default ZeroTimeWarning
