import { useMemo, useState } from 'react';
import { createCatorcena, deleteCatorcena, getCatorcenas, updateCatorcena, type Catorcena } from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import { useAuth } from '../../context/useAuth';
import DataTable, { type Column } from '../../components/DataTable';
import { aFecha, ddmmyyyy, isoDate, masDias, MESES, textoPeriodo } from '../../utils/fechas';
import { ManualFields } from '../../components/ManualField';
import {
    catalogoActions,
    codeField,
    dateField,
    layoutProps,
    tablaProps,
    textField,
    useCatalogoForm,
    useCatalogoRows,
} from '../Catalogos/useCatalogo';
import { sameHeight } from '../Procesos/procesoFields';
import './Utilerias.css';

type CatorcenaForm = Record<'anio' | 'id_catorcena' | 'descrip123' | 'mes' | 'fecha_ini' | 'fecha_fin' | 'periodo', string>;

const EMPTY_FORM: CatorcenaForm = { anio: '', id_catorcena: '', descrip123: '', mes: '', fecha_ini: '', fecha_fin: '', periodo: '' };

const DESCRIPCIONES = ['1ERA. DE', '2DA. DE', '3ERA. DE'];
const DIAS_SEMANA = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DIAS = 14;
const MAX_CATORCENA = 26;

const lista = (values: string[]) => values.map((value) => ({ value, label: '' }));

const FIELDS = [
    { ...codeField('anio', 'Año', 4, { width: 50, numeric: true }), isKey: true },
    // Filled from the Del and Al dates, so it can't be typed in.
    { ...textField('periodo', 'Periodo', 440), readOnly: true },
    // maxLength 3 lets a second digit be typed after the added 0, which conCero then drops.
    // Only 1 to 36: a higher number can't be typed, and 00 is cleared when leaving the box.
    { ...codeField('id_catorcena', 'Catorcena', 3, { width: 25, numeric: true, padTo: 2 }), isKey: true, max: MAX_CATORCENA },
    { ...textField('descrip123', 'Descripción', 110, { maxLength: 10 }), options: lista(DESCRIPCIONES), optionsButton: true, selectOnly: true },
    { ...textField('mes', 'Mes', 130, { maxLength: 10 }), options: lista(MESES), optionsButton: true, selectOnly: true },
    dateField('fecha_ini', 'Del'),
    { ...dateField('fecha_fin', 'Al'), readOnly: true },
];

const CAMPOS = FIELDS.map(sameHeight);
// Año and Periodo sit above the outline; the rest of the boxes go inside it.
const [CAMPO_ANIO, CAMPO_PERIODO, ...CAMPOS_CATORCENA] = CAMPOS;

/** Catorcena as it's typed: a single digit gets a 0 on its left (5 -> 05), and a digit typed after it replaces
 *  that 0 (05 then 2 -> 52). Deleting is left alone. Returns undefined to reject a third digit. */
const conCero = (antes: string, valor: string) => {
    if (valor.length <= antes.length) return valor;
    if (valor.length === 1) return `0${valor}`;
    if (valor.length === 3) return valor.startsWith('0') ? valor.slice(1) : undefined;
    return valor;
};

const fechasDesde = (del: string) => {
    if (!del) return { fecha_ini: '', fecha_fin: '', periodo: '' };
    const al = masDias(del, DIAS - 1);
    return { fecha_ini: del, fecha_fin: al, periodo: textoPeriodo(del, al) };
};

const diasDesde = (del: string) =>
    Array.from({ length: DIAS }, (_, i) => {
        const dia = aFecha(masDias(del, i));
        return { numero: String(dia.getDate()), letra: DIAS_SEMANA[dia.getDay()] };
    });

