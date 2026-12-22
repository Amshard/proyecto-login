import { getRespaldaPersonalaExcel } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

const genera = async () => {
    const { archivo, nombre } = await getRespaldaPersonalaExcel();
    const nombreArchivo = nombre || 'BD_cat_personal_Taquilla.xls';
    descargaArchivo(nombreArchivo, archivo)
    return `Se generó ${nombreArchivo}`;
}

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