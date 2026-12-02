import re
from datetime import datetime

from django.contrib.auth import get_user_model
from django.db import connection
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from apps.users.serializers import (
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    UserSerializer,
    UsuarioSerializer,
)

User = get_user_model()


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


class MeView(generics.RetrieveAPIView):
    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class LogoutView(APIView):
    def post(self, request):
        refresh_token = request.data.get('refresh')
        if not refresh_token:
            return Response({'detail': 'refresh token is required'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            RefreshToken(refresh_token)
        except TokenError:
            return Response({'detail': 'invalid or expired token'}, status=status.HTTP_400_BAD_REQUEST)
        return Response(status=status.HTTP_205_RESET_CONTENT)


class ChangePasswordView(APIView):
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Contraseña actualizada'}, status=status.HTTP_200_OK)


class UsuarioListView(generics.ListAPIView):
    """GET the users; POST adds one, dated today in fecha_alta, with fecha_baja NULL unless created as BAJA.
    fecha_modif stays NULL, so a new user must change the password on first login."""

    queryset = User.objects.order_by('id_usuario')
    serializer_class = UsuarioSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if User.objects.filter(id_usuario=data['id_usuario']).exists():
            return Response({'detail': 'Ya existe un usuario con esa clave.'}, status=status.HTTP_409_CONFLICT)
        if not data.get('password'):
            return Response({'detail': 'El campo Password está vacío.'}, status=status.HTTP_400_BAD_REQUEST)
        # alta gets today's date and modif stays NULL; baja is NULL for an ACTIVO user and today for a BAJA one.
        hoy = datetime.now()
        user = User(
            **data, sistema='TAQUILLA', usuario_alta=request.user.id_usuario,
            fecha_alta=hoy, fecha_baja=hoy if data['estatus'] == 'B' else None, fecha_modif=None,
        )
        user.save(force_insert=True)
        return Response(self.get_serializer(user).data, status=status.HTTP_201_CREATED)


class UsuarioItemView(APIView):
    """PUT changes the name, type, status or password, dated today; DELETE removes the user. Nobody can delete themselves."""

    def get_user(self, id_usuario):
        return User.objects.filter(id_usuario=id_usuario).first()

    def put(self, request, id_usuario):
        user = self.get_user(id_usuario)
        if user is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        serializer = UsuarioSerializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user.nombre = data.get('nombre', user.nombre)
        user.tipo_usuario = data.get('tipo_usuario', user.tipo_usuario)
        user.descri_usuario = data.get('descri_usuario', user.descri_usuario)
        # modif is always today. alta is today only when changed from BAJA to ACTIVO, and baja only when
        # changed from ACTIVO to BAJA; otherwise both are left as they were.
        hoy = datetime.now()
        user.sistema = 'TAQUILLA'
        user.usuario_modif = request.user.id_usuario
        user.fecha_modif = hoy
        estatus_anterior = user.estatus
        user.estatus = data.get('estatus', user.estatus)
        campos = ['nombre', 'tipo_usuario', 'descri_usuario', 'estatus', 'sistema', 'fecha_modif', 'usuario_modif']
        if user.estatus != estatus_anterior:
            if user.estatus == 'B':
                user.fecha_baja = hoy
                campos.append('fecha_baja')
            else:
                user.fecha_alta = hoy
                campos.append('fecha_alta')
        if data.get('password'):
            user.password = data['password']
            campos.append('password')
        user.save(update_fields=campos)
        return Response(UsuarioSerializer(user).data)

    def delete(self, request, id_usuario):
        # As the old system: DELETE FROM usuarios WHERE id_usuario = Val(TxtUsuario.Text).
        id_usuario = _val(id_usuario)
        if id_usuario == request.user.id_usuario:
            return Response({'detail': 'No puede eliminar su propio usuario.'}, status=status.HTTP_400_BAD_REQUEST)
        # Plain SQL: the ORM's delete also clears django_admin_log, a table this database doesn't have.
        with connection.cursor() as cursor:
            cursor.execute('DELETE FROM usuarios WHERE id_usuario = %s', [id_usuario])
            if cursor.rowcount == 0:
                return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _val(texto):
    """VB's Val() as text: the leading digits without leading zeros, '0' when there are none."""
    digitos = re.match(r'\s*(\d*)', texto).group(1)
    return str(int(digitos)) if digitos else '0'
