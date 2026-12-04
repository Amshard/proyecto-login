import { antiguedadStcApi } from '../../../api/catalogos';
import ParametroPage from './ParametroPage';

export default function AntiguedadSTC() {
    return (
        <ParametroPage
            api={antiguedadStcApi}
            tabLabel="Antigüedad en el STC"
            statusLabel="Antigüedad en el STC"
            claveLabel="Años"
            claveHeader="Años Cumplidos"
            tableTitle="Antigüedad 15%"
            footerTitle="RptAntiguedadSTC"
            reportTitle="Catálogo de Antigüedad en el STC"
        />
    );
}
