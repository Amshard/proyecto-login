from django.db import connection, transaction
from django.http import HttpResponse
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalogos import models
from apps.catalogos.serializers import serializer_for

UNAUDITED = {models.PersonalGaceta}


def _keys(model):
    return [field.name for field in model._meta.pk_fields]


def _columns(model, names):
    return [model._meta.get_field(name).column for name in names]


def _where(columns):
    return ' AND '.join(f'{column} = %s' for column in columns)


def _fetch(sql, params=()):
    """Runs a query and returns its rows as dicts keyed by column name."""
    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        columns = [col[0] for col in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]


class CatalogoListView(generics.ListAPIView):
    """GET the catalog; POST inserts a row, stamping usuario_alta / fecha_alta."""

    # The audit columns a POST stamps and the SQL for each; %s is the logged-in user.
    auditoria = {'usuario_alta': '%s', 'fecha_alta': 'GETDATE()', 'usuario_modif': 'NULL', 'fecha_modif': 'NULL'}
    # Fields every new row gets, whatever is sent for them.
    valores_alta: dict = {}

    def post(self, request):
        model = self.queryset.model
        keys = _keys(model)
        if model.objects.filter(**{key: request.data.get(key) for key in keys}).exists():
            return Response({'detail': 'Ya existe un registro con esa clave.'}, status=status.HTTP_409_CONFLICT)
        serializer = self.get_serializer(data={**request.data, **self.valores_alta} if self.valores_alta else request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        columns = _columns(model, data)
        placeholders = ['%s'] * len(columns)
        values = list(data.values())
        if model not in UNAUDITED:
            columns += self.auditoria.keys()
            placeholders += self.auditoria.values()
            values.append(request.user.id_usuario)
        with connection.cursor() as cursor:
            cursor.execute(
                f'INSERT INTO {model._meta.db_table} ({", ".join(columns)}) VALUES ({", ".join(placeholders)})',
                values,
            )
        created = model.objects.get(**{key: data[key] for key in keys})
        return Response(self.get_serializer(created).data, status=status.HTTP_201_CREATED)


class ParametroListView(CatalogoListView):
    """As the old system, the INSERT has no modif columns and fecha_alta is today without the time."""

    auditoria = {'usuario_alta': '%s', 'fecha_alta': 'CAST(GETDATE() AS date)'}


def _list_view(model, *ordering, base=CatalogoListView):
    return type(f'{model.__name__}ListView', (base,), {
        'queryset': model.objects.order_by(*ordering) if ordering else model.objects.all(),
        'serializer_class': serializer_for(model),
    })


PermanenciaListView = _list_view(models.Permanencia)
LineaListView = _list_view(models.Linea, 'id_linea')
EstacionListView = _list_view(models.Estacion, 'id_linea', 'id_estacion')
DescansoListView = _list_view(models.Descanso, 'id_descansos')
PersonalGacetaListView = _list_view(models.PersonalGaceta, 'exp')
TaquillaListView = _list_view(models.Taquilla, 'id_taquilla', 'turno')
AntiguedadStcListView = _list_view(models.AntiguedadStc, 'clave', base=ParametroListView)
AsistenciaListView = _list_view(models.Asistencia, 'clave', base=ParametroListView)
PuntualidadListView = _list_view(models.Puntualidad, 'clave', base=ParametroListView)
RolesLineaTurnoListView = _list_view(models.RolesLineaTurno, 'clave', base=ParametroListView)
FaltanteEfectivoListView = _list_view(models.FaltanteEfectivo, 'clave', base=ParametroListView)
FrecuenciaFeListView = _list_view(models.FrecuenciaFe, 'clave', base=ParametroListView)
SancionesListView = _list_view(models.Sanciones, 'clave', base=ParametroListView)


class RolDelAnioListView(_list_view(models.RolDelAnio, 'anio', 'id_rol_anual')):
    """As the old system, the INSERT stamps only usuario_alta and fecha_alta (today, without the time),
    and a new rol starts with estado NULL."""

    auditoria = {'usuario_alta': '%s', 'fecha_alta': 'CAST(GETDATE() AS date)'}
    valores_alta = {'estado': None}


class CatorcenaListView(_list_view(models.Catorcena, 'anio', 'id_catorcena')):
    """As the old system, the INSERT stamps only usuario_alta and fecha_alta (today, without the time)."""

    auditoria = {'usuario_alta': '%s', 'fecha_alta': 'CAST(GETDATE() AS date)'}


PeriodoVacacionalListView = _list_view(models.PeriodoVacacional, 'anio', 'id_periodovac')
# Read only.
PersonalRespaldoListView = _list_view(models.PersonalRespaldo, 'id_expediente', base=generics.ListAPIView)


class PersonalTaquillaListView(_list_view(models.PersonalTaquilla, 'nombre')):
    """POST also takes `numero`, the free rol_taquilla position the new person is assigned to,
    in the same transaction: without a free position nothing is saved."""

    def post(self, request):
        try:
            numero = int(request.data.get('numero'))
        except (TypeError, ValueError):
            numero = None
        with transaction.atomic():
            response = super().post(request)
            if response.status_code != status.HTTP_201_CREATED:
                return response
            with connection.cursor() as cursor:
                cursor.execute(
                    'UPDATE rol_taquilla SET id_expediente = %s, usuario_modif = %s, fecha_modif = GETDATE() '
                    'WHERE numero = %s AND id_expediente = 0',
                    [response.data['id_expediente'], request.user.id_usuario, numero],
                )
                if cursor.rowcount == 0:
                    # Look the position up before marking the rollback: no query can run after it.
                    cursor.execute('SELECT TOP 1 1 FROM rol_taquilla WHERE numero = %s', [numero])
                    message = (
                        'Esta Posición esta ocupada en el ROL Verifique'
                        if cursor.fetchone() else 'Debe asignar a un Rol disponible'
                    )
                    transaction.set_rollback(True)
                    return Response({'detail': message}, status=status.HTTP_409_CONFLICT)
        return response


class QueryView(APIView):
    """GET the rows of `sql`."""

    sql = ''

    def get(self, request):
        return Response(_fetch(self.sql))


class TaquillaOperacionView(QueryView):
    sql = (
        'SELECT DISTINCT(id_taquilla) id_taquilla, turno, linea, nombre_estacion '
        'FROM rol_taquilla_trabajo, cat_estaciones '
        "WHERE id_taquilla <> '00000' "
        'AND (id_estacion = substring(rol_taquilla_trabajo.id_taquilla,3,2)) '
        'AND (rol_taquilla_trabajo.linea = cat_estaciones.id_linea) '
        'ORDER BY id_taquilla, linea, rol_taquilla_trabajo.turno asc, nombre_estacion ASC'
    )


class RolTaquillaView(QueryView):
    """The rol_taquilla positions; id_expediente 0 marks a free one."""

    sql = (
        'SELECT numero, id_expediente, id_tramo, faltas, id_taquilla, categoria, id_descansos, '
        'lugar, calificacion, turno, id_permanencia FROM rol_taquilla ORDER BY numero'
    )


class RolTaquillaOcupadosView(APIView):
    """GET {ocupados}: how many rol_taquilla positions have an expediente."""

    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute('SELECT COUNT(*) FROM rol_taquilla WHERE id_expediente > 0')
            return Response({'ocupados': cursor.fetchone()[0]})


class PersonalTaquillaConteoView(APIView):
    """GET {registros}: how many rows cat_personal_taquilla has."""

    def get(self, request):
        return Response({'registros': models.PersonalTaquilla.objects.count()})


class CalificacionesConteoView(APIView):
    """GET {registros}: how many rows calificacion_taq has."""

    def get(self, request):
        return Response(_fetch('SELECT COUNT(*) AS registros FROM calificacion_taq')[0])


class PersonalTaquillaExcelView(APIView):
    """GET ?anio=: the rows of the A Excel Personal de Taquilla report, with that year's programa_vacacional."""

    sql = (
        'SELECT p.id_expediente AS Expediente, p.nombre AS Nombre, NULL AS Linea, r.id_tramo AS tramo, '
        'r.id_taquilla AS taquilla, r.turno AS turno, r.id_descansos AS descansos, r.categoria AS categoria, '
        'p.fecha_ingreso AS Fecha_ingreso, r.id_permanencia AS perma, r.calificacion AS calificacion, '
        'pv.periodo1 AS periodo1, pv.fecha_ini1 AS fecha1, pv.dias1 AS dias1, '
        'pv.periodo2 AS periodo2, pv.fecha_ini2 AS fecha2, pv.dias2 AS dias2, '
        "p.sexo AS sexo, p.prejubilacion AS prejub, ' ' AS Obsv "
        'FROM cat_personal_taquilla p '
        'LEFT JOIN rol_taquilla r ON r.id_expediente = p.id_expediente AND r.id_expediente > 0 '
        'LEFT JOIN programa_vacacional pv ON pv.id_expediente = p.id_expediente AND pv.id_expediente > 0 '
        'AND pv.id_año = %s '
        'WHERE p.id_expediente > 0 ORDER BY p.nombre'
    )

    def get(self, request):
        try:
            anio = int(request.query_params.get('anio', ''))
        except ValueError:
            return Response({'detail': 'Debe capturar el Año.'}, status=status.HTTP_400_BAD_REQUEST)
        rows = _fetch(self.sql, [anio])
        for row in rows:
            # As the old system, the Linea comes from the tramo: "01" -> "L-1", "0A" -> "L-A", "12" -> "L-12".
            tramo = (row['tramo'] or '').strip()
            row['Linea'] = f'L-{tramo[:2].lstrip("0")}' if tramo else None
        return _xls_response('Personal_Taquillas.xls', 'Personal_Taquillas', rows, self.report_columns)

    # The report's columns, in order (the aliases of `sql`). Not `headers`: APIView uses that name.
    report_columns = (
        'Expediente', 'Nombre', 'Linea', 'tramo', 'taquilla', 'turno', 'descansos', 'categoria', 'Fecha_ingreso',
        'perma', 'calificacion', 'periodo1', 'fecha1', 'dias1', 'periodo2', 'fecha2', 'dias2', 'sexo', 'prejub', 'Obsv',
    )



class CalificacionaExcelView(APIView):
    """GET: Calificaciones.xls, the calificacion_taq rows with each person's catalog data."""

    sql = (
        "SELECT c.id_expediente AS Expediente, ISNULL(p.nombre, 'Empleado No Existe en Catalogo de Personal') AS Nombre, "
        "p.fecha_ingreso AS Fecha_ingreso, ISNULL(p.sexo, 'F') AS Sexo, c.id_años_cumplidos AS Antiguedad, "
        'c.cal_porantiguedad AS Cal_porantiguedad, c.id_faltas AS Faltas, c.cal_porfaltas AS Cal_porfaltas, '
        'c.id_retardos AS Retardos, c.cal_porretardos AS Cal_porretardos, c.monto_faltante_efec AS Monto_faltante_efec, '
        'c.cal_porfaltante_efec AS Cal_porfaltante_efec, c.id_frecuencia AS Frecuencia, c.cal_porfrecuencia_fefec AS Cal_porfrecuencia_fefec, '
        'c.amonestaciones AS Amonestaciones, c.notas AS Notas, c.suspensiones AS Suspensiones, c.id_sanciones AS Sanciones, '
        'c.cal_porsanciones AS Cal_porsanciones, c.cal_pormerito AS Cal_pormerito, c.id_roles_enturno AS Roles_enturno, '
        'c.cal_roles_enturno AS Cal_roles_enturno, c.id_roles_enlinea AS Roles_enlinea, c.cal_roles_enlinea AS Cal_roles_enlinea, '
        'c.calificacion AS Calificacion, c.id_permanencia AS Permanencia '
        'FROM calificacion_taq c '
        'LEFT JOIN cat_personal_taquilla p ON p.id_expediente = c.id_expediente '
        'ORDER BY c.id_expediente'
    )

    def get(self, request):
        rows = _fetch(self.sql)
        # The columns go in the order of the query's aliases.
        columns = list(rows[0]) if rows else []
        return _xls_response('Calificaciones.xls', 'Calificaciones', rows, columns)

class RespaldaCalifaExcelView(APIView):
    """GET: Rol-<N>-<año>-BD_Calificacion_taq.xls, a backup of calificacion_taq (with no rol vigente,
    Rol-<año>-BD_Calificacion_taq_DespuesRolar.xls)."""

    # cal_roles_enlinea repeats id_roles_enlinea on purpose, as the old system's backup.
    sql = (
        'SELECT id_expediente, id_años_cumplidos, cal_porantiguedad, id_faltas, cal_porfaltas, '
        'id_retardos, cal_porretardos, monto_faltante_efec, cal_porfaltante_efec, '
        'id_frecuencia, cal_porfrecuencia_fefec, amonestaciones, notas, suspensiones, '
        'id_sanciones, cal_porsanciones, cal_pormerito, '
        'id_roles_enlinea, '
        'id_roles_enlinea AS cal_roles_enlinea, '
        'id_roles_enturno, cal_roles_enturno, calificacion, id_permanencia, '
        'usuario_alta, fecha_alta, usuario_modif, fecha_modif '
        'FROM calificacion_taq '
        'ORDER BY id_expediente '
        
    )

    def get (self, request):
        import datetime

        rows = _fetch(self.sql)
        columns = list(rows[0]) if rows else []
        anio = datetime.date.today().year
        vigente = _fetch('SELECT id_rol_anual FROM rolvigente')
        if vigente:
            filename = f'Rol-{vigente[0]["id_rol_anual"]}-{anio}-BD_Calificacion_taq.xls'
        else:
            filename = f'Rol-{anio}-BD_Calificacion_taq_DespuesRolar.xls'
        return _xls_response (filename, 'RespaldaCalif', rows, columns)

class PersonalVacacionesaExcelView(APIView):
    """GET ?anio=&pdo=&de=&a=: Pdo_<pdo>_Del_Prog_<de>_Al_Prog_<a>_Personal_Y_Vacaciones.xls, the people whose
    programa_vacacional of that year has its periodo from Programa de to a (Programa Inicial y Final). Pdo 1 is periodo1
    (programas 1 to 13), Pdo 2 is periodo2 (14 to 25); without de and a, the whole Pdo."""

    # {pdo} is 1 or 2 (checked in get), never user text; the year and the range (TxtPdo, TxtPdo2) go as parameters.
    # Período 1 uses periodo1/fecha_ini1 and Período 2 periodo2/fecha_ini2, as the old system.
    sql = (
        'SELECT p.id_expediente AS Expedte, p.nombre AS Nombre, NULL AS Linea, r.turno AS turno, r.id_descansos AS descso, '
        'pv.periodo{pdo} AS pdo_{pdo}, pv.fecha_ini{pdo} AS F_pdo '
        'FROM cat_personal_taquilla p '
        'LEFT JOIN rol_taquilla r '
        'ON r.id_expediente = p.id_expediente AND r.id_expediente > 0 '
        'LEFT JOIN programa_vacacional pv '
        'ON pv.id_expediente = p.id_expediente AND pv.id_expediente > 0 AND pv.id_año = %s '
        'WHERE p.id_expediente > 0 '
        'AND pv.periodo{pdo} BETWEEN %s AND %s '
        'ORDER BY p.nombre'
    )

    # Linea comes from the tramo, as the old system worked it out by hand; the query above doesn't bring it.
    tramos_sql = 'SELECT id_expediente, id_tramo FROM rol_taquilla WHERE id_expediente > 0'

    # Programas of each Pdo, as the page checks them.
    programas = {1: (1, 13), 2: (14, 25)}

    # {pdo}: only pdo_1 or pdo_2, as the Pdo asked.
    report_columns = ('Expedte', 'Nombre', 'Linea', 'turno', 'descso', 'pdo_{pdo}', 'F_pdo')

    def get(self, request):
        try:
            anio = int(request.query_params.get('anio', ''))
        except ValueError:
            return Response({'detail': 'Debe capturar el Año.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            pdo = int(request.query_params.get('pdo', ''))
            primero, ultimo = self.programas[pdo]
        except (ValueError, KeyError):
            return Response({'detail': 'El periodo debe ser 1 o 2'}, status=status.HTTP_400_BAD_REQUEST)
        # Programa Inicial y Final (TxtPdo, TxtPdo2); a box left empty takes the Pdo's first or last programa.
        try:
            de = int(request.query_params.get('de') or primero)
            a = int(request.query_params.get('a') or ultimo)
        except ValueError:
            return Response({'detail': 'Debe capturar el Programa Inicial y Final.'}, status=status.HTTP_400_BAD_REQUEST)
        if not (primero <= de <= ultimo and primero <= a <= ultimo):
            return Response({'detail': f'El periodo {pdo} debe ser del {primero} al {ultimo}'}, status=status.HTTP_400_BAD_REQUEST)
        if de > a:
            return Response({'detail': 'El Programa Inicial no puede ser mayor que el Final.'}, status=status.HTTP_400_BAD_REQUEST)
        rows = _fetch(self.sql.format(pdo=pdo), [anio, de, a])
        tramos = {t['id_expediente']: t['id_tramo'] for t in _fetch(self.tramos_sql)}
        for row in rows:
            tramo = (tramos.get(row['Expedte']) or '').strip()
            row['Linea'] = f'L-{tramo[:2].lstrip("0")}' if tramo else None
        filename = f'Pdo_{pdo}_Del_Prog_{de}_Al_Prog_{a}_Personal_Y_Vacaciones.xls'
        columns = [c.format(pdo=pdo) for c in self.report_columns]
        return _xls_response(filename, 'Personal_Vacaciones', rows, columns)

class PersonalVacacionesReporteView(APIView):
    """GET ?de=&a=: the rows of the Personal y Vacaciones report, programa_vacacional_rep with its periodo from
    Programa de to a. 1 to 12 is Período 1 (RptPerrs_Vacaciones), 14 to 25 is Período 2 (RptPerrs_Vacaciones2)."""

    sql = {
        1: (
            'SELECT * FROM programa_vacacional_rep '
            'WHERE periodo1 BETWEEN %s AND %s '
            'ORDER BY periodo1, id_permanencia ASC, nombre ASC, substring(id_tramo,1,2) ASC, turno ASC'
        ),
        2: (
            'SELECT * FROM programa_vacacional_rep '
            'WHERE periodo2 BETWEEN %s AND %s '
            'ORDER BY periodo2 ASC, id_permanencia ASC, nombre ASC'
        ),
    }

    # Programas of each Período, as the page checks them.
    programas = {1: (1, 13), 2: (14, 25)}

    def get(self, request):
        try:
            de = int(request.query_params.get('de', ''))
            a = int(request.query_params.get('a', ''))
        except ValueError:
            return Response({'detail': 'Debe capturar el Programa Inicial y Final.'}, status=status.HTTP_400_BAD_REQUEST)
        pdo = next((p for p, (lo, hi) in self.programas.items() if lo <= de <= hi and lo <= a <= hi), None)
        if pdo is None:
            return Response({'detail': 'El periodo debe ser del 1 al 13 o del 14 al 25'}, status=status.HTTP_400_BAD_REQUEST)
        if de > a:
            return Response({'detail': 'El Programa Inicial no puede ser mayor que el Final.'}, status=status.HTTP_400_BAD_REQUEST)
        # periodo1/periodo2 are 2-digit text ("02"), so the bounds go as 2-digit text too.
        rows = _fetch(self.sql[pdo], [f'{de:02d}', f'{a:02d}'])
        return Response({'periodo': pdo, 'rows': rows})


class RolvigenteaExcelView(APIView):
    """GET ?anio=: Rol_Vigente_para_Carga_WEB.xls, with that year's programa_vacacional."""

    sql = (
        'SELECT p.id_expediente AS EXPEDIENTE, p.nombre AS NOMBRE, NULL AS LINEA, r.turno AS TURNO, '
        'r.id_descansos AS DESCANSOS, r.categoria AS CATEGORIA, pv.periodo1 AS PERIODO1, '
        'pv.fecha_ini1 AS FECHA1, pv.dias1 AS DIAS1, pv.periodo2 AS PERIODO2, pv.fecha_ini2 AS FECHA2, '
        'pv.dias2 AS DIAS2, r.id_tramo AS TRAMO, r.id_taquilla AS TAQUILLA '
        'FROM cat_personal_taquilla p '
        'LEFT JOIN rol_taquilla r '
        'ON r.id_expediente = p.id_expediente AND r.id_expediente > 0 '
        'LEFT JOIN programa_vacacional pv '
        'ON pv.id_expediente = p.id_expediente AND pv.id_expediente > 0 AND pv.id_año = %s '
        'WHERE p.id_expediente > 0 '
        'ORDER BY p.nombre'
    )

    report_columns = (
        'EXPEDIENTE', 'NOMBRE', 'LINEA', 'TURNO', 'DESCANSOS', 'CATEGORIA', 'PERIODO1', 'FECHA1', 'DIAS1',
        'PERIODO2', 'FECHA2', 'DIAS2', 'TRAMO', 'TAQUILLA', 
    )

    def get(self, request):
        try:
            anio = int(request.query_params.get('anio', ''))
        except ValueError:
            return Response({'detail': 'Debe capturar el Año.'}, status=status.HTTP_400_BAD_REQUEST)
        rows = _fetch(self.sql, [anio])
        for row in rows:
            tramo = (row['TRAMO'] or '').strip()
            row['LINEA'] = f'L-{tramo[:2].lstrip("0")}' if tramo else None
        return _xls_response('Rol_Vigente_para_Carga_WEB.xls', 'RolVigente', rows, self.report_columns)

class RespaldaRolaExcelView(APIView):

    sql = (
        'SELECT numero, id_tramo, lugar, id_taquilla, turno, id_expediente, categoria, '
        'id_descansos, id_permanencia, faltas, calificacion, '
        'usuario_alta, fecha_alta, usuario_modif, fecha_modif '
    'FROM rol_taquilla '
    'ORDER BY numero '
    )

    def get (self, request):
        import datetime

        rows = _fetch(self.sql)
        columns = list(rows[0]) if rows else []
        # File name carries the rol vigente number and the current year, e.g. Rol-4-2026-BD_cat_personal_Taquilla.xls;
        # with no rol vigente: Rol-2026-BD_cat_personal_Taquilla_DespuesRolar.xls.
        anio = datetime.date.today().year
        vigente = _fetch('SELECT id_rol_anual FROM rolvigente')
        if vigente:
            filename = f'Rol-{vigente[0]["id_rol_anual"]}-{anio}-BD_Rol_Taquilla.xls'
        else:
            filename = f'Rol-{anio}-BD_Rol_Taquilla_DespuesRolar.xls'
        return _xls_response (filename, 'Respaldo Rol', rows, columns)

class RespaldaPersonalaExcelView(APIView):

    sql = (
            'SELECT id_expediente, nombre, fecha_ingreso, prejubilacion, '
            'usuario_alta, fecha_alta, usuario_modif, fecha_modif, '
            'sexo AS Genero '
        'FROM cat_personal_taquilla '
        'ORDER BY id_expediente '
    )

    def get (self, request):
        import datetime

        rows = _fetch(self.sql)
        columns = list(rows[0]) if rows else []
        anio = datetime.date.today().year
        vigente = _fetch('SELECT id_rol_anual FROM rolvigente')
        if vigente:
            filename = f'Rol-{vigente[0]["id_rol_anual"]}-{anio}-BD_cat_personal_Taquilla.xls'
        else:
            filename = f'Rol-{anio}-BD_cat_personal_Taquilla_DespuesRolar.xls'
        return _xls_response (filename, 'Respaldo Rol', rows, columns)

def _xls_response(filename, sheet, rows, headers):
    """An Excel 97-2003 (.xls) download: a header row, then one row per dict; dates show as dd/mm/yyyy, empty values as --."""
    import datetime
    import io

    import xlwt  # Imported here so the server still starts if xlwt is missing from the venv.

    book = xlwt.Workbook(encoding='utf-8')
    ws = book.add_sheet(sheet)
    bold = xlwt.easyxf('font: bold on')
    date = xlwt.easyxf(num_format_str='dd/mm/yyyy')
    for col, header in enumerate(headers):
        ws.write(0, col, header, bold)
    for r, row in enumerate(rows, start=1):
        for col, header in enumerate(headers):
            value = row.get(header)
            if isinstance(value, str):
                value = value.rstrip()
                if value and not value.strip(' 0'):
                    value = '0'  # "00" or "0000" show as just "0".
            if value is None or value == '':
                ws.write(r, col, '--')
            elif isinstance(value, datetime.date):
                ws.write(r, col, value, date)
            else:
                ws.write(r, col, value)
    stream = io.BytesIO()
    book.save(stream)
    response = HttpResponse(stream.getvalue(), content_type='application/vnd.ms-excel')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


class SinCtoView(QueryView):
    """Each expediente's SinCto from rol_taquilla_trabajo, leaving out blank ones."""

    sql = (
        'SELECT id_expediente, RTRIM(SinCto) AS sincto FROM rol_taquilla_trabajo '
        "WHERE id_expediente <> 0 AND RTRIM(ISNULL(SinCto, '')) <> ''"
    )


class RolesHistView(QueryView):
    """Each role backed up in calif_roles_hist, with how many places it holds; newest first."""

    # Grouping by año and rol only is ~3.5x faster than grouping by every column; a backup writes the same
    # dates and meses to all its rows, so MAX just picks that one value.
    sql = (
        'SELECT [rol_año] AS rol_anio, rol_num, RTRIM(MAX(inc_cargadas)) AS inc_cargadas, MAX(fec_ini_rol) AS fec_ini_rol, '
        'MAX(fec_fin_rol) AS fec_fin_rol, MAX(fecha_respaldo) AS fecha_respaldo, COUNT(*) AS conta FROM calif_roles_hist '
        'GROUP BY [rol_año], rol_num '
        'ORDER BY [rol_año] DESC, rol_num DESC'
    )


class _RolVigenteCambiado(Exception):
    pass


def _rolvigente(cursor):
    cursor.execute('SELECT * FROM rolvigente ORDER BY id_rol_anual')
    return cursor.fetchall()


class _Rechazo(Exception):
    """Why the backup can't run; its text is shown to the user as is."""


def _rol_a_respaldar(cursor):
    """The rol Grava backs up, as the old FrmRespaldo/ModFunciones: the rol vigente, or once it is ROLADO the next
    rol (1>2>3>4>1, with Rol 1 looked up in the next year). Its año is the year of its fecha_fin."""
    cursor.execute('SELECT id_rol_anual, nombre_rol, meses_q_califica, fecha_ini, fecha_fin, estatus_roldescansos FROM rolvigente')
    vigente = cursor.fetchone()
    if not vigente:
        raise _Rechazo('No existe el registro del rol vigente, Haga su asignación ...')
    rol_num, nombre, meses, fecha_ini, fecha_fin, estatus = vigente
    if (estatus or '').strip().upper() == 'ROLADO':
        if not fecha_fin:
            raise _Rechazo('Falta Fecha Final del Rol Vigente. No se guardó nada.')
        anio, rol_num = (fecha_fin.year + 1, 1) if rol_num >= 4 else (fecha_fin.year, rol_num + 1)
        cursor.execute(
            'SELECT nombre_rol, meses_q_califica, fecha_ini, fecha_fin FROM [cat_rolesdelaño] WHERE [id_año] = %s AND id_rol_anual = %s',
            [anio, rol_num],
        )
        siguiente = cursor.fetchone()
        if not siguiente:
            raise _Rechazo('No esta dado de alta el ROL Siguiente')
        nombre, meses, fecha_ini, fecha_fin = siguiente
    faltan = [campo for campo, valor in (('Nombre del Rol', nombre), ('Fecha Inicial', fecha_ini), ('Fecha Final', fecha_fin),
                                         ('Meses Califica', meses)) if not str(valor or '').strip()]
    if faltan:
        raise _Rechazo(f'Falta {", ".join(faltan)} del Rol. No se guardó nada.')
    return {
        'anio': fecha_fin.year,
        'rol_num': rol_num,
        'fecha_ini': fecha_ini,
        'fecha_fin': fecha_fin,
        'meses': meses.strip(),
    }


class RespaldaRolVigenteView(APIView):
    """POST {anio, rol_num, reemplaza}: copies every occupied rol_taquilla place into calif_roles_hist under the rol
    _rol_a_respaldar picks, dated today. anio and rol_num are the rol the page showed; if they no longer match, 400.
    An existing backup of that rol is replaced only when reemplaza is true; otherwise 409. All of it runs in one
    transaction, and rolvigente must never change: it is compared before and after."""

    def post(self, request):
        data = request.data
        try:
            with transaction.atomic(), connection.cursor() as cursor:
                antes = _rolvigente(cursor)
                rol = _rol_a_respaldar(cursor)
                clave = [rol['anio'], rol['rol_num']]
                if [data.get('anio'), data.get('rol_num')] != clave:
                    raise _Rechazo('El Rol Vigente cambió. Presione Actualizar e intente de nuevo.')
                cursor.execute('SELECT COUNT(*) FROM rol_taquilla WHERE id_expediente > 0')
                if not cursor.fetchone()[0]:
                    raise _Rechazo('No existen registros vigentes (rol_taquilla)... Verifique')
                cursor.execute('SELECT TOP 1 1 FROM calif_roles_hist WHERE [rol_año] = %s AND rol_num = %s', clave)
                if cursor.fetchone():
                    if not data.get('reemplaza'):
                        return Response({'detail': 'El Rol Ya Fue Gravado.'}, status=status.HTTP_409_CONFLICT)
                    cursor.execute('DELETE FROM calif_roles_hist WHERE [rol_año] = %s AND rol_num = %s', clave)
                # As the old program: calificación to 2 decimals, and empty texts saved as NULL.
                cursor.execute(
                    'INSERT INTO calif_roles_hist (id_expediente, calificacion, [rol_año], rol_num, fec_ini_rol, fec_fin_rol, '
                    'fecha_respaldo, inc_cargadas, id_tramo, turno) '
                    'SELECT id_expediente, ROUND(calificacion, 2), %s, %s, %s, %s, CAST(GETDATE() AS date), %s, '
                    "NULLIF(id_tramo, ''), NULLIF(turno, '') FROM rol_taquilla WHERE id_expediente > 0",
                    [*clave, rol['fecha_ini'], rol['fecha_fin'], rol['meses']],
                )
                respaldados = cursor.rowcount
                if _rolvigente(cursor) != antes:
                    raise _RolVigenteCambiado
        except _Rechazo as rechazo:
            return Response({'detail': str(rechazo)}, status=status.HTTP_400_BAD_REQUEST)
        except _RolVigenteCambiado:
            return Response(
                {'detail': 'El respaldo modificaba el Rol Vigente; no se guardó nada.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return Response({'respaldados': respaldados})


class CalificaProvisionalView(APIView):
    """POST sets roles en línea and en turno to 4 in calificacion_taq for every provisional expediente."""

    def post(self, request):
        table = models.PersonalGaceta._meta.db_table
        exp = models.PersonalGaceta._meta.get_field('exp').column
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(
                'UPDATE calificacion_taq SET id_roles_enlinea = 4, id_roles_enturno = 4 '
                f'WHERE id_expediente IN (SELECT {exp} FROM {table} WHERE {exp} <> 0)'
            )
            updated = cursor.rowcount
        return Response({'updated': updated})


class CatalogoItemView(APIView):
    """PUT (modify) or DELETE one catalog row, addressed by its primary key columns.

    URL kwargs are named after the key fields. `links` are (table, columns, message) checked
    in order with the same key values before a delete; the first table with a matching row
    refuses the delete with its message. A PUT also stamps usuario_modif with
    the user and fecha_modif with today (except UNAUDITED tables).
    """

    model = None
    links: tuple[tuple[str, tuple[str, ...], str], ...] = ()
    # Fields a PUT leaves as they are, even if they're sent.
    fijos: tuple[str, ...] = ()
    # The audit columns a PUT stamps and the SQL for each; %s is the logged-in user.
    auditoria = {'usuario_modif': '%s', 'fecha_modif': 'GETDATE()'}

    def setup(self, request, *args, **kwargs):
        super().setup(request, *args, **kwargs)
        self.keys = _keys(self.model)
        self.serializer_class = serializer_for(self.model)
        self.table = self.model._meta.db_table
        self.where = _where(_columns(self.model, self.keys))

    def put(self, request, **kwargs):
        lookup = {key: kwargs[key] for key in self.keys}
        instance = self.model.objects.filter(**lookup).first()
        if instance is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        serializer = self.serializer_class(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        changes = {
            name: value
            for name, value in serializer.validated_data.items()
            if name not in self.keys and name not in self.fijos
        }
        assignments = [f'{column} = %s' for column in _columns(self.model, changes)]
        values = list(changes.values())
        if self.model not in UNAUDITED:
            assignments += [f'{column} = {sql}' for column, sql in self.auditoria.items()]
            values.append(request.user.id_usuario)
        if assignments:
            with connection.cursor() as cursor:
                cursor.execute(
                    f'UPDATE {self.table} SET {", ".join(assignments)} WHERE {self.where}',
                    values + list(lookup.values()),
                )
        return Response(self.serializer_class(self.model.objects.get(**lookup)).data)

    def delete(self, request, **kwargs):
        values = [kwargs[key] for key in self.keys]
        with transaction.atomic(), connection.cursor() as cursor:
            for table, columns, message in self.links:
                cursor.execute(f'SELECT TOP 1 1 FROM {table} WHERE {_where(columns)}', values)
                if cursor.fetchone():
                    return Response({'detail': message}, status=status.HTTP_409_CONFLICT)
            cursor.execute(f'DELETE FROM {self.table} WHERE {self.where}', values)
            if cursor.rowcount == 0:
                return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ParametroItemView(CatalogoItemView):
    """As the old system, fecha_modif is today without the time."""

    auditoria = {'fecha_modif': 'CAST(GETDATE() AS date)', 'usuario_modif': '%s'}


def _item_view(model, *links, base=CatalogoItemView):
    return type(f'{model.__name__}ItemView', (base,), {'model': model, 'links': links})


PermanenciaItemView = _item_view(
    models.Permanencia,
    ('cat_lineas', ('id_permanencia',), 'No procede la baja, esta asignada a líneas.'),
)
LineaItemView = _item_view(
    models.Linea,
    ('cat_taquillas', ('id_linea',), 'No procede la baja, hay taquillas con esta clave.'),
)
EstacionItemView = _item_view(
    models.Estacion,
    ('cat_taquillas', ('id_linea', 'id_estacion'), 'No procede la baja, hay taquillas con esta clave.'),
)
DescansoItemView = _item_view(
    models.Descanso,
    ('rol_taquilla', ('id_descansos',), 'No procede la baja, esta asignado en el rol de taquilla.'),
)
TaquillaItemView = _item_view(
    models.Taquilla,
    ('rol_taquilla', ('id_taquilla', 'turno'), 'Existe en el Rol de Taquilla, Primero debe darla de baja en el Rol'),
)
PersonalGacetaItemView = _item_view(models.PersonalGaceta)
AntiguedadStcItemView = _item_view(models.AntiguedadStc, base=ParametroItemView)
AsistenciaItemView = _item_view(models.Asistencia, base=ParametroItemView)
PuntualidadItemView = _item_view(models.Puntualidad, base=ParametroItemView)
RolesLineaTurnoItemView = _item_view(models.RolesLineaTurno, base=ParametroItemView)
FaltanteEfectivoItemView = _item_view(models.FaltanteEfectivo, base=ParametroItemView)
FrecuenciaFeItemView = _item_view(models.FrecuenciaFe, base=ParametroItemView)
SancionesItemView = _item_view(models.Sanciones, base=ParametroItemView)


class RolDelAnioItemView(_item_view(models.RolDelAnio, base=ParametroItemView)):
    """As the old system, the UPDATE sets nombre_rol, meses_q_califica and the dates but never estado,
    and fecha_modif is today without the time."""

    fijos = ('estado',)


class CatorcenaItemView(_item_view(models.Catorcena, base=ParametroItemView)):
    """As the old system, the UPDATE sets dia1 to dia14 but not the idia letters (a catorcena always starts
    on Monday, so they never change), and fecha_modif is today without the time."""

    fijos = tuple(f'idia{i}' for i in range(1, 15))


PeriodoVacacionalItemView = _item_view(models.PeriodoVacacional)


class PersonalTaquillaItemView(_item_view(models.PersonalTaquilla)):
    """DELETE also frees the person's rol_taquilla position, in the same transaction."""

    def delete(self, request, **kwargs):
        with transaction.atomic():
            response = super().delete(request, **kwargs)
            if response.status_code == status.HTTP_204_NO_CONTENT:
                with connection.cursor() as cursor:
                    cursor.execute(
                        'UPDATE rol_taquilla SET id_expediente = 0, faltas = 0, calificacion = 0.00, '
                        'usuario_modif = %s, fecha_modif = GETDATE() WHERE id_expediente = %s',
                        [request.user.id_usuario, kwargs['id_expediente']],
                    )
        return response


class CambiaRolVigenteView(APIView):
    """POST {anio, id_rol_anual}: that role of the year becomes the only row of rolvigente."""

    def post(self, request):
        rol = models.RolDelAnio.objects.filter(
            anio=request.data.get('anio'), id_rol_anual=request.data.get('id_rol_anual')
        ).first()
        if rol is None:
            return Response({'detail': 'No existe ese rol en el catálogo.'}, status=status.HTTP_404_NOT_FOUND)
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute('DELETE FROM rolvigente')
            cursor.execute(
                'INSERT INTO rolvigente (id_rol_anual, nombre_rol, meses_q_califica, fecha_ini, fecha_fin, '
                'usuario_qcambia, fecha_modif) VALUES (%s, %s, %s, %s, %s, %s, GETDATE())',
                [rol.id_rol_anual, rol.nombre_rol, rol.meses_q_califica, rol.fecha_ini, rol.fecha_fin, request.user.id_usuario],
            )
        return Response(status=status.HTTP_204_NO_CONTENT)
