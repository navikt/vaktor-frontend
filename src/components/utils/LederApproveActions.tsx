import { useState } from 'react'
import { BodyShort, Button, Detail, HStack, Modal, VStack } from '@navikt/ds-react'
import { ArrowUndoIcon, CheckmarkIcon } from '@navikt/aksel-icons'
import { Schedules, User } from '../../types/types'

export type ApproveState = {
    isOwn: boolean
    canApprove: boolean
    canDisprove: boolean
    needsConfirm: boolean
    label: string
    reason: string | null
}

export const getApproveState = (vakt: Schedules, user: User): ApproveState => {
    const level = vakt.approve_level
    const isOwn = vakt.user_id.toLowerCase() === user.id.toLowerCase()
    const latest = vakt.cost.length > 0 ? vakt.cost[vakt.cost.length - 1] : undefined
    const hasKoststed = !!user.bdm_koststeder && !!latest && user.bdm_koststeder.includes(latest.koststed)
    const notFinished = vakt.end_timestamp > Date.now() / 1000

    const reason = isOwn
        ? 'Du kan ikke godkjenne din egen vakt.'
        : notFinished
          ? 'Vakta er ikke ferdig ennå.'
          : level === 2
            ? 'Venter på utregning.'
            : level === 3 && !hasKoststed
              ? 'Godkjennes av BDM med tilgang til koststedet.'
              : level >= 4
                ? 'Ferdig godkjent.'
                : null

    return {
        isOwn,
        canApprove: reason === null,
        canDisprove: !isOwn && level === 1,
        needsConfirm: level === 0,
        label: level === 3 ? 'Til utbetaling' : 'Godkjenn',
        reason,
    }
}

type Props = {
    vakt: Schedules
    user: User
    loading: boolean
    onApprove: (id: string) => Promise<void>
    onDisprove: (id: string) => Promise<void>
    compact?: boolean
}

const LederApproveActions = ({ vakt, user, loading, onApprove, onDisprove, compact = false }: Props) => {
    const [confirmOpen, setConfirmOpen] = useState(false)
    const state = getApproveState(vakt, user)

    const approve = () => (state.needsConfirm ? setConfirmOpen(true) : onApprove(vakt.id))

    const confirmModal = (
        <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} width="small" header={{ heading: 'Godkjenn på vegne av vakthaver' }}>
            <Modal.Body>
                <BodyShort spacing>
                    {vakt.user.name} · {vakt.group.name}
                </BodyShort>
                <BodyShort>Vakthaver har ikke godkjent perioden selv. Er du sikker på at du vil godkjenne på vegne av vakthaver?</BodyShort>
            </Modal.Body>
            <Modal.Footer>
                <Button
                    loading={loading}
                    onClick={async () => {
                        await onApprove(vakt.id)
                        setConfirmOpen(false)
                    }}
                >
                    Godkjenn
                </Button>
                <Button variant="tertiary" onClick={() => setConfirmOpen(false)} disabled={loading}>
                    Avbryt
                </Button>
            </Modal.Footer>
        </Modal>
    )

    if (compact) {
        if (!state.canApprove) return null
        return (
            <>
                <Button
                    size="small"
                    variant={state.needsConfirm ? 'secondary' : 'primary'}
                    data-color="success"
                    icon={<CheckmarkIcon aria-hidden />}
                    loading={loading}
                    onClick={approve}
                    aria-label={`${state.label}: ${vakt.user.name}`}
                >
                    {state.label}
                </Button>
                {confirmModal}
            </>
        )
    }

    return (
        <VStack gap="space-8">
            {(state.canApprove || state.canDisprove) && (
                <HStack gap="space-8" wrap>
                    {state.canApprove && (
                        <Button size="small" data-color="success" icon={<CheckmarkIcon aria-hidden />} loading={loading} onClick={approve}>
                            {state.label}
                        </Button>
                    )}
                    {state.canDisprove && (
                        <Button
                            size="small"
                            variant="secondary"
                            data-color="danger"
                            icon={<ArrowUndoIcon aria-hidden />}
                            disabled={loading}
                            onClick={() => onDisprove(vakt.id)}
                        >
                            Avgodkjenn
                        </Button>
                    )}
                </HStack>
            )}
            {state.reason && <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{state.reason}</Detail>}
            {state.needsConfirm && state.canApprove && (
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Vakthaver har ikke godkjent selv.</Detail>
            )}
            {confirmModal}
        </VStack>
    )
}

export default LederApproveActions
