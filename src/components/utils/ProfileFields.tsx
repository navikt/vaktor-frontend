import { ReactNode, useRef, useState } from 'react'
import { Alert, BodyShort, Button, Detail, HStack, Textarea, VStack } from '@navikt/ds-react'
import { PencilIcon } from '@navikt/aksel-icons'
import { User } from '../../types/types'

export const InfoRow = ({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) => (
    <HStack gap="space-12" align="start" wrap={false}>
        <span
            aria-hidden
            style={{
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                width: 36,
                height: 36,
                borderRadius: '50%',
                fontSize: 20,
                background: 'var(--ax-bg-neutral-soft)',
                color: 'var(--ax-text-neutral-subtle)',
            }}
        >
            {icon}
        </span>
        <VStack gap="space-2" style={{ minWidth: 0, flex: 1 }}>
            <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{label}</Detail>
            {children}
        </VStack>
    </HStack>
)

export const EditableText = ({
    label,
    value,
    editable,
    onSave,
    disabled = false,
}: {
    label: string
    value: string
    editable: boolean
    onSave: (value: string) => Promise<void>
    disabled?: boolean
}) => {
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState(value)
    const [current, setCurrent] = useState(value)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    if (editing) {
        return (
            <VStack gap="space-8">
                <Textarea label={label} hideLabel size="small" value={draft} onChange={(e) => setDraft(e.target.value)} minRows={2} />
                {error && (
                    <Alert variant="error" size="small">
                        {error}
                    </Alert>
                )}
                <HStack gap="space-8">
                    <Button
                        size="xsmall"
                        loading={saving}
                        disabled={disabled && !saving}
                        onClick={async () => {
                            setSaving(true)
                            setError(null)
                            try {
                                await onSave(draft)
                                setCurrent(draft)
                                setEditing(false)
                            } catch {
                                setError('Klarte ikke å lagre. Prøv igjen.')
                            } finally {
                                setSaving(false)
                            }
                        }}
                    >
                        Lagre
                    </Button>
                    <Button
                        size="xsmall"
                        variant="tertiary"
                        disabled={saving}
                        onClick={() => {
                            setDraft(current)
                            setError(null)
                            setEditing(false)
                        }}
                    >
                        Avbryt
                    </Button>
                </HStack>
            </VStack>
        )
    }

    return (
        <HStack gap="space-8" align="start" justify="space-between" wrap={false}>
            <BodyShort size="small" style={{ whiteSpace: 'pre-wrap', color: current ? undefined : 'var(--ax-text-neutral-subtle)' }}>
                {current || 'Ikke oppgitt'}
            </BodyShort>
            {editable && (
                <Button
                    size="xsmall"
                    variant="tertiary"
                    data-color="neutral"
                    icon={<PencilIcon title={`Rediger ${label.toLowerCase()}`} />}
                    disabled={disabled}
                    onClick={() => {
                        setDraft(current)
                        setEditing(true)
                    }}
                />
            )}
        </HStack>
    )
}

export const updateUser = async (user: User) => {
    const response = await fetch('/api/update_user/', { method: 'PUT', body: JSON.stringify(user) })
    if (!response.ok) throw new Error(`Status ${response.status}`)
}

type EditableField = 'contact_info' | 'description'

/** Lagrer ett felt om gangen, alltid oppå siste lagrede versjon, så samtidige lagringer ikke overskriver hverandre. */
export const useSerializedUserSave = (initial: User, onSaved?: (user: User) => void | Promise<void>) => {
    const latest = useRef(initial)
    const queue = useRef<Promise<void>>(Promise.resolve())
    const [pending, setPending] = useState(0)

    const save = (field: EditableField) => (value: string) => {
        setPending((n) => n + 1)
        const run = queue.current.then(async () => {
            const next = { ...latest.current, [field]: value }
            await updateUser(next)
            latest.current = next
            await onSaved?.(next)
        })
        queue.current = run.catch(() => {})
        return run.finally(() => setPending((n) => n - 1))
    }

    return { save, saving: pending > 0 }
}
