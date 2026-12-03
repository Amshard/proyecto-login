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

type ParametroForm = Record<string, string>;
type Check = (value: string, form: ParametroForm) => string | undefined;

const DECIMAL = '0123456789.';

const esNumero = (label: string) => (v: string) => (/^\d+(\.\d+)?$/.test(v) ? undefined : `El campo ${label} debe ser un número.`);

/** Fills with zeros up to that many decimals, without ever rounding: a value with more decimals is shown whole. */
const conDecimales = (value: number, decimales: number) => {
    const texto = value.toFixed(decimales);
    return Number(texto) === value ? texto : String(value);
};

const centrada = (header: string, cell: Column<Parametro>['cell'] = () => ''): Column<Parametro> => ({ header, cell, center: true });

const formToRow = (form: ParametroForm) =>
    Object.fromEntries(Object.entries(form).map(([key, value]) => [key, Number(value)])) as Parametro;

interface Monto {
    key: string;
    label: string;
    /** Its header in the PDF, when it isn't the label. */
    pdfLabel?: string;
}

/** Two amounts that make a range: inicial can't be greater than final, nor equal to it on Modificar. */
export interface Rango {
    inicial: Monto;
    final: Monto;
    /** A narrow empty column with this header between the two in the PDF, as in "Inicial a Final". */
    pdfSeparador?: string;
}

interface ParametroPageProps {
    api: ParametroApi;
    tabLabel: string;
    statusLabel: string;
    /** The PDF's subtitle, when it isn't the statusLabel in capitals. */
    pdfSubtitle?: string;
    claveLabel: string;
    claveHeader: string;
    /** With several tables, each one's header for the clave column, in place of claveHeader. */
    claveHeaders?: string[];
    /** Limits the clave to one of these digits; otherwise it takes any two. */
    claveDigitos?: string;
    tableTitle: string | string[];
    /** The tables' titles in the PDF, when they aren't the page's. */
    pdfTableTitles?: string[];
    footerTitle: string;
    /** The Reporte tab frame's title. */
    reportTitle: string;
    rango?: Rango;
    /** An empty column with this header at the end of the PDF's table. */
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
    const montos = rango ? [rango.inicial, rango.final] : [];
    const fields = [
        { ...codeField('clave', claveLabel, claveDigitos ? 1 : 2, { width: 30, numeric: true, allowedChars: claveDigitos }), isKey: true },
        ...montos.map((m) => codeField(m.key, m.label, 8, { width: 80, allowedChars: DECIMAL })),
        codeField('puntos', 'Puntos', 5, { width: 50, numeric: puntosEnteros, allowedChars: puntosEnteros ? undefined : DECIMAL }),
    ].map(labelLeft);
    const empty: ParametroForm = Object.fromEntries(fields.map((f) => [f.key, '']));

    const checks: Record<string, Check> = { puntos: esNumero('Puntos') };
    if (rango) {
        const { inicial, final } = rango;
        checks[inicial.key] = esNumero(inicial.label);
        checks[final.key] = (v, form) =>
            esNumero(final.label)(v) ??
            (Number(v) < Number(form[inicial.key]) ? `El campo ${final.label} no puede ser menor que ${inicial.label}.` : undefined);
    }

    /** The table's columns; the PDF's use the montos' PDF headers and add its empty columns. */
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

    const onFieldChange = keyChange(['clave'], (f) => (f.clave === '' ? undefined : rows.find((r) => r.clave === Number(f.clave))));

    // With several tables, the PDF repeats the rows in a table per title, side by side as the page shows them.
    // The PDF sorts the rows by clave itself.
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
