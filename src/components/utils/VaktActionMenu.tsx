import { useState } from 'react'
import { ActionMenu, BodyShort, Button, Modal } from '@navikt/ds-react'
import { ChatAddIcon, MenuElipsisVerticalIcon, PencilIcon, TasklistStartIcon, TrashIcon } from '@navikt/aksel-icons'
import { Schedules } from '../../types/types'

const STATUS_LABELS: Record<number, string> = {
    0: 'Trenger godkjenning',
    1: 'Godkjent av ansatt',
    2: 'Venter på utregning',
    3: 'Godkjent av vaktsjef',
    4: 'Godkjent av BDM',
    5: 'Overført til lønn',
    6: 'Venter på diff-utregning',
    7: 'Diff utregnet',
    8: 'Overført etter rekjøring',
    99: 'Ingen tid',
}

type Confirm = { type: 'status'; level: number } | { type: 'delete' } | null

type Props = {
    vakt: Schedules
    isAdmin: boolean
    loading: boolean
    onEdit: () => void
    onAddAudit: () => void
    onSetStatus: (level: number) => Promise<void>
    onDelete: () => Promise<void>
}

const VaktActionMenu = ({ vakt, isAdmin, loading, onEdit, onAddAudit, onSetStatus, onDelete }: Props) => {
    const [confirm, setConfirm] = useState<Confirm>(null)
    const [busy, setBusy] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)

    const ask = (next: Confirm) => {
        setMenuOpen(false)
        setConfirm(next)
    }
    const locked = !isAdmin && vakt.approve_level > 0

    const runConfirmed = async () => {
        if (!confirm) return
        setBusy(true)
        try {
            if (confirm.type === 'status') await onSetStatus(confirm.level)
            else await onDelete()
        } finally {
            setBusy(false)
            setConfirm(null)
        }
    }

    return (
        <>
            <ActionMenu open={menuOpen} onOpenChange={setMenuOpen}>
                <ActionMenu.Trigger>
                    <Button
                        size="small"
                        variant="tertiary"
                        data-color="neutral"
                        icon={<MenuElipsisVerticalIcon title={`Handlinger for ${vakt.user.name}`} />}
                    />
                </ActionMenu.Trigger>
                <ActionMenu.Content align="end">
                    <ActionMenu.Sub>
                        <ActionMenu.SubTrigger icon={<TasklistStartIcon />}>Endre status</ActionMenu.SubTrigger>
                        <ActionMenu.SubContent>
                            <ActionMenu.RadioGroup
                                label="Status"
                                value={String(vakt.approve_level)}
                                onValueChange={(value) => {
                                    const level = Number(value)
                                    if (level !== vakt.approve_level) ask({ type: 'status', level })
                                }}
                            >
                                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                                    <ActionMenu.RadioItem key={value} value={value}>
                                        {value} – {label}
                                    </ActionMenu.RadioItem>
                                ))}
                            </ActionMenu.RadioGroup>
                        </ActionMenu.SubContent>
                    </ActionMenu.Sub>
                    <ActionMenu.Item icon={<PencilIcon />} disabled={locked} onSelect={onEdit}>
                        Gjør endringer
                    </ActionMenu.Item>
                    <ActionMenu.Item icon={<ChatAddIcon />} onSelect={onAddAudit}>
                        Legg til audit
                    </ActionMenu.Item>
                    <ActionMenu.Divider />
                    <ActionMenu.Item icon={<TrashIcon />} variant="danger" disabled={locked || loading} onSelect={() => ask({ type: 'delete' })}>
                        Slett vakt
                    </ActionMenu.Item>
                </ActionMenu.Content>
            </ActionMenu>

            <Modal
                open={confirm !== null}
                onClose={() => setConfirm(null)}
                width="small"
                header={{ heading: confirm?.type === 'delete' ? 'Slett vakt' : 'Endre status' }}
            >
                <Modal.Body>
                    <BodyShort spacing>
                        {vakt.user.name} · {vakt.group.name}
                    </BodyShort>
                    {confirm?.type === 'status' && (
                        <BodyShort>
                            Endre status fra <b>{STATUS_LABELS[vakt.approve_level] ?? vakt.approve_level}</b> til{' '}
                            <b>{STATUS_LABELS[confirm.level] ?? confirm.level}</b>?
                        </BodyShort>
                    )}
                    {confirm?.type === 'delete' && (
                        <BodyShort>
                            Sletting av perioden kan ikke angres. Vakt-ID: <code>{vakt.id}</code>
                        </BodyShort>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant={confirm?.type === 'delete' ? 'danger' : 'primary'} loading={busy} onClick={runConfirmed}>
                        {confirm?.type === 'delete' ? 'Slett vakt' : 'Endre status'}
                    </Button>
                    <Button variant="tertiary" onClick={() => setConfirm(null)} disabled={busy}>
                        Avbryt
                    </Button>
                </Modal.Footer>
            </Modal>
        </>
    )
}

export default VaktActionMenu
