import { useMemo } from 'react';
import {
    apiErrorMessage,
    cambiaRolVigente,
    createRolDelAnio,
    deleteRolDelAnio,
    getRolesDelAnio,
    updateRolDelAnio,
    type RolDelAnio,
} from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import { useAuth } from '../../context/useAuth';
import DataTable, { type Column } from '../../components/DataTable';
import { ddmmyyyy, isoDate } from '../../utils/fechas';
import { CamposOutline } from '../Catalogos/CatalogoCampos';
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
import { SideButtons } from '../Procesos/ProcesoControls';
import './Utilerias.css';

/* Catálogo de Roles en el Año (cat_rolesdelaño): alta, cambio y baja de los 4 roles de cada año,
   y el botón Asigna Rol, que hace del rol seleccionado el rol vigente (tabla rolvigente). */

type RolForm = Record<'anio' | 'id_rol_anual' | 'nombre_rol' | 'meses_q_califica' | 'fecha_ini' | 'fecha_fin', string>;

const EMPTY_FORM: RolForm = { anio: '', id_rol_anual: '', nombre_rol: '', meses_q_califica: '', fecha_ini: '', fecha_fin: '' };

const ROLES = [
    { value: '1', label: 'PRIMER ROL' },
    { value: '2', label: 'SEGUNDO ROL' },
    { value: '3', label: 'TERCER ROL' },
    { value: '4', label: 'CUARTO ROL' },
];

const nombreRol = (rol: string) => ROLES.find((r) => r.value === rol)?.label ?? '';

const FIELDS = [
    { ...codeField('anio', 'Año', 5, { width: 50, numeric: true }), isKey: true },
    { ...codeField('id_rol_anual', 'Rol', 1, { width: 15, allowedChars: '1234' }), isKey: true, options: ROLES },
    // Se llena a partir del Rol (1 = PRIMER ROL, 2 = SEGUNDO ROL...), por eso no se puede teclear.
    { ...textField('nombre_rol', 'Nombre', 150, { maxLength: 12 }), readOnly: true },
    textField('meses_q_califica', 'Meses que Califica', 150, { maxLength: 12 }),
    dateField('fecha_ini', 'Del'),
    dateField('fecha_fin', 'Al'),
];

const COLUMNS: Column<RolDelAnio>[] = [
    { header: 'Año', cell: (r) => r.anio, center: true },
    { header: 'Rol', cell: (r) => r.id_rol_anual, center: true },
    { header: 'Nombre', cell: (r) => r.nombre_rol },
    { header: 'Meses que Califica', cell: (r) => r.meses_q_califica },
    { header: 'Del', cell: (r) => ddmmyyyy(r.fecha_ini), center: true },
    { header: 'Al', cell: (r) => ddmmyyyy(r.fecha_fin), center: true },
    { header: 'Estado', cell: (r) => r.estado, center: true },
];

const PDF_COLUMNS = COLUMNS.slice(1).map((c) =>
    c.header === 'Del' ? { ...c, header: 'Fecha Inicial' } : c.header === 'Al' ? { ...c, header: 'Fecha Final' } : c
);

// Convierte el formulario en el registro que se envía al servidor; el Estado se conserva del registro anterior.
const formToRow = (form: RolForm, previous?: RolDelAnio): RolDelAnio => ({
    anio: Number(form.anio),
    id_rol_anual: Number(form.id_rol_anual),
    nombre_rol: form.nombre_rol,
    meses_q_califica: form.meses_q_califica,
    fecha_ini: form.fecha_ini,
    fecha_fin: form.fecha_fin,
    estado: previous?.estado ?? null,
});

const describe = (r: RolDelAnio) => `${r.nombre_rol} ${r.anio}`;

