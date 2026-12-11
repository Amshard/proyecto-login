import { frecuenciaFeApi } from '../../../api/catalogos';
import ParametroPage from './ParametroPage';

/* Parámetro de calificación: Frecuencia de Faltante de Efectivo (4% de la calificación): puntos por número de faltantes. */

export default function FrecuenciaFE() {
    return (
        <ParametroPage
            api={frecuenciaFeApi}
            tabLabel="Faltante de Efectivo en Frecuencia"
            statusLabel="Frecuencia de Faltante de Efectivo"
            claveLabel="Frecuencia"
            claveHeader="Frecuencia"
            puntosEnteros
            pdfColumnaVacia="(Maximo 4)"
            tableTitle="Frecuencia 4%"
            footerTitle="RptFrecuenciaFE"
            reportTitle="Catálogo de Frecuencia de Faltante de Efectivo"
        />
    );
}
