import { getCalificacionaExcel } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor genera Calificaciones.xls con las calificaciones del personal de taquilla.
const genera = async () => {
    descargaArchivo('Calificaciones.xls', await getCalificacionaExcel());
    return 'Se generó Calificaciones.xls';
};

export default function Calificaciones() {
    // Sin botón: al marcar la opción se pregunta si se genera el archivo.
    return (
        <AExcelPage
            opcion="Calificaciones del Personal de Taquilla"
            anio={false}
            lugares
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo Calificaciones.xls?"
        />
    );
}
