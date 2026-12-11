import { useState } from 'react';
import { flushSync } from 'react-dom';
import {
    apiErrorMessage,
    getRolesDelAnio,
    getRolesHist,
    isConflict,
    type RolDelAnio,
    respaldaRolVigente,
    type RespaldoRol,
    type RolHist,
} from '../../api/catalogos';
import CatalogoLayout from '../../components/CatalogoLayout';
import DataTable, { type Column } from '../../components/DataTable';
import { ManualField, type ManualFieldConfig } from '../../components/ManualField';
import { useAuth } from '../../context/useAuth';
import type { RolVigente } from '../../types/auth.types';
import { ddmmyyyy } from '../../utils/fechas';
import { codeField, dateField, recarga, textField, texto, useCatalogoRows } from '../Catalogos/useCatalogo';
import { sameHeight } from './procesoFields';
import ProgressBar from './ProgressBar';
import { useLugaresOcupados } from './useLugaresOcupados';
import '../Catalogos/Catalogos.css';
import './Procesos.css';

/* Respalda Rol Vigente: copia el rol de taquilla vigente al histórico (botón Grava Rol Vigente) y muestra los
   roles ya respaldados. Si el rol vigente ya fue rolado, lo que se respalda es el rol siguiente. */

// Campos del formulario (todos de solo lectura).
type RespaldoKey = 'rol1' | 'rol2' | 'rol3' | 'fecha_inicial' | 'fecha_final' | 'meses_califica' | 'estado';

// Rol Vigente: año, número y nombre del rol, en una sola fila.
const ROL_FIELDS = [
    codeField('rol1', 'Rol Vigente', 4, { width: 50, wrap: 50 }),
    codeField('rol2', ' ', 5, { width: 40, wrap: 40 }),
    textField('rol3', ' ', 110),
].map(sameHeight);

// Estado se muestra tal cual, sin pasar a mayúsculas.
const ESTADO = textField('estado', 'Estado', 100);

// Fechas, meses que califica y estado.
const FIELDS = [
    dateField('fecha_inicial', 'Fecha Inicial'),
    dateField('fecha_final', 'Fecha Final'),
    textField('meses_califica', 'Meses Califica', 110),
    { ...ESTADO, inputStyle: { ...ESTADO.inputStyle, textTransform: 'none' as const } },
].map(sameHeight);

/* Pasa un rol (el vigente o el siguiente) a los campos del formulario; el año sale de su fecha final
   y el estado es ROLADO o NO ROLADO. */
const rolForm = (rol: RolVigente | null | undefined): Record<RespaldoKey, string> => ({
    rol1: texto(rol?.fecha_fin).slice(0, 4),
    rol2: texto(rol?.id_rol_anual),
    rol3: texto(rol?.nombre_rol),
    fecha_inicial: texto(rol?.fecha_ini).slice(0, 10),
    fecha_final: texto(rol?.fecha_fin).slice(0, 10),
    meses_califica: texto(rol?.meses_q_califica),
    estado: rol ? (texto(rol.estatus_roldescansos).trim().toUpperCase() === 'ROLADO' ? 'ROLADO' : 'NO ROLADO') : '',
});

// Pregunta cuando ese rol ya está en el histórico.
const reemplazo = ({ anio, rol_num }: { anio: number; rol_num: number }) => `El Rol ${anio} ${rol_num} Ya Fue Gravado ¿Desea Reemplazarlo?`;

// Nombre de cada campo, para avisar cuáles faltan.
const CAMPOS: [RespaldoKey, string][] = [
    ['rol1', 'Año'],
    ['rol2', 'Rol'],
    ['rol3', 'Nombre del Rol'],
    ['fecha_inicial', 'Fecha Inicial'],
    ['fecha_final', 'Fecha Final'],
    ['meses_califica', 'Meses Califica'],
    ['estado', 'Estado'],
];

// Avisa qué campos del rol están vacíos; devuelve true si falta alguno.
const falta = (rol: Record<RespaldoKey, string>) => {
    const faltan = CAMPOS.filter(([key]) => !rol[key].trim()).map(([, campo]) => campo);
    if (faltan.length === 0) return false;
    window.alert(`Falta seleccionar ${faltan.join(', ')}.`);
    return true;
};

