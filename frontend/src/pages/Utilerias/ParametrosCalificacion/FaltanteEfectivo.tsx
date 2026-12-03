import { faltanteEfectivoApi } from '../../../api/catalogos';
import ParametroPage, { type Rango } from './ParametroPage';

const RANGO: Rango = {
    inicial: { key: 'monto_inicial', label: 'De $', pdfLabel: 'Inicial' },
    final: { key: 'monto_final', label: 'A $', pdfLabel: 'Final' },
    pdfSeparador: 'a',
};

export default function FaltanteEfectivo() {
    return (
        <ParametroPage
            api={faltanteEfectivoApi}
            tabLabel="Faltante de Efectivo en $"
            statusLabel="Faltante de Efectivo $"
            pdfSubtitle="FALTANTE DE EFECTIVO EN MONTO $"
            claveLabel="Monto"
            claveHeader="Monto"
            claveDigitos="123456789"
            rango={RANGO}
            puntosEnteros
            tableTitle="Faltante de Efectivo 6%"
            footerTitle="RptFaltanteEfectivo"
            reportTitle="Catálogo de Faltante de Efectivo en $"
        />
    );
}
