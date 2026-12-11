import {
    apiErrorMessage,
    calificaProvisional,
    createPersonalGaceta,
    deletePersonalGaceta,
    getPersonalGaceta,
    getPersonalTaquilla,
    getRolTaquilla,
    type PersonalGaceta,
    type PersonalTaquilla,
    type RolTaquilla,
    updatePersonalGaceta,
} from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import DataTable, { type Column } from '../../components/DataTable';
import { ddmmyyyy } from '../../utils/fechas';
import { CamposFila, CamposStack } from './CatalogoCampos';
import {
    catalogoActions,
    codeField,
    dateField,
    expedienteField,
    layoutProps,
    tablaProps,
    textField,
    texto,
    useCatalogoForm,
    useCatalogoRows,
} from './useCatalogo';

/* Personal de Taquilla Provisional (por gaceta): alta, cambio y baja del personal provisional por el cierre de
   las líneas 1 y 12. Los datos de la persona y de su lugar en el rol se muestran a partir del expediente. */

// Valores del formulario; todos son texto mientras se capturan.
type GacetaForm = Record<keyof PersonalGaceta, string>;

const EMPTY_FORM: GacetaForm = { exp: '', permiso: 'L00', fecha: '' };

// Medidas de las cajas pequeñas.
const SMALL = { width: 60, wrap: 70 };

// Expediente (la llave), Permiso, y los datos de la persona (solo lectura).
const MAIN_FIELDS = [
    { ...expedienteField('exp'), isKey: true, accept: (v: string) => v !== '0' },
    codeField('permiso', 'Permiso', 4, { width: 57, wrap: 70 }),
    { ...textField('nombre', 'Nombre', 280, { maxLength: 50 }), readOnly: true },
    { ...codeField('jub', 'Jub', 1, { wrap: 70 }), readOnly: true },
    { ...codeField('genero', 'Genero', 1, { wrap: 70 }), readOnly: true },
    { ...dateField('ingreso', 'Ingreso'), readOnly: true },
];

// Fecha de inicio, en la fila del rol.
const FECHA = dateField('fecha', '');

const POSICION_ROL = codeField('posicionRol', 'Posición en el ROL', 4, { width: 100, wrap: 104 });

// Datos del lugar en el rol (solo lectura).
const ROL_FIELDS = [
    { ...POSICION_ROL, wrapStyle: { ...POSICION_ROL.wrapStyle, textAlign: 'left' as const } },
    codeField('tramo', 'Tramo', 4, SMALL),
    codeField('faltas', 'Faltas', 4, SMALL),
    codeField('taquilla', 'Taquilla', 4, SMALL),
    codeField('categoria', 'Categoria', 4, SMALL),
    codeField('descansos', 'Descansos', 4, SMALL),
    codeField('lugar', 'Lugar', 4, SMALL),
    codeField('calificacion', 'Calificacion', 4, SMALL),
    codeField('turno', 'Turno', 4, SMALL),
    codeField('perm', 'Perm', 4, SMALL),
].map((f) => ({ ...f, readOnly: true }));

// Solo la fecha (sin hora).
const day = (value: unknown) => texto(value).slice(0, 10);

// Datos de la persona y de su lugar en el rol, para mostrarlos en los campos.
const lookedUp = (person: PersonalTaquilla | undefined, rol: RolTaquilla | undefined) => ({
    nombre: texto(person?.nombre),
    jub: texto(person?.prejubilacion),
    genero: texto(person?.sexo),
    ingreso: day(person?.fecha_ingreso),
    posicionRol: texto(rol?.numero),
    tramo: texto(rol?.id_tramo),
    faltas: texto(rol?.faltas),
    taquilla: texto(rol?.id_taquilla),
    categoria: texto(rol?.categoria),
    descansos: texto(rol?.id_descansos),
    lugar: texto(rol?.lugar),
    calificacion: texto(rol?.calificacion),
    turno: texto(rol?.turno),
    perm: texto(rol?.id_permanencia),
});

// Fecha en dd/mm/aaaa.
const formatFecha = (value: unknown) => ddmmyyyy(day(value));

// Columnas de la tabla.
const COLUMNS: Column<PersonalGaceta>[] = [
    { header: 'Expediente', cell: (r) => r.exp },
    { header: 'Permiso', cell: (r) => r.permiso },
    { header: 'Fecha inicio', cell: (r) => formatFecha(r.fecha) },
];

