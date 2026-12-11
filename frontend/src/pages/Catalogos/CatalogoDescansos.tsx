import { createDescanso, deleteDescanso, type Descanso, getDescansos } from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import DataTable, { type Column } from '../../components/DataTable';
import { CamposOutline } from './CatalogoCampos';
import { catalogoActions, codeField, layoutProps, tablaProps, textField, useCatalogoForm, useCatalogoRows } from './useCatalogo';

/* Catálogo de Descansos: los pares de días de descanso. La clave son dos dígitos (1 = lunes ... 7 = domingo),
   y el segundo día debe ser el siguiente del primero; 00 es sin descanso. Los nombres se llenan solos. */

// Valores del formulario; todos son texto mientras se capturan.
type DescansoForm = Record<keyof Descanso, string>;

const EMPTY_FORM: DescansoForm = { id_descansos: '', iniciales: '', descanso1: '', descanso2: '' };

const FIELDS = [
    {
        ...codeField('id_descansos', 'Descansos', 2, { numeric: true, allowedChars: '01234567' }),
        isKey: true,
        accept: (v: string) => v.length < 2 || isValidClave(v),
    },
    { ...codeField('iniciales', 'Iniciales', 2), readOnly: true },
    { ...textField('descanso1', 'Descanso 1', 150, { maxLength: 10 }), readOnly: true },
    { ...textField('descanso2', 'Descanso 2', 150, { maxLength: 10 }), readOnly: true },
];

// Clave válida: 00, o dos días consecutivos (de domingo sigue lunes: 71).
const isValidClave = (clave: string) => {
    if (clave === '00') return true;
    const [first, second] = [...clave].map(Number);
    return first >= 1 && first <= 7 && second === (first % 7) + 1;
};

const DAYS = ['', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'];

// Iniciales y nombres de los dos días de una clave.
const claveDays = (clave: string) => {
    const [descanso1 = '', descanso2 = ''] = [...clave].map((d) => DAYS[Number(d)] ?? '');
    return { iniciales: descanso1.charAt(0) + descanso2.charAt(0), descanso1, descanso2 };
};

const COLUMNS: Column<Descanso>[] = [
    { header: 'Descansos', cell: (r) => r.id_descansos, center: true },
    { header: 'Iniciales', cell: (r) => r.iniciales, center: true },
    { header: 'Descanso 1', cell: (r) => r.descanso1, center: true },
    { header: 'Descanso 2', cell: (r) => r.descanso2, center: true },
];

export default function CatalogoDescansos() {
    const [rows, setRows] = useCatalogoRows(getDescansos);
    const catalogoForm = useCatalogoForm(EMPTY_FORM, { fields: FIELDS });
    const { form, selected, keyChange, updateField } = catalogoForm;
    // Los descansos no se modifican, solo se dan de alta o de baja.
    const actions = catalogoActions(setRows, catalogoForm, (f) => ({ ...f }), {
        create: createDescanso,
        remove: (r) => deleteDescanso(r.id_descansos),
    });
    // Antes de Guardar revisa que la clave sea válida.
    const onSave = async () => {
        if (form.id_descansos.trim() !== '' && !isValidClave(form.id_descansos)) {
            window.alert('La clave del segundo descanso debe de ser consecutivo');
            return false;
        }
        return actions.onSave();
    };
    const onKeyChange = keyChange(['id_descansos'], (f) => rows.find((r) => String(r.id_descansos) === f.id_descansos));
    // Al teclear una clave nueva se llenan sus días.
    const onFieldChange = (field: keyof DescansoForm, value: string) => {
        onKeyChange(field, value);
        if (field !== 'id_descansos' || rows.some((r) => String(r.id_descansos) === value)) return;
        for (const [key, day] of Object.entries(claveDays(value))) updateField(key as keyof DescansoForm, day);
    };

    return (
        <CatalogoLayout
            tabLabel="Catálogo de Descansos"
            {...layoutProps(rows, catalogoForm, actions)}
            onSave={onSave}
            fields={<CamposOutline fields={FIELDS} form={form} onChange={onFieldChange} lockValues={selected !== null} />}
            pdf={{ title: 'CATÁLOGO DE DESCANSOS', footerTitle: 'RptCatDescansos', columns: COLUMNS, rows, countLabel: 'Total de Descansos', countText: (r) => `Total de Descansos      ${r.length}`, countSplitNumber: true, inset: 80 }}
        >
            <DataTable
                title="Descansos"
                className="stc-table-descansos stc-table-narrow"
                columns={COLUMNS}
                rows={rows}
                {...tablaProps<Descanso>(catalogoForm)}
            />
        </CatalogoLayout>
    );
}
