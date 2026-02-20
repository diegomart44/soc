from django.db import migrations, models
import django.db.models.deletion
from django.conf import settings


def backfill_responsable_user(apps, schema_editor):
    Event = apps.get_model('core', 'Event')
    User = apps.get_model('auth', 'User')

    # Mapear responsable (texto) -> User.username
    users = {u.username: u.id for u in User.objects.all()}

    batch = []
    for ev in Event.objects.all().only('id', 'responsable', 'responsable_user'):
        if ev.responsable_user_id:
            continue
        uname = (ev.responsable or '').strip()
        if not uname:
            continue
        uid = users.get(uname)
        if uid:
            ev.responsable_user_id = uid
            batch.append(ev)
    if batch:
        Event.objects.bulk_update(batch, ['responsable_user'])


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0003_boss_only_fix'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='event',
            name='responsable_user',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='events_responsable', to=settings.AUTH_USER_MODEL),
        ),
        migrations.RunPython(backfill_responsable_user, migrations.RunPython.noop),
    ]