function SemanasCatorcena({ del }: { del: string }) {
    const dias = del ? diasDesde(del) : [];
    return (
        <div className="stc-catorcena-semanas">
            {[0, 1].map((semana) => (
                <div key={semana} className="stc-catorcena-semana">
                    {SEMANA.map((letra, i) => {
                        const n = semana * 7 + i;
                        return (
                            <label key={n} className="stc-catorcena-dia">
                                <span className="stc-catorcena-num">D{n + 1}</span>
                                <span className="stc-field-label">{letra}</span>
                                <input className="stc-field-input" readOnly tabIndex={-1} value={dias[n]?.numero ?? ''} />
                            </label>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

const formToRow = (form: CatorcenaForm): Catorcena => {
    const row: Catorcena = {
        anio: Number(form.anio),
        id_catorcena: form.id_catorcena.padStart(2, '0'),
        descrip123: form.descrip123,
        mes: form.mes,
        ...fechasDesde(form.fecha_ini),
    };
    diasDesde(form.fecha_ini).forEach(({ numero, letra }, i) => {
        row[`dia${i + 1}`] = numero;
        row[`idia${i + 1}`] = letra;
    });
    return row;
};

const fecha = (value: string) => ddmmyyyy(value.slice(0, 10));

const COLUMNS: Column<Catorcena>[] = [
    { header: 'Año', cell: (r) => r.anio, center: true },
    { header: 'Catorcena', cell: (r) => r.id_catorcena, center: true },
    { header: 'Descripción', cell: (r) => r.descrip123 },
    { header: 'Mes', cell: (r) => r.mes },
    { header: 'Del', cell: (r) => fecha(r.fecha_ini), center: true },
    { header: 'Al', cell: (r) => fecha(r.fecha_fin), center: true },
    { header: 'Periodo', cell: (r) => r.periodo },
];

// The table also shows the 14 days: catorcenas start on Monday, so the headers are L M M J V S D twice
// and each cell is that day's number (dia1 to dia14). The PDF keeps only COLUMNS.
const TABLA_COLUMNS: Column<Catorcena>[] = [
    ...COLUMNS,
    ...Array.from({ length: DIAS }, (_, i): Column<Catorcena> => ({
        header: SEMANA[i % 7],
        cell: (r) => r[`dia${i + 1}`],
        center: true,
    })),
];

const describe = (r: Catorcena) => `catorcena ${r.id_catorcena} de ${r.anio}`;

/** The dates Del can take for a Mes of an Año: from the month before it to the month after it,
 *  never two months away. Undefined until both are chosen. */
const rangoDel = (anio: string, mesNombre: string) => {
    const mes = MESES.indexOf(mesNombre);
    if (mes < 0 || anio.length !== 4) return undefined;
    const y = Number(anio);
    return { min: isoDate(new Date(y, mes - 1, 1)), max: isoDate(new Date(y, mes + 2, 0)) };
};

const checks = {
    id_catorcena: (v: string) =>
        Number(v) >= 1 && Number(v) <= MAX_CATORCENA ? undefined : `La catorcena debe ser de 1 a ${MAX_CATORCENA}.`,
    fecha_ini: (v: string, form: CatorcenaForm) => {
        if (aFecha(v).getDay() !== 1) return 'La catorcena debe iniciar en lunes.';
        const rango = rangoDel(form.anio, form.mes);
        if (rango && (v < rango.min || v > rango.max))
            return `Del debe estar entre el ${ddmmyyyy(rango.min)} y el ${ddmmyyyy(rango.max)} para el mes de ${form.mes}.`;
    },
};

export default function Catorcenas() {
    const [rows, setRows] = useCatalogoRows(getCatorcenas);
    // Año opens with the year of the rol vigente's fecha_fin, and clearing the form keeps the last year typed.
    const { user } = useAuth();
    const [anio, setAnio] = useState(() => user?.rol_vigente?.fecha_fin.slice(0, 4) ?? '');
    const catalogoForm = useCatalogoForm({ ...EMPTY_FORM, anio }, { fields: FIELDS, checks });
    const { form, keyChange, updateField } = catalogoForm;
    const actions = catalogoActions(setRows, catalogoForm, formToRow, {
        create: createCatorcena,
        update: updateCatorcena,
        remove: deleteCatorcena,
        describe,
    });

    const buscar = (anio: string, catorcena: string) =>
        catorcena.length === 2 ? rows.find((r) => String(r.anio) === anio && r.id_catorcena === catorcena) : undefined;

    const anterior = (anio: number, catorcena: number) =>
        catorcena > 1
            ? rows.find((r) => r.anio === anio && Number(r.id_catorcena) === catorcena - 1)
            : rows.filter((r) => r.anio === anio - 1).sort((a, b) => Number(b.id_catorcena) - Number(a.id_catorcena))[0];

    const ponFechas = (del: string) => {
        for (const [key, value] of Object.entries(fechasDesde(del))) updateField(key as keyof CatorcenaForm, value);
    };

    const onKeyChange = keyChange(['anio', 'id_catorcena'], (f) => buscar(f.anio, f.id_catorcena));
    const onFieldChange = (field: keyof CatorcenaForm, tecleado: string) => {
        const value = field === 'id_catorcena' ? conCero(form.id_catorcena, tecleado) : tecleado;
        if (value === undefined) return;
        if (field === 'fecha_ini') return ponFechas(value);
        if (field === 'anio') setAnio(value);
        onKeyChange(field, value);
        if (field !== 'anio' && field !== 'id_catorcena') return;
        const next = { ...form, [field]: value };
        if (next.anio.length !== 4 || !next.id_catorcena || buscar(next.anio, next.id_catorcena.padStart(2, '0'))) return;
        const previa = anterior(Number(next.anio), Number(next.id_catorcena));
        if (previa) ponFechas(masDias(previa.fecha_fin, 1));
    };

    // With Del empty, its calendar opens on the 1st of the chosen Mes of that Año, and only offers
    // days from the month before to the month after.
    const mes = MESES.indexOf(form.mes);
    const calendarDate = mes >= 0 && form.anio.length === 4 ? `${form.anio}-${String(mes + 1).padStart(2, '0')}-01` : undefined;
    const rango = rangoDel(form.anio, form.mes);
    const camposCatorcena = CAMPOS_CATORCENA.map((campo) =>
        campo.key === 'fecha_ini' ? { ...campo, calendarDate, minDate: rango?.min, maxDate: rango?.max } : campo
    );

    const sortedRows = useMemo(
        () => [...rows].sort((a, b) => b.anio - a.anio || a.id_catorcena.localeCompare(b.id_catorcena)),
        [rows]
    );
    // The table only shows the catorcenas of the Año typed in the form.
    const filasDelAnio = useMemo(() => sortedRows.filter((r) => String(r.anio) === form.anio), [sortedRows, form.anio]);

    return (
        <CatalogoLayout
            tabLabel="Catorcenas del Año"
            statusLabel="Catálogo de Catorcenas"
            // Registros counts the lines the table shows: the catorcenas of the Año in the form.
            {...layoutProps(filasDelAnio, catalogoForm, actions)}
            fields={
                <div className="stc-manual-fields stc-catorcena-fields">
                    <ManualFields className="stc-catorcena-anio" fields={[CAMPO_ANIO, CAMPO_PERIODO]} form={form} onChange={onFieldChange} />
                    <div className="stc-campos-outline stc-catorcena-outline">
                        <ManualFields className="stc-catorcena-campos" fields={camposCatorcena} form={form} onChange={onFieldChange} />
                        <SemanasCatorcena del={form.fecha_ini} />
                    </div>
                </div>
            }
            reportTitle="Catorcenas del Año"
            pdf={{
                title: 'CATORCENAS DEL AÑO',
                footerTitle: 'RptCatorcenas',
                columns: COLUMNS,
                rows: sortedRows,
                countLabel: 'Total de Catorcenas',
            }}
        >
            <DataTable
                title="Catorcenas"
                className="stc-table-catorcenas"
                rowHeader={2}
                frozenCols={3}
                columns={TABLA_COLUMNS}
                rows={filasDelAnio}
                {...tablaProps<Catorcena>(catalogoForm)}
            />
        </CatalogoLayout>
    );
}
