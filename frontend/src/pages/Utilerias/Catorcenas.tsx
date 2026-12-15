import { useMemo, useState } from 'react';
import { createCatorcena, deleteCatorcena, getCatorcenas, updateCatorcena, type Catorcena } from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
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

/* Catálogo de Catorcenas: alta, cambio y baja de las catorcenas (periodos de 14 días que inician en lunes)
   del año capturado. Al teclear Del se calculan Al, el Periodo y los 14 días. */

type CatorcenaForm = Record<'anio' | 'id_catorcena' | 'descrip123' | 'mes' | 'fecha_ini' | 'fecha_fin' | 'periodo', string>;

const EMPTY_FORM: CatorcenaForm = { anio: '', id_catorcena: '', descrip123: '', mes: '', fecha_ini: '', fecha_fin: '', periodo: '' };

const DESCRIPCIONES = ['1ERA. DE', '2DA. DE', '3ERA. DE'];
const DIAS_SEMANA = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DIAS = 14;
// Algunos años llevan una catorcena 27 (como 2019).
const MAX_CATORCENA = 27;

const lista = (values: string[]) => values.map((value) => ({ value, label: '' }));

const FIELDS = [
    { ...codeField('anio', 'Año', 4, { width: 50, numeric: true }), isKey: true },
    { ...textField('periodo', 'Periodo', 440), readOnly: true },
    { ...codeField('id_catorcena', 'Catorcena', 3, { width: 25, numeric: true, padTo: 2 }), isKey: true, max: MAX_CATORCENA },
    { ...textField('descrip123', 'Descripción', 110, { maxLength: 10 }), options: lista(DESCRIPCIONES), optionsButton: true, selectOnly: true },
    { ...textField('mes', 'Mes', 140, { maxLength: 10 }), options: lista(MESES), optionsButton: true, selectOnly: true },
    dateField('fecha_ini', 'Del'),
    { ...dateField('fecha_fin', 'Al'), readOnly: true },
];

const CAMPOS = FIELDS.map(sameHeight);
const [CAMPO_ANIO, CAMPO_PERIODO, ...CAMPOS_CATORCENA] = CAMPOS;

/* Pone el cero a la izquierda de la Catorcena mientras se teclea: "3" se vuelve "03" y, al teclear otro
   dígito, "031" se vuelve "31". Devuelve undefined si lo tecleado no se acepta. */
const conCero = (antes: string, valor: string) => {
    if (valor.length <= antes.length) return valor;
    if (valor.length === 1) return `0${valor}`;
    if (valor.length === 3) return valor.startsWith('0') ? valor.slice(1) : undefined;
    return valor;
};

// A partir de Del calcula Al (13 días después) y el texto del Periodo.
const fechasDesde = (del: string) => {
    if (!del) return { fecha_ini: '', fecha_fin: '', periodo: '' };
    const al = masDias(del, DIAS - 1);
    return { fecha_ini: del, fecha_fin: al, periodo: textoPeriodo(del, al) };
};

// Los 14 días a partir de Del: número del día y letra del día de la semana.
const diasDesde = (del: string) =>
    Array.from({ length: DIAS }, (_, i) => {
        const dia = aFecha(masDias(del, i));
        return { numero: String(dia.getDate()), letra: DIAS_SEMANA[dia.getDay()] };
    });

// Las dos semanas de la catorcena en el formulario, con el número de cada día (solo lectura).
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

// Convierte el formulario en el registro que se envía al servidor, con los campos dia1..dia14 e idia1..idia14.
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

const COLUMNS: Column<Catorcena>[] = [
    { header: 'Año', cell: (r) => r.anio, center: true },
    { header: 'Catorcena', cell: (r) => r.id_catorcena, center: true },
    { header: 'Descripción', cell: (r) => r.descrip123 },
    { header: 'Mes', cell: (r) => r.mes },
    { header: 'Del', cell: (r) => ddmmyyyy(r.fecha_ini), center: true },
    { header: 'Al', cell: (r) => ddmmyyyy(r.fecha_fin), center: true },
    { header: 'Periodo', cell: (r) => r.periodo },
];

/** Los 14 días: la letra del día de la semana y el número del día en un registro. */
const DIA_COLUMNS = Array.from({ length: DIAS }, (_, i) => ({
    letra: SEMANA[i % 7],
    numero: (r: Catorcena) => String(r[`dia${i + 1}`] ?? ''),
}));

