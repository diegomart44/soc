from django.core.management.base import BaseCommand
from core.models import Lookup, AppSetting

DEFAULTS = {
    "componente": [
        "Seguridad de Red",
        "Seguridad de Sistemas Operativos",
        "Identidades y Accesos",
        "Integridad y Configuración",
        "Malware y Amenazas",
        "Vulnerabilidades",
    ],
    "tipo": ["Evento", "Falso positivo", "Incidente", "Vulnerabilidad"],
    "estado": ["Abierto", "Cerrado", "Reabierto", "En seguimiento"],
    "severidad": ["Alta", "Crítica", "Media", "Baja"],
    "area": ["SOC", "Seguridad", "Networking", "Produccion", "Desarrollo", "Soporte"],
    "geolocalizacion": ["PY", "AR", "BR", "US", "EU", "BEL", "INDIA", "RUS", "EUR", "ASIA"],
    "reputacion": ["Confiable", "Desconocida", "Sospechosa", "Maliciosa"],
    "fuente": ["WAZUH", "VICARIUS", "JIRA", "INTERNO"],
}

JIRA_URL = "http://jira.medalla.coop.py:8080/secure/Dashboard.jspa"

class Command(BaseCommand):
    help = "Carga listas maestras (dropdowns) iniciales para el SOC."

    def handle(self, *args, **options):
        for key, values in DEFAULTS.items():
            for i, v in enumerate(values, start=1):
                Lookup.objects.update_or_create(
                    key=key,
                    value=v,
                    defaults={"is_active": True, "order": i},
                )

        AppSetting.objects.update_or_create(
            key="jira_base_url",
            defaults={"value": JIRA_URL},
        )

        self.stdout.write(self.style.SUCCESS("✅ Lookups + Jira URL cargados/actualizados."))
