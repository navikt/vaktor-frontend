import { useState } from 'react'
import { Alert, Button, Loader, Modal, Table } from '@navikt/ds-react'

const SKIP_REASON_LABELS: Record<string, string> = {
    too_few_costs: 'Mangler diff (færre enn to kostberegninger)',
    wrong_approve_level: 'Feil status (ikke "Utregning fullført med diff")',
    no_approver: 'Mangler godkjenning (ingen BDM-/vaktsjef-audit)',
}

interface DiffPreviewIncluded {
    schedule_id: string
    user_name: string
    koststed: string
    diff: string
}

interface DiffPreviewSkipped {
    schedule_id: string
    reason: string
}

interface DiffPreview {
    included: DiffPreviewIncluded[]
    skipped: DiffPreviewSkipped[]
    total_diff: string
    included_count: number
    skipped_count: number
}

export const usePr28File = (onGenerated: (data: unknown) => void) => {
    const [openState, setOpenState] = useState(false)
    const [fileType, setFileType] = useState(0)
    const [isLoading, setIsLoading] = useState(false)
    const [responseError, setResponseError] = useState('')
    const [diffPreview, setDiffPreview] = useState<DiffPreview | null>(null)
    const [previewLoading, setPreviewLoading] = useState(false)
    const [previewError, setPreviewError] = useState<string | null>(null)
    const [scheduleIds, setScheduleIds] = useState<string[]>([])

    const generateFile = async (ids: string[], type: number) => {
        try {
            const response = await fetch(`/api/generate_transactions?file_type=${type}`, { method: 'POST', body: JSON.stringify(ids) })
            if (!response.ok) {
                const rText = await response.json()
                // 409: en annen pod/bruker kjører allerede en diff-kjøring
                setResponseError(rText.detail || rText.message || 'Noe gikk galt under generering av fil')
                return
            }

            const blob = await response.blob()
            const contentDisposition = response.headers.get('Content-Disposition')
            const filename = contentDisposition?.match(/filename="(.+)"/)?.[1] ?? 'downloaded-file.txt'

            const url = window.URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.setAttribute('download', filename)
            document.body.appendChild(link)
            link.click()
            link.remove()
            window.URL.revokeObjectURL(url)

            setOpenState(false)
            setDiffPreview(null)
            onGenerated({ filename })
        } catch (error) {
            console.error(error)
            setResponseError('Nettverksfeil under generering av fil')
        } finally {
            setIsLoading(false)
        }
    }

    // Forhåndsvisning gjelder kun diff-fil (fileType 2). Ordinær kjøring har ingen preview-endepunkt.
    const open = async (type: 1 | 2, ids: string[]) => {
        setScheduleIds(ids)
        setFileType(type)
        setResponseError('')
        setOpenState(true)
        setDiffPreview(null)
        setPreviewError(null)
        if (type !== 2) return

        setPreviewLoading(true)
        try {
            const r = await fetch('/api/preview_transactions_diff', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(ids),
            })
            if (!r.ok) {
                const err = await r.json()
                setPreviewError(err.message || 'Kunne ikke hente forhåndsvisning')
            } else {
                setDiffPreview(await r.json())
            }
        } catch {
            setPreviewError('Nettverksfeil under forhåndsvisning')
        } finally {
            setPreviewLoading(false)
        }
    }

    const modal = (
        <Modal
            open={openState}
            onClose={() => setOpenState(false)}
            header={{ heading: fileType === 2 ? 'Forhåndsvis diff-fil' : 'Bekreft generering av pr28-fil' }}
            width={fileType === 2 ? 700 : 450}
        >
            <Modal.Body>
                {responseError && (
                    <Alert variant="error" style={{ marginBottom: '1rem' }}>
                        {responseError}
                    </Alert>
                )}

                {fileType === 2 ? (
                    <>
                        {previewLoading && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Loader size="small" /> Henter forhåndsvisning...
                            </div>
                        )}
                        {previewError && <Alert variant="error">{previewError}</Alert>}
                        {!previewLoading && !previewError && diffPreview && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
                                    <div>
                                        <b>Blir med i fila:</b> {diffPreview.included_count}
                                    </div>
                                    <div>
                                        <b>Hoppes over:</b> {diffPreview.skipped_count}
                                    </div>
                                    <div>
                                        <b>Total diff:</b> {Number(diffPreview.total_diff).toLocaleString('no-NO', { minimumFractionDigits: 2 })}
                                    </div>
                                </div>

                                {diffPreview.skipped_count > 0 && (
                                    <Alert variant="warning" size="small">
                                        {diffPreview.skipped_count} vakt(er) blir <b>ikke</b> med i fila. Se «Hoppes over» under.
                                    </Alert>
                                )}

                                {diffPreview.included_count > 0 && (
                                    <div>
                                        <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Blir med ({diffPreview.included_count})</div>
                                        <div
                                            style={{
                                                maxHeight: '200px',
                                                overflowY: 'auto',
                                                border: '1px solid var(--ax-border-neutral-subtle)',
                                                borderRadius: '4px',
                                            }}
                                        >
                                            <Table size="small" zebraStripes>
                                                <Table.Header>
                                                    <Table.Row>
                                                        <Table.HeaderCell>Navn</Table.HeaderCell>
                                                        <Table.HeaderCell>Koststed</Table.HeaderCell>
                                                        <Table.HeaderCell align="right">Diff</Table.HeaderCell>
                                                    </Table.Row>
                                                </Table.Header>
                                                <Table.Body>
                                                    {diffPreview.included.map((row) => (
                                                        <Table.Row key={row.schedule_id}>
                                                            <Table.DataCell>{row.user_name}</Table.DataCell>
                                                            <Table.DataCell>{row.koststed || '—'}</Table.DataCell>
                                                            <Table.DataCell align="right">
                                                                {Number(row.diff).toLocaleString('no-NO', { minimumFractionDigits: 2 })}
                                                            </Table.DataCell>
                                                        </Table.Row>
                                                    ))}
                                                </Table.Body>
                                            </Table>
                                        </div>
                                    </div>
                                )}

                                {diffPreview.skipped_count > 0 && (
                                    <div>
                                        <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Hoppes over ({diffPreview.skipped_count})</div>
                                        <div
                                            style={{
                                                maxHeight: '160px',
                                                overflowY: 'auto',
                                                border: '1px solid var(--ax-border-neutral-subtle)',
                                                borderRadius: '4px',
                                            }}
                                        >
                                            <Table size="small" zebraStripes>
                                                <Table.Header>
                                                    <Table.Row>
                                                        <Table.HeaderCell>Vakt-ID</Table.HeaderCell>
                                                        <Table.HeaderCell>Grunn</Table.HeaderCell>
                                                    </Table.Row>
                                                </Table.Header>
                                                <Table.Body>
                                                    {diffPreview.skipped.map((row) => (
                                                        <Table.Row key={row.schedule_id}>
                                                            <Table.DataCell style={{ fontFamily: 'monospace', fontSize: '0.8em' }}>
                                                                {row.schedule_id}
                                                            </Table.DataCell>
                                                            <Table.DataCell>{SKIP_REASON_LABELS[row.reason] || row.reason}</Table.DataCell>
                                                        </Table.Row>
                                                    ))}
                                                </Table.Body>
                                            </Table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <p>
                        Er du sikker på at du vil generere pr28-fil (ordinær kjøring) for <b>{scheduleIds.length}</b> vakt(er)?
                    </p>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button
                    variant="danger"
                    loading={isLoading}
                    disabled={
                        isLoading ||
                        !fileType ||
                        (fileType === 2 && (previewLoading || !!previewError || !diffPreview || diffPreview.included_count === 0))
                    }
                    onClick={() => {
                        setIsLoading(true)
                        generateFile(scheduleIds, fileType)
                    }}
                >
                    {fileType === 2 ? 'Last opp til ØT' : 'Generer fil nå!'}
                </Button>
                <Button variant="tertiary" onClick={() => setOpenState(false)} disabled={isLoading}>
                    Avbryt
                </Button>
            </Modal.Footer>
        </Modal>
    )

    return { open, isLoading, modal }
}
