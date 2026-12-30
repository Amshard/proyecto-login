import { getRespaldaCalifaExcel } from '../../api/catalogos';
import { descargaDelServidor } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor arma el nombre con el rol vigente y el año actual.
const genera = () => descargaDelServidor(getRespaldaCalifaExcel(), 'BD_Calificacion_taq.xls', 'Se generó');

export default function RespaldaCalif() {
    return (
        <AExcelPage
            opcion="Calificaciones, Base de Datos a Excel"
            anio={false}
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo BD_Calificacion_taq.xls?"
        />
    );
}
