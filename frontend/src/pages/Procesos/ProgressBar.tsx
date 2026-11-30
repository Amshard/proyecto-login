/** Hidden while at 0, so it only shows while something is loading. It keeps its space, so the page doesn't shift. */
export default function ProgressBar({ value, hidden = value <= 0 }: { value: number; hidden?: boolean }) {
    const percent = Math.round(Math.min(100, Math.max(0, value)));

    return (
        <div
            className="stc-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-hidden={hidden || undefined}
            style={hidden ? { visibility: 'hidden' } : undefined}
        >
            <div className="stc-progress-fill" style={{ width: `${percent}%` }} />
        </div>
    );
}
