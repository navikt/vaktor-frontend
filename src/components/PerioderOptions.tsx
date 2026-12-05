import { Dispatch } from 'react'
import moment from 'moment'
import { Schedules, User } from '../types/types'
import { BodyShort, Button, Detail, HStack, Table, Tag } from '@navikt/ds-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DragVerticalIcon, TrashIcon } from '@navikt/aksel-icons'

type Props = { member: User; setItemData: Dispatch<User[]>; itemData: User[]; index: number; lastVakt?: Schedules; color?: string }

const PerioderOptions = ({ member, setItemData, itemData, index, lastVakt, color }: Props) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: member.ressursnummer })

    const handleRemove = (e: React.MouseEvent) => {
        e.stopPropagation()
        const remaining = itemData.filter((user) => user.ressursnummer !== member.ressursnummer)
        const visibleOrder = remaining
            .filter((user) => user.group_order_index !== 100)
            .sort((x, y) => x.group_order_index! - y.group_order_index!)
            .map((user) => user.ressursnummer)
        const updated = remaining.map((user) =>
            user.group_order_index === 100 ? user : { ...user, group_order_index: visibleOrder.indexOf(user.ressursnummer) + 1 }
        )
        setItemData(updated)
    }

    return (
        <Table.Row
            ref={setNodeRef}
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
                opacity: isDragging ? 0.6 : 1,
                cursor: isDragging ? 'grabbing' : 'grab',
                touchAction: 'none',
                background: isDragging ? 'var(--ax-bg-accent-soft)' : undefined,
            }}
            {...attributes}
            {...listeners}
        >
            <Table.DataCell style={{ boxShadow: color ? `inset 4px 0 0 ${color}` : undefined }}>
                <HStack gap="space-4" align="center" wrap={false}>
                    <DragVerticalIcon title="Dra for å endre rekkefølge" style={{ color: 'var(--ax-text-neutral-subtle)' }} />
                    <BodyShort size="small" weight="semibold">
                        {index + 1}
                    </BodyShort>
                </HStack>
            </Table.DataCell>
            <Table.DataCell>
                <HStack gap="space-8" align="center" wrap={false}>
                    {color && <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0 }} />}
                    <div>
                        <BodyShort size="small" weight="semibold">
                            {member.name}
                        </BodyShort>
                        <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>{member.id?.toUpperCase()}</Detail>
                    </div>
                </HStack>
            </Table.DataCell>
            <Table.DataCell>
                {lastVakt ? (
                    <Detail style={{ fontVariantNumeric: 'tabular-nums' }}>
                        Uke {moment.unix(lastVakt.start_timestamp).isoWeek()} · {moment.unix(lastVakt.start_timestamp).format('DD.MM.YY')}
                    </Detail>
                ) : (
                    <Detail style={{ color: 'var(--ax-text-neutral-subtle)' }}>Ingen nylig</Detail>
                )}
            </Table.DataCell>
            <Table.DataCell>
                {member.role && (
                    <Tag size="xsmall" variant="outline" data-color="neutral">
                        {member.role}
                    </Tag>
                )}
            </Table.DataCell>
            <Table.DataCell align="right">
                <Button
                    size="xsmall"
                    variant="tertiary"
                    data-color="danger"
                    icon={<TrashIcon title={`Fjern ${member.name} fra perioden`} />}
                    onClick={handleRemove}
                    onPointerDown={(e) => e.stopPropagation()}
                />
            </Table.DataCell>
        </Table.Row>
    )
}

export default PerioderOptions
