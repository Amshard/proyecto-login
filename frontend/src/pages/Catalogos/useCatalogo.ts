import { useCallback, useEffect, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { apiErrorMessage, isNotFound, type Linea } from '../../api/catalogos';
import type { ManualFieldConfig } from '../../components/ManualField';

/* Funciones comunes de las páginas de catálogo: carga de registros, formulario, validaciones,
   Guardar / Modificar / Eliminar y la creación de los campos. */

/** Para una página desconectada de su tabla SQL: empieza vacía, y Guardar, Modificar y Eliminar solo cambian la página. */
export const sinTabla = async <R>(): Promise<R[]> => [];
export const soloEnPagina = { create: async () => {}, update: async () => {}, remove: async () => {} };

/* Carga los registros de la tabla al abrir la página; devuelve los registros, la función para cambiarlos
   y una recarga. Si la carga falla, la tabla se queda vacía. */
export function useCatalogoRows<R>(load: () => Promise<R[]>) {
    const [rows, setRows] = useState<R[]>([]);

    useEffect(() => {
        // Si la página se cierra antes de que llegue la respuesta, no se guarda.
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

/** Acción del botón Actualizar: vuelve a hacer todas las cargas, con un solo aviso si alguna falla. */
export const recarga = (...loads: (() => Promise<unknown>)[]) => () => {
    Promise.all(loads.map((load) => load())).catch((error: unknown) =>
        window.alert(apiErrorMessage(error, 'No se pudo actualizar la tabla.'))
    );
};

/* Opciones del formulario:
   - required: campos obligatorios (por omisión, todos).
   - noUpper: campos que no se pasan a mayúsculas.
   - fields: los campos, para el nombre en los mensajes y para saber cuáles son llave (isKey).
   - checks: validaciones extra; devuelven el mensaje de error, o undefined si está bien. */
interface FormOptions<T> {
    required?: (keyof T)[];
    noUpper?: (keyof T)[];
    /** Campos que se dejan vacíos al seleccionar un registro, como un password. */
    noFill?: (keyof T)[];
    fields?: { key: string; label: string; isKey?: boolean }[];
    checks?: Partial<Record<keyof T, (value: string, form: T) => string | undefined>>;
}

// Estado del formulario de un catálogo: valores, registro seleccionado, llenar, limpiar y validar.
export function useCatalogoForm<T extends { [K in keyof T]: string }>(empty: T, options: FormOptions<T> = {}) {
    const [form, setForm] = useState<T>(empty);
    const [selected, setSelected] = useState<object | null>(null);
    // Valores del formulario al seleccionar el registro, para saber si se cambió algo.
    const [original, setOriginal] = useState<T | null>(null);
    const required = options.required ?? (Object.keys(empty) as (keyof T)[]);

    // Pasa el texto a mayúsculas, salvo en los campos noUpper.
    const normalize = (field: keyof T, value: string) => (options.noUpper?.includes(field) ? value : value.toUpperCase());

    const updateField = (field: keyof T, value: string) => {
        setForm((prev) => ({ ...prev, [field]: normalize(field, value) }));
    };

    // Limpiar: formulario vacío y sin registro seleccionado.
    const clear = () => {
        setForm(empty);
        setSelected(null);
        setOriginal(null);
    };

    // Llena el formulario con un registro (al seleccionarlo en la tabla); las fechas con hora se dejan solo en fecha.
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
        setOriginal(next);
    };

    // Si el formulario sigue igual que al seleccionar el registro (sin contar espacios al inicio o al final).
    const sinCambios = () =>
        original !== null && (Object.keys(empty) as (keyof T)[]).every((key) => form[key].trim() === original[key].trim());

    // Después de Modificar, lo que quedó en el formulario es el nuevo punto de comparación.
    const fijaOriginal = () => setOriginal(form);

    // Nombre del campo para los mensajes, y los campos que son llave.
    const label = (field: keyof T) => options.fields?.find((f) => f.key === field)?.label ?? String(field);
    const keyFields = (options.fields ?? []).filter((f) => f.isKey && f.key in empty).map((f) => f.key as keyof T);

    /* Revisa que los campos obligatorios estén llenos y pasen sus validaciones; avisa del primer error.
       Con onlyKeys solo revisa los campos llave (para Eliminar). */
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

    /* Cambio en un campo llave: si los valores tecleados coinciden con un registro (find), lo muestra;
       si no, quita la selección y conserva lo tecleado en los campos llave. patch cambia otros campos a la vez. */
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

    return { form, selected, setSelected, updateField, clear, fill, validate, keyChange, sinCambios, fijaOriginal };
}

// Lo que devuelve useCatalogoForm.
type CatalogoForm<T> = ReturnType<typeof useCatalogoForm<T & { [K in keyof T]: string }>>;

// Propiedades comunes para CatalogoLayout: cuenta de registros, Limpiar, si se está editando y las acciones.
export const layoutProps = <A extends object>(
    rows: unknown[],
    { selected, clear }: { selected: object | null; clear: () => void },
    actions: A
) => ({ count: rows.length, onClear: clear, editing: selected !== null, ...actions });

// Propiedades comunes para DataTable: al seleccionar un renglón se llena el formulario y queda marcado.
export const tablaProps = <R extends object>({ fill, selected }: { fill: (row: object) => void; selected: object | null }) => ({
    onRowSelect: fill as (row: R) => void,
    activeRow: selected as R | null,
});

/* Cómo se guarda cada registro en el servidor:
   - create, update y remove: alta, cambio y baja (sin update no hay Modificar).
   - describe: cómo nombran los mensajes al registro.
   - savedNote: nota extra en el mensaje de Guardar.
   - confirmDelete: pedir confirmación antes de Eliminar (por omisión, sí). */
interface Persistence<R> {
    create: (row: R) => Promise<void>;
    update?: (row: R) => Promise<void>;
    remove: (row: R) => Promise<void>;
    describe?: (row: R) => string;
    savedNote?: (row: R) => string | undefined;
    confirmDelete?: boolean;
}

// Ejecuta la acción en el servidor; si falla, avisa y devuelve false.
async function persisted(action: Promise<void>, failure: string) {
    try {
        await action;
        return true;
    } catch (error) {
        window.alert(apiErrorMessage(error, failure));
        return false;
    }
}

// Al eliminar, si el registro ya no existe en el servidor, se toma como eliminado.
const ignoreNotFound = (error: unknown) => {
    if (!isNotFound(error)) throw error;
};

/* Acciones Guardar, Modificar y Eliminar de un catálogo: validan, envían al servidor, actualizan la tabla
   en pantalla y avisan el resultado. toRow convierte el formulario en registro. */
export function catalogoActions<R, T extends { [K in keyof T]: string }>(
    setRows: Dispatch<SetStateAction<R[]>>,
    { form, selected, setSelected, clear, fill, validate, sinCambios, fijaOriginal }: CatalogoForm<T>,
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
            if (!selected) return;
            // Sin cambios no hay nada que modificar; tampoco se pregunta.
            if (sinCambios()) {
                window.alert('No hay cambios para modificar.');
                return;
            }
            if (!validate() || !window.confirm('¿Desea modificar el registro?')) return;
            const updated = toRow(form, selected as R);
            if (!(await persisted(update(updated), 'No se pudo modificar el registro.'))) return;
            setRows((prev) => prev.map((row) => (row === selected ? updated : row)));
            setSelected(updated as object);
            fijaOriginal();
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

// Opciones de un campo de texto: largo máximo y ancho mínimo antes de pasar a otra línea.
type FieldStyle = { maxLength?: number; wrap?: number };

// Espacio que ocupan el borde y el relleno de la caja, además del texto.
const INPUT_CHROME = 26;

// Medidas de un campo: la caja mide hasta width (más su borde) y se encoge con la ventana.
function fluidStyles(width: number, wrap: number, input: CSSProperties) {
    const inputWidth = width + INPUT_CHROME;
    return {
        wrapStyle: { flex: `0 1 ${Math.max(wrap, inputWidth)}px` },
        inputStyle: { ...input, maxWidth: inputWidth },
    };
}

// Caracteres permitidos en los códigos de línea y estación.
export const CODE_CHARS = '0123456789AB';

// Texto de un valor ('' si es null o undefined).
export const texto = (value: unknown) => (value == null ? '' : String(value));

// Agrega propiedades extra a algunos campos, según su llave.
export const conExtras = <F extends { key: string }>(fields: F[], extra: Record<string, object>) =>
    fields.map((field) => ({ ...field, ...extra[field.key] }));

// Código de 2 dígitos con cero a la izquierda ('' si está vacío).
export const padCode = (value: string) => (value ? value.padStart(2, '0') : '');

// Separa los campos en líneas; un campo con breakAfter termina su línea.
export const fieldLines = <F extends { breakAfter?: boolean }>(fields: F[]) =>
    fields.reduce<F[][]>((lines, field, i) => {
        if (i === 0 || fields[i - 1].breakAfter) lines.push([]);
        lines[lines.length - 1].push(field);
        return lines;
    }, []);

// Campo con su etiqueta a la izquierda; labelKey además lo marca como llave.
export const labelLeft = <K extends string>(field: ManualFieldConfig<K>): ManualFieldConfig<K> => ({ ...field, labelLeft: true });
export const labelKey = <K extends string>(field: ManualFieldConfig<K>): ManualFieldConfig<K> => ({ ...labelLeft(field), isKey: true });

// Nombre de una línea: sus dos terminales separadas por un guion.
export const lineaName = (linea: Linea | undefined) =>
    linea ? [linea.nombre_dirlin1, linea.nombre_dirlin2].filter(Boolean).join('-') : '';

// Si lo tecleado es el inicio de algún código existente (o ese código sin su cero).
export const isCodePrefix = (typed: string, codes: string[]) => {
    const value = typed.toUpperCase();
    return codes.some((code) => code.startsWith(value) || code === padCode(value));
};

/* Campo de código: caja centrada y en mayúsculas.
   - width: ancho del texto; wrap: ancho mínimo antes de pasar a otra línea.
   - numeric: teclado numérico; padTo: ceros a la izquierda; allowedChars: caracteres permitidos;
     nonZero: no acepta cero. */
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

// Campo de texto en mayúsculas, del ancho dado.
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

// Campo de fecha (calendario).
export function dateField<T extends string>(key: T, label: string): ManualFieldConfig<T> {
    return {
        id: `filtro-${key}`,
        key,
        label,
        type: 'date',
        ...fluidStyles(150, 150, { height: 36 }),
    };
}

// Campo de expediente: hasta 6 dígitos, centrado.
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
