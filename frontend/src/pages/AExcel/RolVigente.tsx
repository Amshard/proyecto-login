import { getPersonalTaquillaConteo, getRolVigenteaExcel } from '../../api/catalogos';
import { descargaDelServidor } from '../../utils/excel';
import AExcelPage from './AExcelPage';

const genera = ([anio]: string[]) => descargaDelServidor(getRolVigenteaExcel(anio), 'Rol_Vigente_para_Carga_WEB.xls');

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
