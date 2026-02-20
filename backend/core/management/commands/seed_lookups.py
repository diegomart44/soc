from django.core.management.base import BaseCommand
from core.models import Lookup

DATA = {
    "COMPONENTE": [
        "Seguridad de Red",
        "Seguridad de Sistemas Operativos",
        "Identidades y Accesos",
        "Integridad y Configuración",
        "Malware y Amenazas",
        "Vulnerabilidades",
    ],
    "TIPO": ["Evento", "Falso positivo", "Incidente", "Vulnerabilidad"],
    "ESTADO": ["Abierto", "Cerrado", "Reabierto", "En seguimiento"],
    "SEVERIDAD": ["Baja", "Media", "Alta", "Crítica"],
    "AREA": ["SOC", "Seguridad", "Networking", "Producción", "Desarrollo", "Soporte"],
    "GEO": ["PY", "AR", "BR", "US", "EU", "BEL", "INDIA", "RUS", "EUR", "ASIA"],
    "REPUTACION": ["Confiable", "Desconocida", "Sospechosa", "Maliciosa"],
    "FUENTE": ["WAZUH", "VICARIUS", "JIRA", "INTERNO"],
}

class Command(BaseCommand):
    help = "Carga listas iniciales para dropdowns (Lookups)."

    def handle(self, *args, **options):
        created = 0
        for cat, values in DATA.items():
            for i, v in enumerate(values, start=1):
                obj, was_created = Lookup.objects.get_or_create(
                    category=cat,
                    value=v,
                    defaults={"is_active": True, "sort_order": i},
                )
                if was_created:
                    created += 1
        self.stdout.write(self.style.SUCCESS(f"OK. Items creados: {created}"))
