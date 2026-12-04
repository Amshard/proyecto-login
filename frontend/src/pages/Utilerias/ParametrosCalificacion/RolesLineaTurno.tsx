import { rolesLineaTurnoApi } from '../../../api/catalogos';
import ParametroPage from './ParametroPage';

export default function RolesLineaTurno() {
    return (
        <ParametroPage
            api={rolesLineaTurnoApi}
            tabLabel="Roles en la Línea y en el Turno"
            statusLabel="Roles en la Línea y en el Turno"
            pdfSubtitle="ANTIGUEDAD EN LÍNEA Y TURNO 20%"
            claveLabel="Roles"
            claveHeader="Roles"
            claveHeaders={['Roles en la Linea', 'Roles en el Turno']}
            claveDigitos="01234"
            tableTitle={['Antigüedad en la Línea 10%', 'Antigüedad en el Turno 10%']}
            pdfTableTitles={['Roles en la Línea 10%', 'Roles en el Turno 10%']}
            footerTitle="RptRolesEnLinTur"
            reportTitle="Catálogo de Roles en la Linea y en el Turno"
        />
    );
}
