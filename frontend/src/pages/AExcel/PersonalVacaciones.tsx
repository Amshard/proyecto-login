import { getPersonalVacacionesaExcel, getPersonalVacacionesReporte, type PersonalVacacionRep } from '../../api/catalogos';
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

// Columnas del reporte; las del periodo cambian según el Período (RptPerrs_Vacaciones / RptPerrs_Vacaciones2).
const columnasReporte = (periodo: 1 | 2): Column<PersonalVacacionRep>[] => {
    const pdo = periodo === 1
        ? { programa: (r: PersonalVacacionRep) => r.periodo1, inicio: (r: PersonalVacacionRep) => r.fecha_ini1, dias: (r: PersonalVacacionRep) => r.dias1 }
        : { programa: (r: PersonalVacacionRep) => r.periodo2, inicio: (r: PersonalVacacionRep) => r.fecha_ini2, dias: (r: PersonalVacacionRep) => r.dias2 };
    return [
        { header: 'Expediente', cell: (r) => r.id_expediente, center: true },
        { header: 'Nombre', cell: (r) => r.nombre },
        { header: 'Sexo', cell: (r) => r.sexo, center: true },
        { header: 'Fecha Ingreso', cell: (r) => fecha(r.fecha_ingreso), center: true },
        { header: 'Prejub.', cell: (r) => r.prejubilacion, center: true },
        { header: 'Línea', cell: (r) => r.id_linea, center: true },
        { header: 'Tramo', cell: (r) => r.id_tramo, center: true },
        { header: 'Turno', cell: (r) => r.turno, center: true },
        { header: 'Descansos', cell: (r) => r.id_descansos, center: true },
        { header: 'Perma.', cell: (r) => r.id_permanencia, center: true },
        { header: 'Programa', cell: pdo.programa, center: true },
        { header: 'Fecha Inicio', cell: (r) => fecha(pdo.inicio(r)), center: true },
        { header: 'Días', cell: pdo.dias, center: true },
    ];
};

// Abre el reporte en PDF, en el orden de la consulta, con un apartado por Programa.
const verReporte = async ([de, a]: string[]) => {
    const { periodo, rows } = await getPersonalVacacionesReporte(de, a);
    if (!rows.length) return 'No hay personal en esos programas';
    const programa = (r: PersonalVacacionRep) => (periodo === 1 ? r.periodo1 : r.periodo2) ?? '';
    await openPdf({
        title: 'PERSONAL DE TAQUILLAS POR PROGRAMA VACACIONAL',
        subtitle: `Período ${periodo}, del Programa ${Number(de)} al ${Number(a)}`,
        footerTitle: periodo === 1 ? 'RptPerrs_Vacaciones' : 'RptPerrs_Vacaciones2',
        columns: columnasReporte(periodo),
        rows,
        sortById: false,
        landscape: true,
        fontSize: 8,
        sections: [{ key: programa, label: (r) => `Programa ${programa(r)}`, total: (g) => `Total: ${g.length}` }],
        countLabel: 'Total de Personal',
    });
    return 'Se generó el reporte de Personal y Vacaciones';
};

// La opción Reporte abre el PDF; la opción Excel genera el archivo.
const genera = async (valores: string[], elegida: number) => {
    if (elegida === lugar(OPCION_REPORTE)) return verReporte(valores);
    if (elegida !== lugar(OPCION_EXCEL)) return '';
    const [anio, pdo] = valores;
    // El servidor arma el nombre, como Pdo_1_Del_Prog_1_Al_Prog_12_Personal_Y_Vacaciones.xls.
    const { archivo, nombre } = await getPersonalVacacionesaExcel(anio, pdo);
    const nombreArchivo = nombre || 'Personal_Y_Vacaciones.xls';
    descargaArchivo(nombreArchivo, archivo);
    return `Se generó el archivo ${nombreArchivo}`;
};

export default function PersonalVacaciones() {
    return <AExcelPage opcion="Personal Vacaciones" opciones={OPCIONES} lugares onGenera={genera} />;
}
