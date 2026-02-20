# SOC Full (Django + React)

Este paquete une **backend Django (soc_web)** + **frontend React/Vite (event-log-viewer)**.

## 1) Levantar en desarrollo (recomendado)

### Backend (Django)

```bash
cd backend
# Activar venv (Windows)
venv\Scripts\activate
# o Linux/macOS
source venv/bin/activate

pip install -r requirements.txt  # si existe; si no, instalá django, djangorestframework, django-cors-headers, psycopg2-binary

python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 8000
```

> Base de datos: está configurado Postgres en `backend/socweb/settings.py`. Ajustá `NAME/USER/PASSWORD` según tu entorno.

### Frontend (Vite)

```bash
cd frontend
npm install
npm run dev
```

- El frontend corre en `http://localhost:8080`
- El archivo `frontend/vite.config.ts` ya trae **proxy** para `/api` hacia `http://127.0.0.1:8000`, así evitás CORS en dev.

## 2) Login

- Usá **usuario/contraseña** de Django (el `createsuperuser` u otros usuarios).

## 3) Qué se adaptó

- Se quitó Supabase del flujo principal.
- El frontend ahora consume el backend Django:
  - `POST /api/auth/login/`
  - `POST /api/auth/logout/`
  - `GET /api/me/`
  - `GET/POST/PATCH /api/events/`
  - `POST /api/events/generate_codigo/`
  - `GET /api/audit/` (y `?event=<id>`)
- El backend ahora **genera auditoría automáticamente** al crear/editar eventos.

## 4) Variables opcionales

Si querés apuntar el frontend a otro host/puerto (sin proxy), podés crear `frontend/.env`:

```env
VITE_API_BASE=http://127.0.0.1:8000
```

