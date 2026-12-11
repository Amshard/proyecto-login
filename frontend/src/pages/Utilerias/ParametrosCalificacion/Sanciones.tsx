import { sancionesApi } from '../../../api/catalogos';
import ParametroPage from './ParametroPage';

/* Parámetro de calificación: Sanciones (5% de la calificación): puntos por número de sanciones. */

export default function Sanciones() {
    return (
        <ParametroPage
            api={sancionesApi}
            tabLabel="Sanciones"
            statusLabel="Sanciones"
            pdfSubtitle="SANCIONES (Meritos)"
            claveLabel="Sanciones"
            claveHeader="Sanciones"
            tableTitle="Sanciones 5%"
            nota="Amonestaciones, Notas de Demérito o Suspensiones"
            footerTitle="RptPCSanciones"
            reportTitle="Catálogo de Sanciones"
        />
    );
}