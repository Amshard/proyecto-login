import { getPersonalVacacionesaExcel, getPersonalTaquillaConteo, getPersonalVacacionesReporte, type PersonalVacacionRep } from '../../api/catalogos';
import type { Column } from '../../components/DataTable';
import { descargaArchivo } from '../../utils/excel';
import { ddmmyyyy } from '../../utils/fechas';
import { openPdf } from '../../utils/openPdf';
import AExcelPage, { type CampoExcel, type OpcionExcel } from './AExcelPage';

const OPCION_EXCEL = 'Personal de Taquillas por programa vacacional (Excel)';
const OPCION_REPORTE = 'Personal de Taquillas por programa vacacional (Reporte)';

// Programas que corresponden a cada Periodo: el 1 del 1 al 13 y el 2 del 14 al 25.
const PROGRAMAS: Record<string, [number, number]> = { '1': [1, 13], '2': [14, 25] };

const validaPdo = (valor: string) =>
    PROGRAMAS[Number(valor)] ? '' : `El periodo ${valor} debe ser 1 o 2`;

/* Programa Inicial y Final, según el Periodo capturado en la opción Excel (clave PDO); si aún no hay Periodo, se
   acepta el rango de cualquiera de los dos. */
const validaPrograma = (valor: string, valores: Record<string, string>) => {
    const n = Number(valor);
    const pdo = valores[PDO()] ?? '';
    const rango = PROGRAMAS[Number(pdo)];
    if (rango) {
        const [de, a] = rango;
        return n >= de && n <= a ? '' : `El periodo ${Number(pdo)} debe ser del ${de} al ${a}`;
    }
    return Object.values(PROGRAMAS).some(([de, a]) => n >= de && n <= a)
        ? ''
        : 'El periodo debe ser del 1 al 13 o del 14 al 25';
};

const RANGO: CampoExcel[] = [
    { label: 'Año', digitos: 4 },
    // Periodo vacacional: solo 1 o 2.
    { label: 'Pdo', digitos: 1, valida: validaPdo },
];

const PROGRAMA: CampoExcel[] = [
    { label: 'Programa Inicial', digitos: 2, valida: validaPrograma, sinEtiqueta: true },
    { label: 'Programa Final', digitos: 2, valida: validaPrograma, sinEtiqueta: true },
];

const OPCIONES: OpcionExcel[] = [
    {
        label: OPCION_EXCEL,
        campos: RANGO,
        pregunta: '¿Desea generar el archivo de Personal y Vacaciones?',
    },

    {
        label: OPCION_REPORTE,
        titulo: 'Programa Inicial y Final',
        campos: PROGRAMA,
        pregunta: '¿Desea ver el reporte de Personal y Vacaciones?',
    },
];

/* Lugar de cada opción en OPCIONES, por su nombre, para que no importe el orden en que se pongan (los campos se
   guardan por `${opción}-${campo}`). El Pdo es el segundo campo de la opción Excel. */
const lugar = (label: string) => OPCIONES.findIndex((op) => op.label === label);
const PDO = () => `${lugar(OPCION_EXCEL)}-1`;

const fecha = (value: string | null) => (value ? ddmmyyyy(value.slice(0, 10)) : '');

/* Columnas del reporte: los dos periodos, cada uno con su encabezado arriba de Fecha y Días. `programa` es el
   Programa del Período del reporte (periodo1 o periodo2). */
