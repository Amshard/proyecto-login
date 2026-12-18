import { getCalificacionaExcel, getCalificacionesConteo } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor genera Calificaciones.xls con las calificaciones del personal de taquilla.
const genera = async () => {
    descargaArchivo('Calificaciones.xls', await getCalificacionaExcel());
    return 'Se generó Calificaciones.xls';
};

export default function Calificaciones() {
    return (
        <AExcelPage
            opcion="Calificaciones del Personal de Taquilla"
            getRegistros={getCalificacionesConteo}
            anio={false}
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo Calificaciones.xls?"
        />
    );
}