/* Datos del rol vigente y del rol siguiente (1 > 2 > 3 > 4 > 1 del año siguiente) para decidir qué respaldar.
   El rol siguiente se busca en el catálogo de roles del año. */
const estado = (rolVigente: RolVigente | null | undefined, rolesDelAnio: RolDelAnio[]) => {
    const vigente = rolForm(rolVigente);
    const anio = Number(vigente.rol1);
    const num = Number(vigente.rol2);
    const [anioSig, numSig] = num >= 4 ? [anio + 1, 1] : [anio, num + 1];
    const proximo = rolesDelAnio.find((r) => r.anio === anioSig && r.id_rol_anual === numSig);
    const siguienteForm = proximo
        ? rolForm({ ...proximo, estatus_roldescansos: 'ROLADO' })
        : { ...rolForm(null), rol1: String(anioSig), rol2: String(numSig), estado: 'NO ROLADO' };
    return { vigente, rolado: vigente.estado === 'ROLADO', anioSig, numSig, proximo, siguienteForm };
};

// Espera a que la pantalla se dibuje, para que los cambios se vean antes de un mensaje.
const pintado = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

// Espera a que la barra de avance termine de llenarse.
const llenado = () => new Promise<void>((resolve) => setTimeout(resolve, 250));

// Fecha en dd/mm/aaaa ('' si no hay).
const fecha = (value: string | null) => (value ? ddmmyyyy(value.slice(0, 10)) : '');

// Columnas de la tabla de roles respaldados en el histórico.
const COLUMNS: Column<RolHist>[] = [
    { header: 'Año', cell: (r) => r.rol_anio, center: true },
    { header: 'Rol', cell: (r) => r.rol_num, center: true },
    { header: 'Mes Inicio', cell: (r) => r.inc_cargadas, center: true },
    { header: 'Fecha Inicio', cell: (r) => fecha(r.fec_ini_rol), center: true },
    { header: 'Fecha Fin', cell: (r) => fecha(r.fec_fin_rol), center: true },
    { header: 'Fecha Respaldo', cell: (r) => fecha(r.fecha_respaldo), center: true },
    { header: 'Lugares', cell: (r) => r.conta, center: true },
];

