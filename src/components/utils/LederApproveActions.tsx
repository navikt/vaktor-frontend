import { useState } from 'react'
import { BodyShort, Button, Detail, HStack, Modal, VStack } from '@navikt/ds-react'
import { ArrowUndoIcon, CheckmarkIcon } from '@navikt/aksel-icons'
import { Schedules, User } from '../../types/types'
import { hasAnyRole, hasGlobalRole, hasRoleInGroup } from '../../utils/roles'

export type ApproveState = {
    isOwn: boolean
    canApprove: boolean
    canDisprove: boolean
    needsConfirm: boolean
    label: string
    reason: string | null
}

const isVakthaverVaktsjefForGroup = (vakt: Schedules) =>
    (vakt.user.group_roles?.some((gr) => gr.group_id === vakt.group_id && gr.role?.title === 'vaktsjef') ?? false) ||
    (vakt.user.roles?.some((role) => role.title === 'vaktsjef') ?? false)

const GLOBAL_LEADER_ROLES = ['admin', 'bdm', 'okonomi', 'personalleder', 'leveranseleder']
const GROUP_LEADER_ROLES = ['vaktsjef', 'leveranseleder', 'personalleder']

/** Leder for vaktas vaktlag (eller global lederrolle). Å bare være vakthaver i vaktlaget gir ikke tilgang. */
export const canLeadSchedule = (vakt: Schedules, user: User): boolean =>
    hasGlobalRole(user, GLOBAL_LEADER_ROLES) || hasAnyRole(user, ['bdm', 'admin']) || hasRoleInGroup(user, vakt.group_id, GROUP_LEADER_ROLES)

export const hasApprovalRole = (vakt: Schedules, user: User): boolean => {
    if (!canLeadSchedule(vakt, user)) return false
    switch (vakt.approve_level) {
        case 0:
            return hasRoleInGroup(user, vakt.group_id, ['vaktsjef', 'leveranseleder'])
        case 1:
            return (
                hasRoleInGroup(user, vakt.group_id, ['vaktsjef']) ||
                (hasRoleInGroup(user, vakt.group_id, ['leveranseleder']) && isVakthaverVaktsjefForGroup(vakt))
            )
        case 3:
            return hasAnyRole(user, ['bdm'])
        default:
            return false
    }
}

export const getApproveState = (vakt: Schedules, user: User): ApproveState => {
    const level = vakt.approve_level
    const isOwn = vakt.user_id.toLowerCase() === user.id.toLowerCase()
    const latest = vakt.cost.length > 0 ? vakt.cost[vakt.cost.length - 1] : undefined
    const hasKoststed = !!user.bdm_koststeder && !!latest && user.bdm_koststeder.includes(latest.koststed)
    const notFinished = vakt.end_timestamp > Date.now() / 1000
    const hasRole = hasApprovalRole(vakt, user)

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
                : !hasRole
                  ? 'Du har ikke rollen som godkjenner dette steget.'
                  : null

    return {
        isOwn,
        canApprove: reason === null,
        canDisprove: !isOwn && level === 1 && hasRole,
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
