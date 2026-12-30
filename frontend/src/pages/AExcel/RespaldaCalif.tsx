import { getRespaldaCalifaExcel } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

const genera = async () => {
    const { archivo, nombre } = await getRespaldaCalifaExcel();
    const nombreArchivo = nombre || 'BD_Calificacion_taq.xls';
    descargaArchivo(nombreArchivo, archivo)
    return `Se generó ${nombreArchivo}`;   
};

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