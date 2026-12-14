import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

export interface ManualFieldConfig<T extends string = string> {
    id: string;
    key: T;
    label: string;
    maxLength?: number;
    type?: string;
    inputMode?: 'numeric';
    padTo?: number;
    allowedChars?: string;
    nonZero?: boolean;
    max?: number;
    minDate?: string;
    maxDate?: string;
    /** For an empty date box: the date (YYYY-MM-DD) whose month the calendar opens on, instead of today's. */
    calendarDate?: string;
    wrapStyle?: CSSProperties;
    inputStyle?: CSSProperties;
    breakAfter?: boolean;
    readOnly?: boolean;
    /** Can't be typed in, only filled by picking from its options list. */
    selectOnly?: boolean;
    isKey?: boolean;
    options?: { value: string; label: string }[];
    optionsButton?: boolean;
    accept?: (value: string) => boolean;
    onEnter?: (value: string) => void;
    labelLeft?: boolean;
    autoComplete?: string;
}

// Sets what the box shows without React's value tracking noticing, so the form keeps its own value
// and picking any day, even the one shown, still reaches onChange.
const showInBox = (input: HTMLInputElement, value: string) =>
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);

interface ManualFieldProps<T extends string> {
    config: ManualFieldConfig<T>;
    value: string;
    onChange: (value: string) => void;
    readOnly?: boolean;
}

export function ManualField<T extends string>({ config, value, onChange, readOnly }: ManualFieldProps<T>) {
    const [open, setOpen] = useState(false);
    const locked = config.readOnly || readOnly;
    const options = config.options ?? [];
    const showOptions = open && !locked && options.length > 0;
    // Opción resaltada con las flechas arriba / abajo; mientras no se mueva, la del valor actual.
    const [marcada, setMarcada] = useState<number | null>(null);
    const resaltada = marcada ?? options.findIndex((option) => option.value === value);
    const listaRef = useRef<HTMLUListElement>(null);
    useEffect(() => {
        if (showOptions && resaltada >= 0) listaRef.current?.children[resaltada]?.scrollIntoView({ block: 'nearest' });
    }, [showOptions, resaltada]);
    const cierra = () => {
        setOpen(false);
        setMarcada(null);
    };
    // A password box isn't controlled: React would copy the typed text into the HTML as value="…",
    // readable in the browser's Elements panel. Only the DOM property is set, and only when the form changes it.
    const oculto = config.type === 'password';
    const ref = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => {
        if (oculto && ref.current && ref.current.value !== value) ref.current.value = value;
    }, [oculto, value]);

    const input = (
        <input
            ref={ref}
            id={config.id}
            className={`stc-field-input${config.selectOnly && !locked ? ' stc-field-select-only' : ''}`}
            type={config.type ?? 'text'}
            inputMode={config.inputMode}
            maxLength={config.maxLength}
            min={config.minDate}
            max={config.maxDate}
            readOnly={locked || config.selectOnly}
            value={oculto ? undefined : value}
            onChange={(e) => {
                let next = e.target.value;
                if (config.inputMode === 'numeric') next = next.replace(/\D/g, '');
                if (config.nonZero) next = next.replace(/^0+/, '');
                if (config.max !== undefined && Number(next) > config.max) return;
                const { allowedChars } = config;
                if (allowedChars) {
                    next = [...next].filter((c) => allowedChars.includes(c.toUpperCase())).join('');
                }
                if (config.accept && next && !config.accept(next)) return;
                onChange(next);
            }}
            onFocus={() => setOpen(true)}
            onClick={(e) => {
                setOpen(true);
                // The browser's calendar opens on the box's month, so an empty box briefly shows calendarDate.
                if (config.type !== 'date' || value || !config.calendarDate || locked) return;
                const box = e.currentTarget;
                showInBox(box, config.calendarDate);
                e.preventDefault();
                try {
                    box.showPicker();
                } catch {
                    showInBox(box, '');
                }
            }}
            onKeyDown={(e) => {
                if (e.key === 'Escape') cierra();
                // Flecha abajo / arriba recorren la lista de opciones (abajo la abre si está cerrada).
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length > 0 && !locked) {
                    e.preventDefault();
                    setOpen(true);
                    if (!showOptions) return;
                    const paso = e.key === 'ArrowDown' ? 1 : -1;
                    setMarcada(Math.min(options.length - 1, Math.max(0, resaltada + paso)));
                    return;
                }
                // Enter con una opción resaltada con las flechas la elige; un segundo Enter pasa a la siguiente caja.
                if (e.key === 'Enter' && showOptions && marcada !== null) {
                    e.preventDefault();
                    onChange(options[marcada].value);
                    cierra();
                    return;
                }
                if (e.key === 'Enter' && config.onEnter) {
                    e.preventDefault();
                    config.onEnter(value);
                }
            }}
            onBlur={(e) => {
                if (config.type === 'date' && !value) showInBox(e.currentTarget, '');
                cierra();
                if (config.max !== undefined && value && Number(value) < 1) onChange('');
                else if (config.padTo && value) onChange(value.padStart(config.padTo, '0'));
            }}
            style={config.inputStyle}
            autoComplete={config.autoComplete ?? (config.options ? 'off' : undefined)}
        />
    );

    return (
        <div
            className={`stc-manual-field${config.labelLeft ? ' stc-manual-field-label-left' : ''}`}
            style={config.labelLeft ? { ...config.wrapStyle, flex: '0 0 auto' } : config.wrapStyle}
        >
            <label className="stc-field-label" htmlFor={config.id}>
                {config.label}
            </label>
            {config.optionsButton ? (
                <div className="stc-field-combo">
                    {input}
                    <button
                        type="button"
                        className="stc-field-arrow"
                        aria-label={`Lista de ${config.label || 'opciones'}`}
                        tabIndex={-1}
                        disabled={locked}
                        onMouseDown={(e) => {
                            e.preventDefault();
                            document.getElementById(config.id)?.focus();
                            setOpen((wasOpen) => !wasOpen);
                            setMarcada(null);
                        }}
                    >
                        ▼
                    </button>
                </div>
            ) : (
                input
            )}
            {showOptions && (
                <ul ref={listaRef} className="stc-field-options">
                    {options.map((option, i) => (
                        <li
                            key={option.value}
                            className={i === resaltada ? 'stc-field-option-active' : undefined}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                onChange(option.value);
                                cierra();
                            }}
                        >
                            <span className="stc-field-option-value">{option.value}</span> {option.label}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

interface ManualFieldsProps<T extends string> {
    fields: ManualFieldConfig<T>[];
    form: Record<T, string>;
    onChange: (key: T, value: string) => void;
    className?: string;
    lockValues?: boolean;
}

export function ManualFields<T extends string>({ fields, form, onChange, className, lockValues }: ManualFieldsProps<T>) {
    return (
        <div className={className ?? 'stc-manual-fields'}>
            {fields.map((config) => (
                <Fragment key={config.key}>
                    <ManualField
                        config={config}
                        value={form[config.key]}
                        onChange={(value) => onChange(config.key, value)}
                        readOnly={lockValues && !config.isKey}
                    />
                    {config.breakAfter && <div className="stc-field-break" />}
                </Fragment>
            ))}
        </div>
    );
}
