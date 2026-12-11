import { useMemo } from 'react';
import {
    createEstacion,
    deleteEstacion,
    type Estacion,
    getEstaciones,
    getLineas,
    updateEstacion,
} from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import DataTable, { type Column } from '../../components/DataTable';
import { CamposOutline } from './CatalogoCampos';
import {
    catalogoActions,
    CODE_CHARS,
    codeField,
    conExtras,
    isCodePrefix,
    labelKey,
    layoutProps,
    lineaName,
    padCode,
    tablaProps,
    textField,
    useCatalogoForm,
    useCatalogoRows,
} from './useCatalogo';

/* Catálogo de Estaciones: alta, cambio y baja de las estaciones de cada línea. */

// Valores del formulario; todos son texto mientras se capturan.
type EstacionForm = Record<keyof Estacion, string>;

const EMPTY_FORM: EstacionForm = { id_linea: '', id_estacion: '', nombre_estacion: '' };

/* Campos: Línea (con su nombre al lado) en una línea, y Estación con su nombre en otra.
   Línea y Estación forman la llave. */
const FIELDS = [
    labelKey(codeField('id_linea', 'Línea', 2, { padTo: 2, allowedChars: CODE_CHARS })),
    { ...textField('nombre_linea', 'ㅤ', 280), readOnly: true, breakAfter: true },
    labelKey(codeField('id_estacion', 'Estación', 2, { numeric: true, padTo: 2 })),
    textField('nombre_estacion', 'ㅤ', 280, { maxLength: 25 }),
];

// Columnas de la tabla.
const COLUMNS: Column<Estacion>[] = [
    { header: 'Línea', cell: (r) => r.id_linea },
    { header: 'Estación', cell: (r) => r.id_estacion },
    { header: 'Nombre de Estación', cell: (r) => r.nombre_estacion },
];

// Datos fijos del PDF; las estaciones van agrupadas por línea.
const PDF = { title: 'CATÁLOGO DE ESTACIONES', footerTitle: 'RptCatEstaciones',
    columns: [
        { header: 'Estación', cell: (r) => r.id_estacion, indent: 40, fit: true },
        { header: 'Nombre', cell: (r) => r.nombre_estacion },
    ] as Column<Estacion>[],
    countLabel: 'Estaciones',
    countTitle: 'Total de estaciones en la Red del Metro',
    countBold: true,
};

export default function CatalogoEstaciones() {
    const [rows, setRows] = useCatalogoRows(getEstaciones);
    const [lineas] = useCatalogoRows(getLineas);
    // Nombre de una línea a partir de su código.
    const nombreDeLinea = useMemo(() => {
        const nombres = new Map(lineas.map((l) => [l.id_linea, lineaName(l)]));
        return (id: string) => nombres.get(id) ?? '';
    }, [lineas]);

    // La línea tecleada debe existir en el catálogo de líneas.
    const catalogoForm = useCatalogoForm(EMPTY_FORM, {
        fields: FIELDS,
        checks: {
            id_linea: (v) => {
                const id = padCode(v);
                return lineas.some((l) => l.id_linea === id) ? undefined : `La Línea ${id} no existe en el catálogo de líneas.`;
            },
        },
    });
    const { form, keyChange } = catalogoForm;
    const actions = catalogoActions(setRows, catalogoForm, (f) => ({ ...f }), {
        create: createEstacion,
        update: updateEstacion,
        remove: (r) => deleteEstacion(r.id_linea, r.id_estacion),
    });

    // La línea tecleada, con sus 2 dígitos.
    const idLinea = padCode(form.id_linea);

    /* Opciones de los campos: las líneas existentes, y las estaciones de la línea elegida;
       el número de estación no puede pasar del mayor de esa línea. */
    const fields = useMemo(() => {
        const lineaCodes = lineas.map((l) => l.id_linea);
        const estacionesDeLinea = rows.filter((r) => r.id_linea === idLinea);
        const maxEstacion = Math.max(0, ...estacionesDeLinea.map((r) => Number(r.id_estacion) || 0));
        const extra: Record<string, object> = {
            id_linea: {
                options: lineas.map((l) => ({ value: l.id_linea, label: lineaName(l) })),
                accept: (v: string) => isCodePrefix(v, lineaCodes),
            },
            id_estacion: {
                options: estacionesDeLinea.map((r) => ({ value: r.id_estacion, label: r.nombre_estacion })),
                max: maxEstacion || undefined,
            },
        };
        return conExtras(FIELDS, extra);
    }, [lineas, rows, idLinea]);

    // PDF sin la línea 00, con el nombre y el total de estaciones de cada línea.
    const pdf = useMemo(
        () => ({
            ...PDF,
            rows: rows.filter((r) => r.id_linea !== '00'),
            group: {
                key: (r: Estacion) => r.id_linea,
                label: (id: string) => [`Línea ${id}`, nombreDeLinea(id)].filter(Boolean).join('     '),
                total: (id: string, count: number) =>
                    [`Total de ${count} Estaciones en la línea ${id}`, nombreDeLinea(id)].filter(Boolean).join(' '),
            },
        }),
        [rows, nombreDeLinea]
    );

    // Al teclear una Línea y Estación existentes se muestra el registro.
    const keyFieldChange = keyChange(['id_linea', 'id_estacion'], (f) =>
        rows.find((r) => r.id_linea === padCode(f.id_linea) && r.id_estacion === padCode(f.id_estacion))
    );

    return (
        <CatalogoLayout
            tabLabel="Catálogo de Estaciones"
            {...layoutProps(rows, catalogoForm, actions)}
            fields={
                <CamposOutline
                    porLinea
                    fields={fields}
                    form={{ ...form, nombre_linea: nombreDeLinea(idLinea) }}
                    onChange={(key: string, value) => keyFieldChange(key as keyof EstacionForm, value)}
                />
            }
            pdf={pdf}
        >
            <DataTable
                title="Estaciones"
                className="stc-table-narrow"
                columns={COLUMNS}
                rows={rows}
                {...tablaProps<Estacion>(catalogoForm)}
            />
        </CatalogoLayout>
    );
}