export default function PersonalProvisional() {
    const [rows, setRows] = useCatalogoRows(getPersonalGaceta);
    const [personal] = useCatalogoRows(getPersonalTaquilla);
    const [rolRows] = useCatalogoRows(getRolTaquilla);
    const catalogoForm = useCatalogoForm(EMPTY_FORM, {
        required: ['exp', 'permiso'],
        checks: { exp: (v) => (Number(v) >= 1 ? undefined : 'El campo Expediente debe ser un número mayor a 0.') },
        noUpper: ['fecha'],
        fields: [...MAIN_FIELDS, FECHA, ...ROL_FIELDS],
    });
    const { form, selected, keyChange, validate } = catalogoForm;

    // La persona y el lugar del rol del expediente tecleado, y los valores que muestran los campos.
    const personOf = (exp: number) => personal.find((p) => p.id_expediente === exp);
    const exp = Number(form.exp);
    const rol = exp ? rolRows.find((r) => r.id_expediente === exp) : undefined;
    const shown = { ...form, ...lookedUp(personOf(exp), rol) };

    const actions = catalogoActions(
        setRows,
        catalogoForm,
        (f): PersonalGaceta => ({ exp: Number(f.exp), permiso: f.permiso || null, fecha: f.fecha || null }),
        {
            create: createPersonalGaceta,
            update: updatePersonalGaceta,
            remove: (r) => deletePersonalGaceta(r.exp),
        }
    );
    const onFieldChange = keyChange(['exp'], (f) => rows.find((r) => String(r.exp) === f.exp));

    // Solo se guarda si el expediente tiene lugar en el rol.
    const onSave = async () => {
        if (!validate()) return false;
        if (!rol) {
            window.alert('No existe en el ROL');
            return false;
        }
        return actions.onSave();
    };

    // Botón "Califica Turnos=4 Líneas=4": actualiza la calificación del personal provisional en el servidor.
    const califica = async () => {
        if (!window.confirm('¿Actualiza calificaciónes a Personal Provisional?')) return;
        try {
            const updated = await calificaProvisional();
            window.alert(`Calificación actualizada: Turnos=4 y Líneas=4 en ${updated} expediente(s).`);
        } catch (error) {
            window.alert(apiErrorMessage(error, 'No se pudo actualizar la calificación.'));
        }
    };

    // Permiso solo se puede cambiar con un registro seleccionado.
    const mainFields = MAIN_FIELDS.map((f) => (f.key === 'permiso' ? { ...f, readOnly: selected === null } : f));
    const onChange = (key: string, value: string) => onFieldChange(key as keyof GacetaForm, value);

    // Columnas del PDF, con el nombre y la fecha de ingreso de cada persona.
    const pdfColumns: Column<PersonalGaceta>[] = [
        { header: 'Expediente', cell: (r) => r.exp },
        { header: 'Linea', cell: (r) => r.permiso },
        { header: 'Fecha', cell: (r) => day(r.fecha) },
        { header: 'Nombre', cell: (r) => personOf(r.exp)?.nombre, centerHeader: true },
        { header: 'Fecha Ing', cell: (r) => day(personOf(r.exp)?.fecha_ingreso) },
    ];

    return (
        <CatalogoLayout
            tabLabel="Personal de Taquilla Provisional"
            statusLabel="Personal de Taquilla por Gaceta"
            {...layoutProps(rows, catalogoForm, actions)}
            onSave={onSave}
            reportButton="Califica Turnos=4 Líneas=4"
            onReportButton={califica}
            fields={
                <CamposStack>
                    <CamposFila fields={mainFields} form={shown} onChange={onChange} />
                    <CamposFila rol fields={[FECHA, ...ROL_FIELDS]} form={shown} onChange={onChange} />
                </CamposStack>
            }
            pdf={{
                title: 'PERSONAL PROVISIONAL POR CIERRE DE LINEA 1 Y 12',
                footerTitle: 'RptCatGaceta',
                columns: pdfColumns,
                rows,
                countText: (r) => [`Total de Taquilleras: ${r.length}`, 'Total General de Taquilleras:'],
                countBold: true,
                countUnderline: true,
            }}
        >
            <DataTable
                title="Personal"
                className="stc-table-provisional stc-table-narrow"
                rowHeader
                columns={COLUMNS}
                rows={rows}
                {...tablaProps<PersonalGaceta>(catalogoForm)}
            />
        </CatalogoLayout>
    );
}
