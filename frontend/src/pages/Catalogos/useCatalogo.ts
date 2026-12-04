import { useCallback, useEffect, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { apiErrorMessage, isNotFound, type Linea } from '../../api/catalogos';
import type { ManualFieldConfig } from '../../components/ManualField';

/** For a page unlinked from its SQL table: it starts empty, and Guardar, Modificar and Eliminar only change the page. */
export const sinTabla = async <R>(): Promise<R[]> => [];
export const soloEnPagina = { create: async () => {}, update: async () => {}, remove: async () => {} };

export function useCatalogoRows<R>(load: () => Promise<R[]>) {
    const [rows, setRows] = useState<R[]>([]);

    useEffect(() => {
        let active = true;
        load()
            .then((data) => {
                if (active) setRows(data);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [load]);

    const reload = useCallback(() => load().then(setRows), [load]);

    return [rows, setRows, reload] as const;
}

/** Click handler for Actualizar: reruns every load, with one alert if any fails. */
export const recarga = (...loads: (() => Promise<unknown>)[]) => () => {
    Promise.all(loads.map((load) => load())).catch((error: unknown) =>
        window.alert(apiErrorMessage(error, 'No se pudo actualizar la tabla.'))
    );
};

interface FormOptions<T> {
    required?: (keyof T)[];
    noUpper?: (keyof T)[];
    /** Fields left empty when a row is selected, such as a password. */
    noFill?: (keyof T)[];
    fields?: { key: string; label: string; isKey?: boolean }[];
    checks?: Partial<Record<keyof T, (value: string, form: T) => string | undefined>>;
}

export function useCatalogoForm<T extends { [K in keyof T]: string }>(empty: T, options: FormOptions<T> = {}) {
    const [form, setForm] = useState<T>(empty);
    const [selected, setSelected] = useState<object | null>(null);
    const required = options.required ?? (Object.keys(empty) as (keyof T)[]);

    const normalize = (field: keyof T, value: string) => (options.noUpper?.includes(field) ? value : value.toUpperCase());

    const updateField = (field: keyof T, value: string) => {
        setForm((prev) => ({ ...prev, [field]: normalize(field, value) }));
    };

    const clear = () => {
        setForm(empty);
        setSelected(null);
    };

    const fill = (row: object) => {
        const values = row as Record<string, unknown>;
        const next = { ...empty };
        for (const key of Object.keys(empty) as (keyof T & string)[]) {
            const value = values[key];
            if (value == null || options.noFill?.includes(key)) continue;
            const text = String(value);
            (next as Record<string, string>)[key] = /^\d{4}-\d{2}-\d{2}T/.test(text) ? text.slice(0, 10) : text;
        }
        setForm(next);
        setSelected(row);
    };

    const label = (field: keyof T) => options.fields?.find((f) => f.key === field)?.label ?? String(field);
    const keyFields = (options.fields ?? []).filter((f) => f.isKey && f.key in empty).map((f) => f.key as keyof T);

    const validate = (onlyKeys = false) => {
        const optional = (Object.keys(form) as (keyof T)[]).filter((field) => !required.includes(field));
        const fields = onlyKeys ? keyFields : [...required, ...optional];
        for (const field of fields) {
            const value = form[field].trim();
            const mustFill = onlyKeys || required.includes(field);
            const error =
                value === ''
                    ? mustFill
                        ? `El campo ${label(field)} está vacío.`
                        : undefined
                    : options.checks?.[field]?.(value, form);
            if (error) {
                window.alert(error);
                return false;
            }
        }
        return true;
    };

    const keyChange =
        <R extends object>(keys: (keyof T)[], find: (next: T) => R | undefined) =>
        (field: keyof T, value: string, patch: Partial<T> = {}) => {
            if (!keys.includes(field)) return updateField(field, value);
            const next = { ...form, ...patch, [field]: normalize(field, value) };
            const match = find(next);
            if (match) {
                fill(match);
                return updateField(field, value);
            }
            if (selected) clear();
            for (const key of keys) updateField(key, next[key]);
        };

    return { form, selected, setSelected, updateField, clear, fill, validate, keyChange };
}

type CatalogoForm<T> = ReturnType<typeof useCatalogoForm<T & { [K in keyof T]: string }>>;

export const layoutProps = <A extends object>(
    rows: unknown[],
    { selected, clear }: { selected: object | null; clear: () => void },
    actions: A
) => ({ count: rows.length, onClear: clear, editing: selected !== null, ...actions });

export const tablaProps = <R extends object>({ fill, selected }: { fill: (row: object) => void; selected: object | null }) => ({
    onRowSelect: fill as (row: R) => void,
    activeRow: selected as R | null,
});

interface Persistence<R> {
    create: (row: R) => Promise<void>;
    update?: (row: R) => Promise<void>;
    remove: (row: R) => Promise<void>;
    describe?: (row: R) => string;
    savedNote?: (row: R) => string | undefined;
    confirmDelete?: boolean;
}

async function persisted(action: Promise<void>, failure: string) {
    try {
        await action;
        return true;
    } catch (error) {
        window.alert(apiErrorMessage(error, failure));
        return false;
    }
}

const ignoreNotFound = (error: unknown) => {
    if (!isNotFound(error)) throw error;
};

export function catalogoActions<R, T extends { [K in keyof T]: string }>(
    setRows: Dispatch<SetStateAction<R[]>>,
    { form, selected, setSelected, clear, fill, validate }: CatalogoForm<T>,
    toRow: (form: T, previous?: R) => R,
    { create, update, remove, describe, savedNote, confirmDelete = true }: Persistence<R>
) {
    return {
        onSave: async () => {
            if (!validate()) return false;
            const row = toRow(form);
            if (!(await persisted(create(row), 'No se pudo guardar el registro.'))) return false;
            setRows((prev) => [...prev, row]);
            fill(row as object);
            const saved = describe ? `Se guardó correctamente: ${describe(row)}.` : 'Registro guardado correctamente.';
            window.alert([saved, savedNote?.(row)].filter(Boolean).join('\n'));
            return true;
        },
        onModify: update && (async () => {
            if (!selected || !validate()) return;
            const updated = toRow(form, selected as R);
            if (!(await persisted(update(updated), 'No se pudo modificar el registro.'))) return;
            setRows((prev) => prev.map((row) => (row === selected ? updated : row)));
            setSelected(updated as object);
            window.alert(describe ? `Se modificó correctamente: ${describe(updated)}.` : 'Registro modificado correctamente.');
        }),
        onDelete: async () => {
            if (!validate(true)) return;
            if (!selected) {
                window.alert('No existe un registro con esa clave.');
                return;
            }
            const deleted = describe?.(selected as R);
            if (confirmDelete && !window.confirm(deleted ? `¿Desea eliminar el registro ${deleted}?` : '¿Desea eliminar el registro seleccionado?')) return;
            if (!(await persisted(remove(selected as R).catch(ignoreNotFound), 'No se pudo eliminar el registro.'))) return;
            setRows((prev) => prev.filter((row) => row !== selected));
            clear();
            window.alert(deleted ? `Se eliminó correctamente: ${deleted}.` : 'Registro eliminado correctamente.');
        },
    };
}

type FieldStyle = { maxLength?: number; wrap?: number };

const INPUT_CHROME = 26;

function fluidStyles(width: number, wrap: number, input: CSSProperties) {
    const inputWidth = width + INPUT_CHROME;
    return {
        wrapStyle: { flex: `0 1 ${Math.max(wrap, inputWidth)}px` },
        inputStyle: { ...input, maxWidth: inputWidth },
    };
}

export const CODE_CHARS = '0123456789AB';

export const texto = (value: unknown) => (value == null ? '' : String(value));

export const conExtras = <F extends { key: string }>(fields: F[], extra: Record<string, object>) =>
    fields.map((field) => ({ ...field, ...extra[field.key] }));

export const padCode = (value: string) => (value ? value.padStart(2, '0') : '');

export const fieldLines = <F extends { breakAfter?: boolean }>(fields: F[]) =>
    fields.reduce<F[][]>((lines, field, i) => {
        if (i === 0 || fields[i - 1].breakAfter) lines.push([]);
        lines[lines.length - 1].push(field);
        return lines;
    }, []);

export const labelLeft = <K extends string>(field: ManualFieldConfig<K>): ManualFieldConfig<K> => ({ ...field, labelLeft: true });
export const labelKey = <K extends string>(field: ManualFieldConfig<K>): ManualFieldConfig<K> => ({ ...labelLeft(field), isKey: true });

export const lineaName = (linea: Linea | undefined) =>
    linea ? [linea.nombre_dirlin1, linea.nombre_dirlin2].filter(Boolean).join('-') : '';

export const isCodePrefix = (typed: string, codes: string[]) => {
    const value = typed.toUpperCase();
    return codes.some((code) => code.startsWith(value) || code === padCode(value));
};

export function codeField<T extends string>(
    key: T,
    label: string,
    maxLength: number,
    {
        width = 25,
        wrap = 56,
        numeric = false,
        padTo,
        allowedChars,
        nonZero,
    }: {
        width?: number;
        wrap?: number;
        numeric?: boolean;
        padTo?: number;
        allowedChars?: string;
        nonZero?: boolean;
    } = {}
): ManualFieldConfig<T> {
    return {
        id: `filtro-${key}`,
        key,
        label,
        maxLength,
        inputMode: numeric ? 'numeric' : undefined,
        padTo,
        allowedChars,
        nonZero,
        ...fluidStyles(width, wrap, { height: 30, textAlign: 'center', textTransform: 'uppercase' }),
    };
}

export function textField<T extends string>(
    key: T,
    label: string,
    width: number,
    { maxLength, wrap = width }: FieldStyle = {}
): ManualFieldConfig<T> {
    return {
        id: `filtro-${key}`,
        key,
        label,
        maxLength,
        ...fluidStyles(width, wrap, { height: 36, textTransform: 'uppercase' }),
    };
}

export function dateField<T extends string>(key: T, label: string): ManualFieldConfig<T> {
    return {
        id: `filtro-${key}`,
        key,
        label,
        type: 'date',
        ...fluidStyles(150, 150, { height: 36 }),
    };
}

export function expedienteField<T extends string>(key: T): ManualFieldConfig<T> {
    return {
        id: `filtro-${key}`,
        key,
        label: 'Expediente',
        maxLength: 6,
        inputMode: 'numeric',
        ...fluidStyles(90, 110, { height: 36, textAlign: 'center' }),
    };
}
