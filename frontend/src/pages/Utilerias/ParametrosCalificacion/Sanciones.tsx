import { sancionesApi } from '../../../api/catalogos';
import ParametroPage from './ParametroPage';

export default function Sanciones() {
    return (
        <ParametroPage
            api={sancionesApi}
            tabLabel="Sanciones"
            statusLabel="Sanciones"
            pdfSubtitle="SANCIONES (Meritos)"
            claveLabel="Sanciones"
            claveHeader="Sanciones 5 %"
            tableTitle="Sanciones 5%"
            nota="Amonestaciones, Notas de Demérito o Suspensiones"
            footerTitle="RptPCSanciones"
            reportTitle="Catálogo de Sanciones"
        />
    );
}
