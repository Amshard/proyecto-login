import type { Parametro, ParametroApi } from '../../../api/catalogos';
import CatalogoLayout from '../../../components/CatalogoLayout';
import DataTable, { type Column } from '../../../components/DataTable';
import { CamposOutline } from '../../Catalogos/CatalogoCampos';
import {
    catalogoActions,
    codeField,
    labelLeft,
    layoutProps,
    tablaProps,
    useCatalogoForm,
    useCatalogoRows,
} from '../../Catalogos/useCatalogo';
import '../Utilerias.css';

/* Página común de los Parámetros para Calificación: cada catálogo da una clave (faltas, retardos, años...),
   opcionalmente un rango de montos, y los puntos que le corresponden. */

type ParametroForm = Record<string, string>;
type Check = (value: string, form: ParametroForm) => string | undefined;

const DECIMAL = '0123456789.';

const esNumero = (label: string) => (v: string) => (/^\d+(\.\d+)?$/.test(v) ? undefined : `El campo ${label} debe ser un número.`);

const conDecimales = (value: number, decimales: number) => {
    const texto = value.toFixed(decimales);
    return Number(texto) === value ? texto : String(value);
};

// Columna centrada; sin cell, queda vacía (para las columnas que solo lleva el PDF).
const centrada = (header: string, cell: Column<Parametro>['cell'] = () => ''): Column<Parametro> => ({ header, cell, center: true });

// Convierte el formulario en el registro que se envía al servidor (todos los valores son números).
const formToRow = (form: ParametroForm) =>
    Object.fromEntries(Object.entries(form).map(([key, value]) => [key, Number(value)])) as Parametro;

// Un campo de monto: su llave en el registro, su etiqueta y, si cambia, su encabezado en el PDF.
interface Monto {
    key: string;
    label: string;
    pdfLabel?: string;
}

// Rango de montos (inicial y final) y el texto que va entre los dos en el PDF.
export interface Rango {
    inicial: Monto;
    final: Monto;
    pdfSeparador?: string;
}

/* Opciones de cada catálogo. claveHeaders y pdfTableTitles se usan cuando hay más de una tabla;
   pdfColumnaVacia agrega al PDF una columna final con ese encabezado y sin datos. */
interface ParametroPageProps {
    api: ParametroApi;
    tabLabel: string;
    statusLabel: string;
    pdfSubtitle?: string;
    claveLabel: string;
    claveHeader: string;
    claveHeaders?: string[];
    claveDigitos?: string;
    tableTitle: string | string[];
    pdfTableTitles?: string[];
    footerTitle: string;
    reportTitle: string;
    rango?: Rango;
    pdfColumnaVacia?: string;
    puntosEnteros?: boolean;
    nota?: string;
}

