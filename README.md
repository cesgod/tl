# Taís Löwe · Nutricionista — sitio web

Landing page, portal de planes alimentarios y panel de administración, con la identidad del *Manual de Marca v1.0* (Verde Bosque, Dorado, Cormorant Garamond + Jost, arcos y círculos).

## Cómo correrlo

Requiere Node.js 18 o superior. En tu PC no hace falta instalar nada: los datos se guardan en `data/plans.json`. La única dependencia (`mysql2`) se usa solo cuando el hosting ofrece MySQL.

```bash
npm start
```

| Página | URL |
|---|---|
| Landing | http://localhost:3000/ |
| Portal de planes | http://localhost:3000/portal |
| Panel de administración | http://localhost:3000/admin |

## Configuración — `config.json`

- `adminPassword`: solo para uso local. Online se usa la variable de entorno `ADMIN_PASSWORD`, así la contraseña nunca queda en GitHub.
- `brand`: WhatsApp, email, Instagram, dirección, matrícula y horarios. Se muestran en la landing y en el pie del plan descargable. Los botones de WhatsApp usan el número de `whatsapp`.
- Puerto: `port` o la variable `PORT`.

## Cómo funciona el portal

1. La persona completa 6 pasos: objetivo, datos (sexo, edad, peso, altura y cintura opcional), movimiento (ocupación, pasos, entrenamientos con días, minutos e intensidad, sueño y estrés), preferencias (tipo de dieta, alergias, alimentos que no le gustan o que prefiere, cantidad de comidas, tiempo para cocinar), salud y contacto.
2. **El servidor** hace todo el cálculo y guarda el plan completo. A la persona **solo se le devuelve un código** (por ejemplo `TL-0007`). No ve calorías, macros ni el menú.
3. Para recibir el plan tiene que contactar: puede escribir por WhatsApp con el código ya cargado en el mensaje o pedir que la contacten. La solicitud queda registrada en el panel.

### Cálculos (`lib/engine.js`)

- Metabolismo basal: Mifflin-St Jeor. Si hay cintura, se promedia con Katch-McArdle usando el % de grasa estimado (RFM).
- Actividad diaria: factor según ocupación más un ajuste por pasos.
- Ejercicio: MET netos por tipo e intensidad × peso × duración × días, promediado por día.
- Objetivo: déficit o superávit según objetivo y ritmo, con pisos mínimos de seguridad. Si hay embarazo, enfermedad renal, antecedentes de TCA o la persona es menor de 18 años, se anula el déficit.
- Macros: proteína en g/kg según objetivo (con peso ajustado si el IMC es mayor a 30), grasas entre 28 y 32 % con un mínimo por kg, y el resto en hidratos.
- También calcula agua, fibra, cambio estimado por semana y semanas hasta el peso objetivo.
- Plan de 7 días: porciones calculadas para cada comida que respetan dieta, alergias y alimentos rechazados, priorizan favoritos y van rotando. Incluye lista de compras semanal, recomendaciones y alertas clínicas.

## Panel de administración

- Indicadores: planes creados, pedidos de contacto, nuevos, en seguimiento y entregados.
- Gráficos de planes por día (últimos 30 días) y por objetivo.
- Tabla con búsqueda y filtros, y estado editable por plan.
- Detalle de cada plan: cálculo completo, alertas, contacto, notas privadas, WhatsApp directo y opción para eliminar.
- **Descargar plan**: documento HTML con la marca, listo para imprimir o guardar como PDF.
- **Exportar CSV** con todos los planes.

Los datos se guardan en `data/plans.json`. Hacé copias de seguridad de ese archivo.

## Ficha de anamnesis

El portal incluye la anamnesis completa de consulta (registro nutricional, historial de peso, rutina a diario, organización y preferencias, recordatorio de 24 h, histórico de salud). Todas las preguntas están definidas en `lib/anamnesis.js`: agregar, quitar o editar una pregunta ahí la actualiza en el portal, la validación del servidor, el panel y la ficha imprimible (botón **Ficha de anamnesis** en cada plan). Las respuestas también ajustan el plan: horarios sugeridos de comidas según la hora de levantarse y acostarse, consejos (hambre emocional, comer afuera, viandas sin heladera, síntomas digestivos…) y alertas para revisar en consulta.

## Turnos, Meet y pagos

