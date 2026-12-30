import { getRespaldaPersonalaExcel } from '../../api/catalogos';
import { descargaDelServidor } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor arma el nombre con el rol vigente y el año actual.
const genera = () => descargaDelServidor(getRespaldaPersonalaExcel(), 'BD_cat_personal_Taquilla.xls', 'Se generó');

export default function RespaldaPersonal() {
    return (
        <AExcelPage
            opcion="Personal de Taquilla Base de Datos a Excel"
            anio={false}
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo BD_cat_personal_Taquilla.xls?"
        />
    );
}