export default function CambiaRol() {
    const [rows, setRows] = useCatalogoRows(getRolesDelAnio);
    const { user, refreshUser } = useAuth();
    // Todos los campos deben estar llenos para Guardar y Modificar (por omisión todos los de EMPTY_FORM son obligatorios).
    const catalogoForm = useCatalogoForm(EMPTY_FORM, {
        fields: FIELDS,
        checks: {
            fecha_ini: (v) => (v === isoDate() ? 'El campo Del no puede ser la fecha de hoy.' : undefined),
            fecha_fin: (v, f) =>
                v === isoDate()
                    ? 'El campo Al no puede ser la fecha de hoy.'
                    : f.fecha_ini && v < f.fecha_ini
                      ? 'El campo Al no puede ser anterior al campo Del.'
                      : undefined,
        },
    });
    const { form, selected, keyChange, updateField } = catalogoForm;
    const actions = catalogoActions(setRows, catalogoForm, formToRow, {
        create: createRolDelAnio,
        update: updateRolDelAnio,
        remove: deleteRolDelAnio,
        describe,
    });

    // Al teclear Año y Rol, si ya existe ese registro se muestra en el formulario.
    const onKeyChange = keyChange(['anio', 'id_rol_anual'], (f) =>
        rows.find((r) => String(r.anio) === f.anio && String(r.id_rol_anual) === f.id_rol_anual)
    );
    const onFieldChange = (field: keyof RolForm, value: string) => {
        // Al teclear Año con un registro en pantalla se limpian las casillas, incluido el Rol.
        if (field === 'anio' && selected) return onKeyChange(field, value, { id_rol_anual: '' });
        onKeyChange(field, value);
        if (field === 'id_rol_anual') updateField('nombre_rol', nombreRol(value));
    };

    /* Asigna Rol revisa, en orden, antes de continuar:
       1. Que el rol no esté ya ROLADO.
       2. Que sea el rol que sigue al rol vigente en la secuencia 1 > 2 > 3 > 4 > 1: Rol vigente + 1, en el año
          del rol vigente (según su fecha_fin), o el Rol 1 del año siguiente después del Rol 4, ya que un PRIMER ROL
          inicia a fines de noviembre del año anterior. Si no lo es, se pregunta si se desea asignar de todos modos.
       3. Que se confirmen el respaldo y la asignación; si se cancela cualquiera de los dos, se avisa. */
    const asignaRol = async () => {
        const rol = selected as RolDelAnio | null;
        if (!rol) return;
        if (rol.estado === 'ROLADO') {
            window.alert('Este Rol ya NO se puede asignar');
            return;
        }
        const vigente = user?.rol_vigente;
        if (!vigente) {
            window.alert('No hay un Rol vigente.');
            return;
        }
        const siguiente = (vigente.id_rol_anual % 4) + 1;
        const anio = Number(vigente.fecha_fin.slice(0, 4)) + (siguiente === 1 ? 1 : 0);
        // Si no es el rol que sigue, se pregunta en lugar de bloquear; si se acepta, continúa la asignación.
        if ((rol.anio !== anio || rol.id_rol_anual !== siguiente) && !window.confirm('El Rol NO es el que corresponde ¿Desea continuar?')) {
            window.alert('Proceso cancelado');
            return;
        }
        if (!window.confirm('Antes de asignar el nuevo Rol respalde por favor ¿Ya hizo su respaldo?') || !window.confirm(`¿Desea asignar el ${describe(rol)} para el siguiente Trimestre?`)) {
            window.alert('Proceso cancelado');
            return;
        }
        // En el servidor, en una sola transacción, se borra el registro de rolvigente y se reemplaza por el rol
        // seleccionado; después se recarga el usuario para que la barra de estado muestre el nuevo rol vigente.
        try {
            await cambiaRolVigente(rol);
            await refreshUser();
        } catch (error) {
            window.alert(apiErrorMessage(error, 'No se pudo asignar el Rol.'));
            return;
        }
        window.alert(`Se asignó el ${describe(rol)}`);
    };

    const sortedRows = useMemo(
        // Primero el Año más reciente; dentro de cada año, del Rol 4 al 1.
        () => [...rows].sort((a, b) => b.anio - a.anio || b.id_rol_anual - a.id_rol_anual),
        [rows]
    );
    // El PDF va al revés: primero el Año más antiguo; dentro de cada año, del Rol 1 al 4.
    const pdfRows = useMemo(() => [...sortedRows].reverse(), [sortedRows]);

    return (
        <CatalogoLayout
            tabLabel="Catálogo de Roles en el Año"
            statusLabel="Roles en el Año"
            {...layoutProps(rows, catalogoForm, actions)}
            actions={selected && <SideButtons buttons={[{ label: 'Asigna Rol', onClick: asignaRol }]} />}
            fields={<CamposOutline completo fields={FIELDS} form={form} onChange={onFieldChange} />}
            reportTitle="Roles en el Año"
            pdf={{
                title: 'CATÁLOGO DE ROLES EN EL AÑO',
                footerTitle: 'RptRolesDelAño',
                columns: PDF_COLUMNS,
                rows: pdfRows,
                keepTogether: true,
                countLabel: 'Total de Roles en el Catálogo',
                sections: [
                    {
                        key: (r) => String(r.anio),
                        label: (r) => `Año ${r.anio}`,
                        total: (rs) => `Total de ${rs.length} Roles en el Año ${rs[0].anio}`,
                        noLine: true,
                    },
                ],
            }}
        >
            <DataTable
                title="Roles"
                className="stc-table-roles"
                rowHeader={2}
                columns={COLUMNS}
                rows={sortedRows}
                {...tablaProps<RolDelAnio>(catalogoForm)}
            />
        </CatalogoLayout>
    );
}
