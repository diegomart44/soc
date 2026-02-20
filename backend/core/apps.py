from django.apps import AppConfig


def _ensure_groups(sender, **kwargs):
    """Crea los grupos básicos si no existen."""
    try:
        from django.contrib.auth.models import Group
        Group.objects.get_or_create(name="Jefe")
        Group.objects.get_or_create(name="Analista")
    except Exception:
        # Durante migraciones iniciales puede fallar si auth aún no está listo.
        return


class CoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'core'

    def ready(self):
        try:
            from django.db.models.signals import post_migrate
            post_migrate.connect(_ensure_groups, sender=self)
        except Exception:
            pass