/** El PDF muestra Catorcena, Descripción, las fechas (Del y Al con su nombre completo) y los 14 días. */
const [, COL_CATORCENA, COL_DESCRIPCION, , COL_DEL, COL_AL] = COLUMNS;
const PDF_COLUMNS: Column<Catorcena>[] = [
    COL_CATORCENA,
    COL_DESCRIPCION,
    { ...COL_DEL, header: 'Fecha Inicial' },
    { ...COL_AL, header: 'Fecha Fin' },
    ...DIA_COLUMNS.map(({ letra, numero }): Column<Catorcena> => ({ header: '', cell: () => letra, center: true, below: numero })),
];

const TABLA_COLUMNS: Column<Catorcena>[] = [
    ...COLUMNS,
    ...DIA_COLUMNS.map(({ letra, numero }): Column<Catorcena> => ({ header: letra, cell: numero, center: true })),
];

const describe = (r: Catorcena) => `catorcena ${r.id_catorcena} de ${r.anio}`;

/** Para el Año y Mes elegidos: el mes en que abre el calendario y las fechas que puede tomar Del (del mes anterior al mes siguiente). */
const rangoDel = (anio: string, mesNombre: string) => {
    const mes = MESES.indexOf(mesNombre);
    if (mes < 0 || anio.length !== 4) return undefined;
    const y = Number(anio);
    return {
        calendarDate: isoDate(new Date(y, mes, 1)),
        min: isoDate(new Date(y, mes - 1, 1)),
        max: isoDate(new Date(y, mes + 2, 0)),
    };
};

// Validaciones al Guardar y Modificar.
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
    // El año capturado; la tabla y el PDF muestran solo las catorcenas de ese año.
    const [anio, setAnio] = useState(() => String(new Date().getFullYear()));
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

    // La catorcena anterior: la del número previo en el mismo año o, para la 1, la última del año anterior.
    const anterior = (anio: number, catorcena: number) =>
        catorcena > 1
            ? rows.find((r) => r.anio === anio && Number(r.id_catorcena) === catorcena - 1)
            : rows.filter((r) => r.anio === anio - 1).sort((a, b) => Number(b.id_catorcena) - Number(a.id_catorcena))[0];

    // Llena Del, Al y Periodo en el formulario.
    const ponFechas = (del: string) => {
        for (const [key, value] of Object.entries(fechasDesde(del))) updateField(key as keyof CatorcenaForm, value);
    };

    const onKeyChange = keyChange(['anio', 'id_catorcena'], (f) => buscar(f.anio, f.id_catorcena));
    /* Al cambiar un campo: la Catorcena lleva su cero a la izquierda, Del calcula las demás fechas y, si el Año
       y la Catorcena son de un registro nuevo, Del se propone como el día siguiente al Al de la catorcena anterior. */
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
        if (!previa) return;
        const del = masDias(previa.fecha_fin, 1);
        ponFechas(del);
        /* Mes y Descripción se proponen (se pueden cambiar): el Mes es el del día 9 de la catorcena y la
           Descripción es su orden entre las catorcenas de ese Mes en el año (1ERA., 2DA. o 3ERA.). */
        const mes = MESES[aFecha(masDias(del, 8)).getMonth()];
        const delMes = rows.filter((r) => String(r.anio) === next.anio && r.mes.trim() === mes && r.fecha_ini.slice(0, 10) < del).length;
        updateField('mes', mes);
        updateField('descrip123', DESCRIPCIONES[Math.min(delMes, DESCRIPCIONES.length - 1)]);
    };

    // El calendario de Del abre en el Mes elegido y solo permite fechas de su rango.
    const rango = rangoDel(form.anio, form.mes);
    const camposCatorcena = CAMPOS_CATORCENA.map((campo) =>
        campo.key === 'fecha_ini' ? { ...campo, calendarDate: rango?.calendarDate, minDate: rango?.min, maxDate: rango?.max } : campo
    );

    // Primero el año más reciente; dentro de cada año, por número de catorcena.
    const sortedRows = useMemo(
        () => [...rows].sort((a, b) => b.anio - a.anio || Number(a.id_catorcena) - Number(b.id_catorcena)),
        [rows]
    );
    const filasDelAnio = useMemo(() => sortedRows.filter((r) => String(r.anio) === form.anio), [sortedRows, form.anio]);

    return (
        <CatalogoLayout
            tabLabel="Catálogo de catorcenas"
            statusLabel="Catálogo de Catorcenas"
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
                title: 'CATÁLOGO DE CATORCENAS EN EL AÑO',
                footerTitle: 'RptCatCatorcenas',
                columns: PDF_COLUMNS,
                rows: filasDelAnio,
                countLabel: 'Total Catorcenas Registradas',
                landscape: true,
                rowNote: { text: (r) => r.periodo, column: 1, span: 3 },
                boldRows: true,
                sections: [{ key: (r) => String(r.anio), label: (r) => `Año ${r.anio}`, column: 1, pageBreak: true }],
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
