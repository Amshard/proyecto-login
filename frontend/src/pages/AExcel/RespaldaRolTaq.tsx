import { getRespaldaRolaExcel, getPersonalTaquillaConteo } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor arma el nombre con el rol vigente y el año actual (Rol-4-2026-BD_cat_personal_Taquilla.xls).
const genera = async () => {
    const { archivo, nombre } = await getRespaldaRolaExcel();
    const nombreArchivo = nombre || 'BD_Rol_Taquilla.xls';
    descargaArchivo(nombreArchivo, archivo)
    return `Se generó ${nombreArchivo}`;
};

export default function RespaldaRolTaq() {
    return (
        <AExcelPage
            opcion="Rol de Taquilla Vigente, Base de Datos a Excel"
            getRegistros={getPersonalTaquillaConteo}
            anio={false}
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo BD_Rol_Taquilla.xls?"
        />
    );
}
