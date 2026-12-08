export const downloadCalendar = async (url: string, filename: string): Promise<boolean> => {
    try {
        const response = await fetch(url)
        if (!response.ok) return false
        const blob = new Blob([await response.text()], { type: 'text/calendar' })
        const href = window.URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = href
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.URL.revokeObjectURL(href)
        return true
    } catch {
        return false
    }
}