- **Reserva online (`/turnos`)**: la persona elige tipo de consulta, modalidad (presencial u online por Google Meet), día y horario libre, y deja su WhatsApp. El turno queda *Pendiente de confirmar*. Si viene del portal, el turno se asocia a su plan.
- **Agenda (panel → Agenda)**: turnos de hoy y de la semana, cambio de estado, mensaje de confirmación y recordatorio por WhatsApp listos para enviar, carga manual de turnos (incluye "Agendar seguimiento" desde un plan) y descarga `.ics`.
- **Google Meet**: el sitio no crea reuniones solo (eso requeriría conectar la cuenta de Google). Hay dos opciones: un enlace fijo de Meet en Configuración, o el botón "Crear evento en Google Calendar" de cada turno, que abre el evento con el paciente como invitado; al agregar la videollamada de Meet, Google le envía la invitación.
- **Pagos**: los medios de pago, la nota y los valores se editan en Configuración y se muestran en el sitio y en los mensajes. Son informativos: el cobro se coordina por WhatsApp.
- **Consulta presencial sin medidas**: si la persona elige presencial, el peso y la altura son opcionales. Sin medidas, el plan queda como "Faltan medidas"; al cargarlas en el panel se calcula el plan completo.
- **Compras y equivalencias**: cada plan incluye una lista de compras semanal (cantidad consumida y qué comprar: unidades, paquetes, peso en crudo) y tablas de equivalencias por grupo. Se ve en el panel y se descarga como "Lista de compras".

## Publicar en internet

GitHub guarda el código, pero **no puede ejecutarlo**: GitHub Pages solo sirve páginas estáticas, y el portal y el panel necesitan un servidor Node.js. El repositorio está listo para conectarse a un hosting.

### Opción A — Render (recomendada para empezar, gratis)

1. Subí este proyecto a un repositorio de GitHub (puede ser privado).
2. En [render.com](https://render.com) entrá con tu cuenta de GitHub → **New → Blueprint** → elegí el repositorio.
3. Render lee `render.yaml` y crea el servicio solo. En unos minutos te da una URL como `https://tais-lowe.onrender.com`.
4. La contraseña del panel se genera automáticamente: **Dashboard → tais-lowe → Environment → `ADMIN_PASSWORD`**. Podés cambiarla ahí.
5. Cada `git push` a `main` vuelve a publicar el sitio.

> **Plan gratuito:** el servicio se duerme después de 15 minutos sin visitas (la primera carga tarda unos 30 segundos) y **los planes guardados se borran al reiniciar**. Sirve para probar. Para uso real, pasá al plan *Starter* y activá el disco persistente (instrucciones en `render.yaml`).

**Dominio propio:** en Render → *Settings → Custom Domains* agregá `taislowe.com` (o el que tengas) y creá en tu proveedor de dominio el registro DNS que te indica (CNAME para `www`, A o ALIAS para el dominio raíz). El certificado HTTPS es automático.

### Opción B — Railway, Fly.io o un VPS con Docker

El `Dockerfile` incluido funciona en cualquier hosting con Docker. Montá un volumen persistente en `/data` y definí `ADMIN_PASSWORD`.

```bash
docker build -t tais-lowe .
```

```bash
docker run -d -p 3000:3000 -v tais-data:/data -e ADMIN_PASSWORD=una-clave-segura tais-lowe
```

En un VPS, poné delante [Caddy](https://caddyserver.com) para tener HTTPS automático con tu dominio.

### Opción C — GoDaddy (Node.js Apps, incluido en Web Hosting)

Los datos se guardan en el MySQL administrado de GoDaddy, porque no hay garantía de que el disco de la app se conserve entre publicaciones. Las tablas se crean solas al arrancar.

1. En el panel del hosting: **Node.js Apps → Add App** y subí un .zip con `package.json`, `package-lock.json`, `server.js`, `config.json`, `lib/` y `public/`. No incluyas `data/`, `.env` ni `node_modules/`.
2. Cargá las variables `ADMIN_PASSWORD` (una clave nueva) y `TRUST_PROXY=cloudflare`. GoDaddy pone las `DB_*` y no deja definir `NODE_ENV`.
3. Abrí `/api/health` en la vista previa: tiene que decir `"storage":"mysql"` y `"storageOk":true`. Si dice `"file"`, no publiques: los planes podrían perderse.
4. Conectá el dominio y publicá.

La vista previa y el sitio publicado **usan la misma base**: lo que cargues o borres en una aparece en el otro.

### Variables de entorno

| Variable | Para qué sirve |
|---|---|
| `ADMIN_PASSWORD` | Contraseña del panel. En producción es obligatoria: no se acepta la de ejemplo. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Si están, los datos se guardan en MySQL. |
| `DATA_DIR` | Sin MySQL: carpeta donde se guarda `plans.json`. Apuntala a un disco persistente. |
| `TRUST_PROXY=1` | Necesaria detrás de un hosting o proxy: toma la IP real del visitante y marca la cookie como segura. Detrás de Cloudflare (GoDaddy) usá `TRUST_PROXY=cloudflare`. |
| `NODE_ENV=production` | Activa los controles de producción. |
| `PORT` | Puerto (los hostings lo definen solos). |

## Antes de lanzar oficialmente

- Completar los datos de `brand` en `config.json` (WhatsApp, email, Instagram, dirección, matrícula).
- Usar MySQL o un disco persistente, y hacer copias de seguridad periódicas: son datos personales y de salud.
- Los valores nutricionales son aproximados y el plan es orientativo. Taís lo revisa antes de entregarlo.
