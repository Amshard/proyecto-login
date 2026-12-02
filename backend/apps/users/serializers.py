from datetime import datetime

from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.users.models import RolVigente

User = get_user_model()


class RolVigenteSerializer(serializers.ModelSerializer):
    class Meta:
        model = RolVigente
        fields = [
            'id_rol_anual', 'nombre_rol', 'meses_q_califica', 'fecha_ini', 'fecha_fin',
            'estatus_roldescansos',
        ]


class UserSerializer(serializers.ModelSerializer):
    must_change_password = serializers.BooleanField(read_only=True)
    rol_vigente = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id_usuario', 'nombre', 'must_change_password', 'fecha_modif', 'rol_vigente']

    def get_rol_vigente(self, obj):
        rol_vigente = RolVigente.objects.order_by('-fecha_ini').first()
        return RolVigenteSerializer(rol_vigente).data if rol_vigente else None


class UsuarioSerializer(serializers.ModelSerializer):
    # Write-only: passwords are received on Guardar/Modificar but never sent back to the browser.
    password = serializers.CharField(required=False, allow_blank=True, max_length=16, write_only=True)
    estatus = serializers.ChoiceField(choices=['A', 'B'])
    tipo_usuario = serializers.ChoiceField(choices=['1', '2', '3'])

    class Meta:
        model = User
        fields = [
            'id_usuario', 'nombre', 'password', 'estatus', 'tipo_usuario', 'descri_usuario',
            'fecha_alta', 'fecha_baja', 'fecha_modif',
        ]
        read_only_fields = ['fecha_alta', 'fecha_baja', 'fecha_modif']
        extra_kwargs = {'id_usuario': {'validators': []}}


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        try:
            data = super().validate(attrs)
        except AuthenticationFailed:
            # Told only to whoever knows the password; anyone else gets the same answer as for a wrong account.
            user = User.objects.filter(id_usuario=attrs['id_usuario']).first()
            if user and user.estatus == 'B' and user.check_password(attrs['password']):
                raise PermissionDenied('El usuario está dado de BAJA, no puede ingresar.')
            raise
        data['user'] = UserSerializer(self.user).data
        return data


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, max_length=16)
    confirm_password = serializers.CharField(write_only=True)

    def validate_current_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('La contraseña actual es incorrecta')
        return value

    def validate(self, attrs):
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError('Las contraseñas no coinciden')
        return attrs

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.fecha_modif = datetime.now()
        user.save(using=user._state.db, update_fields=['password', 'fecha_modif'])
        return user
