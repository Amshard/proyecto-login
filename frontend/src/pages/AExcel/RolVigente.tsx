import { getPersonalTaquillaConteo, getRolVigenteaExcel } from '../../api/catalogos';
import { descargaArchivo } from '../../utils/excel';
import AExcelPage from './AExcelPage';

const genera = async ([anio]: string[]) => {
    descargaArchivo('Rol_Vigente_para_Carga_WEB.xls', await getRolVigenteaExcel(anio));
    return 'Se generó el archivo Rol_Vigente_para_Carga_WEB.xls';
};

export default function RolVigente() {
    return (
        <AExcelPage
            opcion="Genera el Rol Vigente en Excel para Cargarlo al Modulo de Dias Economicos"
            getRegistros={getPersonalTaquillaConteo}
            apilado
            onGenera={genera}
            preguntaAlElegir="¿Desea generar el archivo Rol_Vigente_para_Carga_WEB.xls?"
        />
    );
}