import { getPersonalTaquillaExcel } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

// El servidor genera Personal_Taquillas.xls con el personal, su lugar en el rol y su programa vacacional del Año.
const genera = async ([anio]: string[]) => {
    descargaArchivo('Personal_Taquillas.xls', await getPersonalTaquillaExcel(anio));
    return 'Se generó Personal_Taquillas.xls';
};

export default function PersonalTaquilla() {
    // Sin botón: al marcar la opción se pregunta si se genera el archivo.
    return (
        <AExcelPage
            opcion="Personal de Taquilla"
            lugares
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo Personal_Taquillas.xls?"
        />
    );
}
