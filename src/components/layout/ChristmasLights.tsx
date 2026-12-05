const BULB_COLORS = ['#e53935', '#fdd835', '#43a047', '#1e88e5', '#fb8c00', '#d81b60']
const BULB_COUNT = 28

const ChristmasLights = () => (
    <div className="christmas-lights" aria-hidden>
        {Array.from({ length: BULB_COUNT }, (_, i) => (
            <span key={i} className="christmas-lights__segment">
                <svg viewBox="0 0 60 20" preserveAspectRatio="none" className="christmas-lights__wire">
                    <path d="M0 3 Q30 14 60 3" />
                </svg>
                <span
                    className="christmas-lights__bulb"
                    style={{ color: BULB_COLORS[i % BULB_COLORS.length], animationDelay: `${(i % 4) * 0.45}s` }}
                />
            </span>
        ))}
    </div>
)

export const isChristmasSeason = (date = new Date()) => date.getMonth() === 11

export default ChristmasLights
