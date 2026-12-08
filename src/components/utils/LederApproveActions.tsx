import { useState } from 'react'
import { Alert, BodyShort, Button, Detail, HStack, Modal, VStack } from '@navikt/ds-react'
import { ArrowUndoIcon, CheckmarkIcon } from '@navikt/aksel-icons'
import { Schedules, User } from '../../types/types'
import { hasAnyRole, hasGlobalRole, hasRoleInGroup } from '../../utils/roles'

export type ApproveState = {
    isOwn: boolean
    canApprove: boolean
    canDisprove: boolean
    needsConfirm: boolean
    onBehalfOf: 'vakthaver' | 'vaktsjef' | null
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

/**
 * Godkjenning på vegne av noen andre, f.eks. ved sykdom eller annet fravær.
 * Speiler backend (vaktor-plan approve_schedule): global personalleder og leveranseleder i vaktlaget
 * kan godkjenne både vakthavers (status 0) og vaktsjefs (status 1) steg.
 */
export const canApproveOnBehalf = (vakt: Schedules, user: User): boolean => {
    if (!canLeadSchedule(vakt, user)) return false
    if (vakt.approve_level !== 0 && vakt.approve_level !== 1) return false
    return hasGlobalRole(user, ['personalleder']) || hasRoleInGroup(user, vakt.group_id, ['leveranseleder'])
}

export const getApproveState = (vakt: Schedules, user: User): ApproveState => {
    const level = vakt.approve_level
    const isOwn = vakt.user_id.toLowerCase() === user.id.toLowerCase()
    const latest = vakt.cost.length > 0 ? vakt.cost[vakt.cost.length - 1] : undefined
    const hasKoststed = !!user.bdm_koststeder && !!latest && user.bdm_koststeder.includes(latest.koststed)
    const notFinished = vakt.end_timestamp > Date.now() / 1000
    const isPrimary = hasApprovalRole(vakt, user)
    const hasRole = isPrimary || canApproveOnBehalf(vakt, user)
    const onBehalfOf = isOwn ? null : level === 0 ? 'vakthaver' : level === 1 && !isPrimary && hasRole ? 'vaktsjef' : null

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
        needsConfirm: onBehalfOf !== null,
        onBehalfOf,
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
        <Modal
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            portal
            width="small"
            header={{ heading: `Godkjenn på vegne av ${state.onBehalfOf ?? 'vakthaver'}` }}
        >
            <Modal.Body>
                <VStack gap="space-12">
                    <BodyShort weight="semibold">
                        {vakt.user.name} · {vakt.group.name}
                    </BodyShort>
                    <BodyShort>
                        {state.onBehalfOf === 'vaktsjef'
                            ? 'Perioden venter på godkjenning fra vaktsjef i vaktlaget. Du er ikke vaktsjef her, så du godkjenner på vegne av vaktsjef. Perioden sendes deretter til utregning.'
                            : 'Vakthaver har ikke godkjent perioden selv. Du godkjenner på vegne av vakthaver.'}
                    </BodyShort>
                    <Alert variant="warning" size="small">
                        Bruk dette bare når {state.onBehalfOf ?? 'vakthaver'} ikke kan godkjenne selv, for eksempel ved sykdom eller annet fravær.
                        Godkjenningen registreres på deg.
                    </Alert>
                    <BodyShort>Er du sikker på at du vil godkjenne på vegne av {state.onBehalfOf ?? 'vakthaver'}?</BodyShort>
                </VStack>
            </Modal.Body>
            <Modal.Footer>
                <Button
                    loading={loading}
                    onClick={async () => {
                        await onApprove(vakt.id)
                        setConfirmOpen(false)
                    }}
                >
                    Ja, godkjenn på vegne av {state.onBehalfOf ?? 'vakthaver'}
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
                    aria-label={`${state.label}${state.onBehalfOf ? ` på vegne av ${state.onBehalfOf}` : ''}: ${vakt.user.name}`}
                    title={state.onBehalfOf ? `Godkjenn på vegne av ${state.onBehalfOf}` : undefined}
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
                        <Button
                            size="small"
                            variant={state.onBehalfOf ? 'secondary' : 'primary'}
                            data-color="success"
                            icon={<CheckmarkIcon aria-hidden />}
                            loading={loading}
                            onClick={approve}
                        >
                            {state.onBehalfOf ? `Godkjenn på vegne av ${state.onBehalfOf}` : state.label}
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
            {state.canApprove && state.onBehalfOf && (
                <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>
                    {state.onBehalfOf === 'vaktsjef'
                        ? 'Du er ikke vaktsjef i vaktlaget. Kan brukes ved sykdom eller annet fravær.'
                        : 'Vakthaver har ikke godkjent selv.'}
                </Detail>
            )}
            {confirmModal}
        </VStack>
    )
}

export default LederApproveActions
