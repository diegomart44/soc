from django import forms
from .models import Event, Lookup

def active_values(cat):
    return [(x.value, x.value) for x in Lookup.objects.filter(category=cat, is_active=True).order_by("sort_order", "value")]

class EventForm(forms.ModelForm):
    type = forms.ChoiceField(choices=[], label="Tipo")
    component = forms.ChoiceField(choices=[], label="Componente", required=False)
    severity = forms.ChoiceField(choices=[], label="Severidad", required=False)
    status = forms.ChoiceField(choices=[], label="Estado")
    area = forms.ChoiceField(choices=[], label="Área Responsable", required=False)
    geolocation = forms.ChoiceField(choices=[], label="Geolocalización", required=False)
    reputation = forms.ChoiceField(choices=[], label="Reputación", required=False)
    source = forms.ChoiceField(choices=[], label="Fuente", required=False)

    class Meta:
        model = Event
        fields = [
            "date","ticket","responsible","alert",
            "src_ip","dst_ip",
            "type","component","severity","status","area",
            "geolocation","reputation","source",
            "description","follow_up",
        ]
        labels = {
            "date": "Fecha",
            "ticket": "Ticket",
            "responsible": "Responsable",
            "alert": "Alerta",
            "src_ip": "IP Origen",
            "dst_ip": "IP Destino",
            "description": "Descripción",
            "follow_up": "Seguimiento",
        }
        widgets = {
            "description": forms.Textarea(attrs={"rows": 6}),
            "follow_up": forms.Textarea(attrs={"rows": 6}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["type"].choices = active_values("TIPO")
        self.fields["component"].choices = [("", "—")] + active_values("COMPONENTE")
        self.fields["severity"].choices = [("", "—")] + active_values("SEVERIDAD")
        self.fields["status"].choices = active_values("ESTADO")
        self.fields["area"].choices = [("", "—")] + active_values("AREA")
        self.fields["geolocation"].choices = [("", "—")] + active_values("GEO")
        self.fields["reputation"].choices = [("", "—")] + active_values("REPUTACION")
        self.fields["source"].choices = [("", "—")] + active_values("FUENTE")