export default function RespaldaRolVigente() {
    /* Histórico, roles del año, lugares ocupados (recuadro Registros), si se muestra el rol siguiente
       y el avance del respaldo. */
    const [rows, setRows, recargaRows] = useCatalogoRows(getRolesHist);
    const [rolesDelAnio, setRolesDelAnio, recargaRolesDelAnio] = useCatalogoRows(getRolesDelAnio);
    const [ocupados, recargaOcupados] = useLugaresOcupados();
    const [siguiente, setSiguiente] = useState(false);
    const [progreso, setProgreso] = useState(0);
    const { user, refreshUser } = useAuth();
    // El formulario muestra el rol vigente, o el siguiente cuando ese es el que se va a respaldar.
    const { vigente, siguienteForm } = estado(user?.rol_vigente, rolesDelAnio);
    const form = siguiente ? siguienteForm : vigente;
    // Dibuja un campo de solo lectura con su valor.
    const field = (config: ManualFieldConfig<RespaldoKey>) => (
        <ManualField key={config.key} config={config} value={form[config.key]} onChange={() => {}} readOnly />
    );

    // Actualizar: vuelve a mostrar el rol vigente y recarga todo.
    const actualiza = () => {
        setSiguiente(false);
        setProgreso(0);
        recarga(recargaRows, recargaOcupados, recargaRolesDelAnio, refreshUser)();
    };


    /* Grava Rol Vigente:
       1. Vuelve a leer el histórico, los roles del año y el rol vigente, para trabajar con datos al día.
       2. Revisa que el rol vigente tenga todos sus datos.
       3. Si ya fue rolado, pide confirmar que se respalde el rol siguiente, que debe existir y estar completo.
       4. Pide confirmar el respaldo, o el reemplazo si ese rol ya está en el histórico, y guarda. */
    const respalda = async () => {
        let historico: RolHist[];
        let fresco: ReturnType<typeof estado>;
        try {
            // Las tres lecturas a la vez.
            const [hist, roles, usuario] = await Promise.all([getRolesHist(), getRolesDelAnio(), refreshUser()]);
            setRows(hist);
            setRolesDelAnio(roles);
            setSiguiente(false);
            historico = hist;
            fresco = estado(usuario.rol_vigente, roles);
        } catch (error) {
            window.alert(apiErrorMessage(error, 'No se pudo leer el Rol Vigente.'));
            return;
        }
        // La cuenta de lugares ocupados se actualiza aparte; si falla no detiene el respaldo.
        recargaOcupados().catch(() => {});
        setProgreso(0);
        await pintado();
        const { vigente, rolado, anioSig, numSig, proximo, siguienteForm } = fresco;
        if (falta(vigente)) return;
        // El rol que se respalda y si ya está en el histórico.
        const aRespaldar = rolado ? siguienteForm : vigente;
        const datos = { anio: Number(aRespaldar.rol1), rol_num: Number(aRespaldar.rol2) };
        const gravado = historico.some((r) => r.rol_anio === datos.anio && r.rol_num === datos.rol_num);
        if (rolado) {
            if (!window.confirm(`El rol vigente ya fué rolado, a partir de este momento los cambios se guardarán en el Rol ${anioSig} ${numSig} ¿Desea respaldar?`)) {
                cancela();
                return;
            }
            if (!proximo) {
                window.alert('No esta dado de alta el ROL Siguiente');
                return;
            }
            // Muestra el rol siguiente en el formulario antes de seguir preguntando.
            flushSync(() => setSiguiente(true));
            await pintado();
            if (falta(siguienteForm)) return;
        }
        if (gravado) {
            if (!window.confirm(reemplazo(datos))) {
                cancela();
                return;
            }
        } else if (!window.confirm(`¿Desea continuar con el Respaldo?`)) {
            cancela();
            return;
        }
        await guarda({ ...datos, reemplaza: gravado });
    };

    // Cancela el proceso y vuelve a mostrar el rol vigente.
    const cancela = () => {
        setProgreso(0);
        setSiguiente(false);
        window.alert('Proceso Cancelado...');
    };

    /* Envía el respaldo al servidor mientras la barra avanza hacia el 90%. Si el servidor responde que ese rol
       ya está en el histórico (conflicto), pregunta si se reemplaza y lo vuelve a enviar. Al terminar llena la
       barra, avisa cuántos lugares se respaldaron y recarga la tabla. */
    const guarda = async (datos: RespaldoRol) => {
        let avance = 0;
        // La barra se acerca poco a poco al 90% mientras se espera la respuesta.
        const avanza = () => {
            setProgreso(0);
            avance = window.setInterval(() => setProgreso((p) => p + (90 - p) * 0.1), 100);
        };
        // Detiene la barra en el valor dado.
        const termina = (valor: number) => {
            window.clearInterval(avance);
            setProgreso(valor);
        };
        let respaldados: number;
        try {
            avanza();
            try {
                respaldados = await respaldaRolVigente(datos);
            } catch (error) {
                if (!isConflict(error)) throw error;
                termina(0);
                await pintado();
                if (!window.confirm(reemplazo(datos))) {
                    cancela();
                    return;
                }
                avanza();
                respaldados = await respaldaRolVigente({ ...datos, reemplaza: true });
            }
        } catch (error) {
            termina(0);
            window.alert(apiErrorMessage(error, 'No se pudo respaldar el Rol Vigente.'));
            return;
        }
        termina(100);
        await llenado();
        window.alert(`Se respaldaron ${respaldados} lugares del Rol ${datos.anio} ${datos.rol_num}.`);
        setProgreso(0);
        recarga(recargaRows, recargaOcupados)();
    };

    return (
        <CatalogoLayout
            tabLabel="Respalda Rol Vigente"
            hideTabs
            statusLabel="Respaldo Base de Datos"
            count={ocupados}
            reportButton="Grava Rol Vigente"
            onReportButton={respalda}
            onActualizar={actualiza}
            fields={
                <div className="stc-manual-fields">
                    <fieldset className="stc-campos-titulado">
                        <legend className="stc-report-options-title">Respalda el Rol Vigente</legend>
                        <div className="stc-campos-outline">
                            <div className="stc-field-group">{ROL_FIELDS.map(field)}</div>
                            {FIELDS.map(field)}
                        </div>
                    </fieldset>
                    <ProgressBar value={progreso} />
                </div>
            }
        >
            <DataTable title="Roles Respaldados en el Historico" className="stc-table-rol" rowHeader={2} columns={COLUMNS} rows={rows} />
        </CatalogoLayout>
    );
}