const columnasReporte = (programa: (r: PersonalVacacionRep) => string): Column<PersonalVacacionRep>[] => {
    return [
        { header: 'Expediente', cell: (r) => r.id_expediente, center: true },
        { header: 'Nombre', cell: (r) => r.nombre },
        // Solo se escribe el Genero cuando es M.
        { header: 'Genero', cell: (r) => (r.sexo?.trim().toUpperCase() === 'M' ? 'M' : ''), center: true },
        // Solo se escribe Prejub cuando es Y.
        { header: 'Prejub', cell: (r) => (r.prejubilacion?.trim().toUpperCase() === 'Y' ? 'Y' : ''), center: true },
        { header: 'Línea', cell: (r) => r.id_linea, center: true },
        // Tramo, sin encabezado.
        { header: '', cell: (r) => r.id_tramo, center: true },
        { header: 'Turno', cell: (r) => r.turno, center: true }, 
        { header: 'Descansos', cell: (r) => r.id_descansos, center: true }, 
        { header: 'Perma.', cell: (r) => r.id_permanencia, center: true },    
        // Programa, sin encabezado y en negritas.
        { header: '', cell: programa, center: true, bold: true },
        { header: 'Fecha', above: 'Periodo 1', cell: (r) => fecha(r.fecha_ini1), center: true, centerHeader: true },
        { header: 'Días', above: 'Periodo 1', cell: (r) => r.dias1, center: true, centerHeader: true },
        // periodo2, bajo el encabezado Periodo 2 y sin encabezado propio.
        { header: '', above: 'Periodo 2', cell: (r) => r.periodo2, center: true, centerHeader: true },
        { header: 'Fecha', above: 'Periodo 2', cell: (r) => fecha(r.fecha_ini2), center: true, centerHeader: true },
        { header: 'Días', above: 'Periodo 2', cell: (r) => r.dias2, center: true, centerHeader: true },
    ];
};

// Abre el reporte en PDF, en el orden de la consulta, con un apartado por Programa.
const verReporte = async ([de, a]: string[]) => {
    const { periodo, rows } = await getPersonalVacacionesReporte(de, a);
    if (!rows.length) return 'No hay personal en esos programas';
    const programa = (r: PersonalVacacionRep) => (periodo === 1 ? r.periodo1 : r.periodo2) ?? '';
    // Total acumulado al terminar cada Programa (las filas ya vienen ordenadas por Programa).
    const acumulado = new Map<string, number>();
    rows.forEach((r, i) => acumulado.set(programa(r), i + 1));
    await openPdf({
        // El título lleva el total general.
        // El año es el de programa_vacacional_rep (el de sus filas).
        title: `PERSONAL DE TAQUILLAS POR PERIODO VACACIONAL DEL AÑO: ${rows[0].id_año ?? ''}`,
        footerTitle: 'RptPerrs_Vacaciones.rpt',
        columns: columnasReporte(programa),
        rows,
        sortById: false,
        landscape: true,
        fontSize: 8,
        // Renglones sin espacio entre ellos.
        rowPadding: 2,
        // Un apartado por Programa, sin título: solo su total, y cada uno empieza en una hoja nueva.
        sections: [{ key: programa, label: () => '', total: (g) => `Total de Registros: ${acumulado.get(programa(g[0]))}`, totalLeft: true, pageBreak: true }],
        // Sin la línea de total al final: el total general va en el título.
        showCount: false,
    });
    return 'Se generó el reporte de Personal y Vacaciones';
};

// La opción Reporte abre el PDF; la opción Excel genera el archivo.
const genera = async (valores: string[], elegida: number, todos: Record<string, string>) => {
    if (elegida === lugar(OPCION_REPORTE)) return verReporte(valores);
    if (elegida !== lugar(OPCION_EXCEL)) return '';
    const [anio, pdo] = valores;
    // El Excel también lee el Programa Inicial y Final (los campos de la opción Reporte).
    const reporte = lugar(OPCION_REPORTE);
    const de = todos[`${reporte}-0`] ?? '';
    const a = todos[`${reporte}-1`] ?? '';
    // El servidor arma el nombre, como Pdo_1_Del_Prog_3_Al_Prog_5_Personal_Y_Vacaciones.xls.
    const { archivo, nombre } = await getPersonalVacacionesaExcel(anio, pdo, de, a);
    const nombreArchivo = nombre || 'Personal_Y_Vacaciones.xls';
    descargaArchivo(nombreArchivo, archivo);
    return `Se generó el archivo ${nombreArchivo}`;
};

export default function PersonalVacaciones() {
    return <AExcelPage opcion="Personal Vacaciones" getRegistros={getPersonalTaquillaConteo} opciones={OPCIONES} lugares onGenera={genera} />;
}
