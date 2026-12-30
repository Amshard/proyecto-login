import { getRespaldaRolaExcel } from '../../api/catalogos';
import { descargaDelServidor } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor arma el nombre con el rol vigente y el año actual.
const genera = () => descargaDelServidor(getRespaldaRolaExcel(), 'BD_Rol_Taquilla.xls', 'Se generó');

export default function RespaldaRolTaq() {
    return (
        <AExcelPage
            opcion="Rol de Taquilla Vigente, Base de Datos a Excel"
            anio={false}
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo BD_Rol_Taquilla.xls?"
        />
    );
}
