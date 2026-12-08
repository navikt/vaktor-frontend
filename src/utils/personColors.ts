export const PERSON_PALETTE = [
    'accent',
    'warning',
    'success',
    'meta-purple',
    'brand-magenta',
    'meta-lime',
    'danger',
    'brand-beige',
    'info',
    'brand-blue',
]

export const personColor = (index: number) =>
    index < 0 ? 'var(--ax-border-neutral-subtle)' : `var(--ax-bg-${PERSON_PALETTE[index % PERSON_PALETTE.length]}-strong)`