export default function ParametroPage({
    api,
    tabLabel,
    statusLabel,
    pdfSubtitle = statusLabel.toUpperCase(),
    claveLabel,
    claveHeader,
    claveHeaders,
    claveDigitos,
    tableTitle,
    pdfTableTitles,
    footerTitle,
    reportTitle,
    rango,
    pdfColumnaVacia,
    puntosEnteros = false,
    nota,
}: ParametroPageProps) {
    // Campos: la clave (llave del registro), los montos si hay rango, y los puntos.
    const montos = rango ? [rango.inicial, rango.final] : [];
    const fields = [
        { ...codeField('clave', claveLabel, claveDigitos ? 1 : 2, { width: 30, numeric: true, allowedChars: claveDigitos }), isKey: true },
        ...montos.map((m) => codeField(m.key, m.label, 8, { width: 80, allowedChars: DECIMAL })),
        codeField('puntos', 'Puntos', 5, { width: 50, numeric: puntosEnteros, allowedChars: puntosEnteros ? undefined : DECIMAL }),
    ].map(labelLeft);
    const empty: ParametroForm = Object.fromEntries(fields.map((f) => [f.key, '']));

    // Validaciones: todo debe ser número y el monto final no puede ser menor que el inicial.
    const checks: Record<string, Check> = { puntos: esNumero('Puntos') };
    if (rango) {
        const { inicial, final } = rango;
        checks[inicial.key] = esNumero(inicial.label);
        checks[final.key] = (v, form) =>
            esNumero(final.label)(v) ??
            (Number(v) < Number(form[inicial.key]) ? `El campo ${final.label} no puede ser menor que ${inicial.label}.` : undefined);
    }

    // Columnas de una tabla; las del PDF usan los encabezados del PDF y agregan las columnas vacías.
    const columnas = (clave: string, pdf = false): Column<Parametro>[] => {
        const monto = (m: Monto) => centrada((pdf && m.pdfLabel) || m.label, (r) => conDecimales(r[m.key], 2));
        const vacia = (header?: string) => (pdf && header ? [centrada(header)] : []);
        return [
            centrada(clave, (r) => r.clave),
            ...(rango ? [monto(rango.inicial), ...vacia(rango.pdfSeparador), monto(rango.final)] : []),
            centrada('Puntos', (r) => (puntosEnteros ? r.puntos : conDecimales(r.puntos, 1))),
            ...vacia(pdfColumnaVacia),
        ];
    };

    const [rows, setRows] = useCatalogoRows(api.get);
    const catalogoForm = useCatalogoForm(empty, { fields, checks });
    const { form, selected, validate, keyChange } = catalogoForm;
    const actions = catalogoActions(setRows, catalogoForm, formToRow, api);

    // Al Modificar con rango, el monto inicial y el final no pueden ser iguales.
    const onModify = async () => {
        if (rango && selected) {
            if (!validate()) return;
            const { inicial, final } = rango;
            if (Number(form[inicial.key]) === Number(form[final.key])) {
                window.alert(`El campo ${inicial.label} debe ser menor que ${final.label}, no pueden ser iguales.`);
                return;
            }
        }
        await actions.onModify?.();
    };

    // Al teclear una clave existente se muestra en el formulario.
    const onFieldChange = keyChange(['clave'], (f) => (f.clave === '' ? undefined : rows.find((r) => r.clave === Number(f.clave))));

    // Con varias tablas, el PDF repite los registros en cada una, con su propio título.
    const titles = [tableTitle].flat();
    const pdfTitles = pdfTableTitles ?? titles;
    const pdfRows =
        titles.length > 1
            ? {
                  rows: titles.flatMap((_, tabla) => rows.map((r) => ({ ...r, tabla }))),
                  tables: { key: (r: Parametro) => String(r.tabla), title: (r: Parametro) => pdfTitles[r.tabla] },
              }
            : { rows };

    return (
        <CatalogoLayout
            tabLabel={tabLabel}
            statusLabel={statusLabel}
            {...layoutProps(rows, catalogoForm, actions)}
            onModify={onModify}
            reportTitle={reportTitle}
            pdf={{
                title: 'CATÁLOGO DE PARÁMETROS DE CALIFICACIÓN',
                subtitle: pdfSubtitle,
                footerTitle,
                columns: columnas(claveHeader, true),
                ...pdfRows,
                showCount: false,
                inset: 80,
            }}
        >
            <div className="stc-utilerias-fila">
                <CamposOutline completo titulo="Parámetros de Calificación" fields={fields} form={form} onChange={onFieldChange} />
                {titles.map((title, tabla) => (
                    <div key={title} className="stc-utilerias-tabla">
                        {nota && <p className="stc-utilerias-nota">{nota}</p>}
                        <DataTable
                            title={title}
                            className="stc-table-fit"
                            columns={columnas(claveHeaders?.[tabla] ?? claveHeader)}
                            rows={rows}
                            {...tablaProps<Parametro>(catalogoForm)}
                        />
                    </div>
                ))}
            </div>
        </CatalogoLayout>
    );
}
