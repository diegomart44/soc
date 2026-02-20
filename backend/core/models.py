from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone

class Event(models.Model):
    codigo = models.CharField(max_length=50, unique=True, db_index=True, null=True, blank=True)
    fecha = models.DateField(default=timezone.localdate)
    tipo = models.CharField(max_length=30, default="")
    alerta = models.CharField(max_length=200, default="")
    componente = models.CharField(max_length=200, default="")
    severidad = models.CharField(max_length=50, default="")
    estado = models.CharField(max_length=50, default="Abierto")

    ip_origen = models.CharField(max_length=60, blank=True, default="")
    ip_destino = models.CharField(max_length=60, blank=True, default="")

    responsable = models.CharField(max_length=150, blank=True, default="")
    ticket = models.CharField(max_length=120, blank=True, default="")
    fuente = models.CharField(max_length=120, blank=True, default="")
    area = models.CharField(max_length=120, blank=True, default="")
    geolocalizacion = models.CharField(max_length=120, blank=True, default="")
    reputacion = models.CharField(max_length=120, blank=True, default="")

    descripcion = models.TextField(blank=True, default="")
    seguimiento = models.TextField(blank=True, default="")

    # ✅ FIX: nunca permitir NULL en boss_only (evita IntegrityError)
    boss_only = models.BooleanField(default=False)

    creado_por = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="events_created")
    ultima_edicion = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="events_updated")

    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def event_code(self):
        return self.codigo

    def __str__(self):
        return self.codigo or f"EVT-{self.id}"


class EventAudit(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="audits", null=True)
    action = models.CharField(max_length=50)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    user_name = models.CharField(max_length=150, blank=True, default="")
    changes = models.TextField(blank=True, default="")
    when = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return f"{self.event} - {self.action}"


class Lookup(models.Model):
    KEY_CHOICES = [
        ("componente", "Componente"),
        ("tipo", "Tipo"),
        ("estado", "Estado"),
        ("severidad", "Severidad"),
        ("area", "Área"),
        ("geolocalizacion", "Geolocalización"),
        ("reputacion", "Reputación"),
        ("fuente", "Fuente"),
    ]
    key = models.CharField(max_length=40, choices=KEY_CHOICES, db_index=True)
    value = models.CharField(max_length=200, db_index=True)
    is_active = models.BooleanField(default=True)
    order = models.IntegerField(default=0)

    class Meta:
        unique_together = ("key", "value")
        ordering = ["key", "order", "value"]


class AppSetting(models.Model):
    key = models.CharField(max_length=80, unique=True)
    value = models.TextField(blank=True, default="")
