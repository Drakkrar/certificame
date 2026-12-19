# Certifícame

Portal de exámenes de simulación para certificaciones cloud, construido con Astro.
Dos modos de práctica (**con límite de tiempo** y **libre**) y justificación razonada de cada
respuesta: por qué la correcta lo es y por qué falla cada distractor.

## Exámenes incluidos

| Examen | Código | Preguntas | Estado |
| --- | --- | --- | --- |
| AWS Certified Solutions Architect – Professional | SAP-C02 | 40 | Banco principal, 10 por dominio |
| AWS Certified AI Practitioner | AIF-C01 | 6 | Banco de ejemplo, ampliable |
| Azure Solutions Architect Expert | AZ-305 | 6 | Banco de ejemplo, ampliable |

Las preguntas son originales, redactadas a partir de la documentación pública y de las guías de
examen de cada proveedor. No reproducen preguntas reales ni están avaladas por AWS ni por Microsoft.

## Desarrollo

```sh
pnpm install
astro dev --background    # astro dev status | astro dev logs | astro dev stop
pnpm run validar          # coherencia de los bancos de preguntas
pnpm run build            # genera el sitio estático en dist/
```

## Despliegue en Azure Static Web Apps

El sitio es estático: no hay servidor, ni base de datos, ni API. Encaja en el plan gratuito.

**1. Crear el recurso** (una vez). El flujo de trabajo vive en
`.github/workflows/azure-static-web-apps-salmon-ocean-05ba4ea0f.yml` y construye con pnpm antes de
publicar, así que Oryx no interviene:

```sh
az group create --name rg-certificame --location westeurope
az staticwebapp create --name certificame --resource-group rg-certificame   --location westeurope --sku Free
az staticwebapp secrets list --name certificame --query "properties.apiKey" -o tsv
```

**2. Configurar el repositorio en GitHub:**

- Secreto `AZURE_STATIC_WEB_APPS_API_TOKEN_SALMON_OCEAN_05BA4EA0F` con el token que devuelve el
  comando anterior (*Settings → Secrets and variables → Actions → Secrets*). Si el recurso se crea
  desde el portal conectando el repositorio, Azure añade el secreto y la plantilla del flujo de
  trabajo; el nombre del secreto lleva el sufijo del recurso.
- Variable `SITE_URL` con la URL que asigna Azure, por ejemplo
  `https://certificame.azurestaticapps.net` (*→ Variables*). Es opcional: solo sirve para emitir la
  etiqueta `canonical`.

### Autorización del despliegue (OIDC)

Este recurso se creó con *source: GitHub*, así que su `deploymentAuthPolicy` es `GitHub`: la
credencial que Azure acepta es el **token de identidad OIDC** del propio flujo de trabajo, no el
token de despliegue. De ahí los pasos `Get Id Token`, el permiso `id-token: write` y la entrada
`github_id_token` de la acción. Sin ellos el despliegue se rechaza con *No matching Static Web App
was found or the api key was invalid*, aunque el secreto sea correcto.

Dos consecuencias prácticas:

- **No renombrar** `.github/workflows/azure-static-web-apps-salmon-ocean-05ba4ea0f.yml`. Azure
  identifica el recurso por la ruta del flujo de trabajo que viaja en el token; con otro nombre falla
  con *Could not determine the Static Web App from the GitHub OIDC workflow reference*.
- El job que cierra las vistas previas de pull request necesita el mismo token de identidad.

Para volver al token de despliegue: *Settings → Configuration → Deployment configuration →
Deployment authorization policy → Azure deployment token*, resetear el token en *Overview → Manage
deployment token* y actualizar el secreto. Entonces sobran los pasos de OIDC.

**3. Desplegar:** cada `push` a `main` construye, valida los bancos de preguntas y publica. Las pull
requests obtienen su propio entorno de vista previa, que se cierra al cerrarlas.

Para publicar a mano sin pasar por GitHub:

```sh
pnpm run build
npx @azure/static-web-apps-cli deploy ./dist --deployment-token <token> --env production
```

`public/staticwebapp.config.json` viaja dentro de `dist/` y es lo que Azure lee: define la página de
error 404, los tipos MIME y el almacenamiento en caché (un año para los recursos con hash, una hora
para los bancos de preguntas).

### Desde el móvil

La interfaz es responsive y el simulacro funciona con el dedo. En el navegador del teléfono se puede
usar *Añadir a pantalla de inicio* y queda como una aplicación a pantalla completa, gracias a
`public/manifest.webmanifest`. En iOS el icono es una captura de la página: si prefieres uno propio,
añade un PNG de 180×180 en `public/` y enlázalo con `rel="apple-touch-icon"` en el layout.

El progreso de cada intento se guarda en el propio dispositivo (`sessionStorage`) y el historial de
notas en `localStorage`, así que no se comparte entre el móvil y el ordenador.

## Navegación con teclado

Todo el portal se puede recorrer sin ratón. La tecla <kbd>?</kbd> abre la lista completa de atajos,
que incluye los de la página en la que estés.

| Tecla | Acción |
| --- | --- |
| `?` | Abrir o cerrar la ayuda de atajos |
| `j` / `k` | Siguiente / anterior enlace o control de la página |
| `g` `i` | Ir al catálogo de exámenes |
| `g` `v` | Volver (usa `backHref` del layout o el historial) |
| `g` `1`…`9` | Abrir un examen desde cualquier página |
| `t` | Cambiar entre tema claro y oscuro |
| `1`…`9` | Catálogo: abrir ese examen · simulacro: elegir opción |
| `a`…`f` | Simulacro: elegir opción por su letra |
| `n` / `p` | Simulacro: pregunta siguiente / anterior |
| `m`, `v`, `x`, `q` | Simulacro: marcar, comprobar, finalizar, abandonar |

Los atajos de una sola tecla se desactivan mientras se escribe en un campo; <kbd>Esc</kbd> sale del
campo. `Tab`, las flechas y <kbd>Intro</kbd> siguen funcionando como en cualquier página.

Para añadir un atajo nuevo no hace falta tocar `src/scripts/hotkeys.ts`: basta con poner
`data-hotkey="x"` en el enlace, botón o campo correspondiente —el motor lo pulsa (o lo enfoca, si es
un campo)— y documentarlo pasando `shortcuts` al layout, que los pinta en la ayuda. Así es como el
motor del simulacro, que pinta sus botones por JavaScript, declara los suyos.

## Cómo se añade un examen nuevo

No hace falta tocar código: el motor del simulacro lee las colecciones de contenido.

**1. Metadatos** en `src/content/exams/<slug>.json`. El nombre del fichero es la URL
(`/examenes/<slug>`):

```json
{
  "title": "AWS Certified Machine Learning Engineer – Associate",
  "code": "MLA-C01",
  "provider": "AWS",
  "accent": "#4ade80",
  "level": "Asociado",
  "summary": "Una o dos frases sobre el alcance del examen.",
  "durationMinutes": 130,
  "officialQuestionCount": 65,
  "passingPercent": 70,
  "domains": [{ "name": "Preparación de datos", "weight": 28 }],
  "officialUrl": "https://aws.amazon.com/certification/",
  "order": 15
}
```

`durationMinutes` y `officialQuestionCount` definen el ritmo del cronómetro: el modo con límite de
tiempo asigna ese mismo ritmo por pregunta al número de preguntas que elija el usuario.

**2. Preguntas** en `src/content/question-sets/<slug>/<lote>.json`. Se pueden crear tantos lotes
como convenga (lo habitual es uno por dominio) y todos apuntan al mismo examen:

```json
{
  "exam": "aws-mla-c01",
  "domain": "Preparación de datos",
  "questions": [
    {
      "id": "mla-d1-001",
      "type": "single",
      "difficulty": "media",
      "topics": ["SageMaker", "Feature Store"],
      "stem": "Escenario...\n\n¿Qué solución cumple el requisito?",
      "options": [
        { "key": "A", "text": "..." },
        { "key": "B", "text": "..." }
      ],
      "correct": ["B"],
      "explanation": "Por qué B es la respuesta correcta.",
      "distractors": { "A": "Por qué A no sirve." },
      "references": [{ "label": "Documentación", "url": "https://docs.aws.amazon.com/..." }]
    }
  ]
}
```

Detalles útiles:

- `correct` con varias letras convierte la pregunta en respuesta múltiple automáticamente; el
  enunciado debería indicar cuántas elegir ("Elige DOS").
- `distractors` necesita una entrada por cada opción incorrecta: es lo que se muestra en la
  corrección, y `pnpm run validar` falla si falta alguna.
- `domain` puede ponerse en el lote completo o pregunta a pregunta; alimenta el desglose de
  resultados por dominio.
- El esquema está validado con Zod en `src/content.config.ts`, así que una pregunta mal formada
  rompe la compilación en lugar de publicarse rota.

## Tarjetas de estudio

`/tarjetas` lista los proveedores de nube y `/tarjetas/<proveedor>` reúne una tarjeta por servicio
con tres partes: el recurso (qué es), sus casos de uso y un ejemplo de arquitectura. Se pueden
buscar, filtrar por categoría, barajar, repasar en modo «tarjeta tapada» y recorrer de una en una
con las flechas en el modo zen.

Viven en `src/content/study-cards/<proveedor>/<categoria>.json`, un fichero por categoría. El nombre
de la carpeta es la URL del proveedor, así que para añadir otra nube basta con crear su carpeta
(por ejemplo `study-cards/azure/`): aparece sola en `/tarjetas`, sin tocar código. Todos los
ficheros de una carpeta deben declarar el mismo `provider`, que es el nombre que se muestra; si
coincide con el `provider` de algún examen, la página hereda su color de acento.

```json
{
  "provider": "AWS",
  "category": "Almacenamiento",
  "order": 3,
  "cards": [
    {
      "id": "aws-s3",
      "name": "Amazon S3",
      "summary": "Qué es el servicio, en una frase.",
      "useCases": ["Caso de uso 1", "Caso de uso 2"],
      "architecture": {
        "flow": ["Usuarios", ["Route 53", "CloudFront (caché)"], "Bucket S3 privado"],
        "description": "Cómo encajan las piezas del flujo."
      },
      "url": "https://aws.amazon.com/s3/"
    }
  ]
}
```

`flow` se pinta como un diagrama de arriba abajo. Es un SVG que se genera al compilar
(`src/lib/diagram.ts`), sin librerías de diagramas ni JavaScript en el navegador, y usa los colores
del tema:

- Cada elemento es una etapa. Un texto es un componente; una lista de dos o tres textos son
  componentes en paralelo, y todos se conectan con los de la etapa anterior y la siguiente.
- Un paréntesis al final, como en `"CloudFront (caché)"`, se muestra como detalle bajo el nombre.

`pnpm run validar` comprueba que los identificadores no se repitan y que cada tarjeta tenga al
menos dos casos de uso, un flujo de dos etapas o más y un enlace oficial.

## Glosario

Las tarjetas resaltan las siglas y los conceptos que tienen entrada en el glosario; al pasar el
ratón, enfocarlos con el teclado o pulsarlos aparece la definición justo debajo del término.
`/glosario` los lista todos por orden alfabético.

Los términos viven en `src/content/glossary/<tema>.json`:

```json
{
  "title": "Conceptos generales",
  "terms": [
    { "term": "CDN", "definition": "Red de entrega de contenido: …" },
    { "term": "cola", "aliases": ["colas"], "definition": "Almacén intermedio de mensajes: …" }
  ]
}
```

- `term` se busca en las tarjetas como palabra completa. Las siglas distinguen mayúsculas; un
  término en minúsculas también se reconoce a principio de frase.
- `aliases` son otras formas que llevan a la misma definición (plurales, sinónimos).
- En cada tarjeta se resalta solo la primera aparición de cada término, y nunca los que forman
  parte del nombre del servicio. El diagrama no se marca.

Añadir un término no requiere tocar código. `pnpm run validar` comprueba que ninguna forma esté
definida dos veces y que todas tengan definición.

## Estructura

```
src/
├── content.config.ts          # esquema Zod de exámenes y lotes de preguntas
├── content/
│   ├── exams/                 # un JSON de metadatos por certificación
│   ├── question-sets/         # bancos de preguntas, agrupados por examen
│   ├── study-cards/           # tarjetas de estudio: <proveedor>/<categoria>.json
│   └── glossary/              # glosario: <tema>.json
├── lib/exams.ts               # lectura, validación cruzada y agregados
├── components/ArchDiagram.astro  # diagrama de arquitectura de una tarjeta (SVG)
├── lib/cards.ts               # lectura de las tarjetas de estudio
├── lib/diagram.ts             # cálculo del diagrama a partir de `flow`
├── pages/
│   ├── index.astro            # catálogo
│   ├── tarjetas/
│   │   ├── index.astro        # proveedores con tarjetas
│   │   └── [proveedor].astro  # tarjetas de un proveedor: búsqueda, repaso y modo zen
│   ├── 404.astro
│   └── examenes/[exam]/
│       ├── index.astro        # ficha del examen y configuración del intento
│       ├── simulacro.astro    # contenedor del simulador (4 KB de HTML)
│       └── preguntas.json.ts  # banco como fichero estático cacheable
├── scripts/
│   ├── hotkeys.ts             # atajos de teclado de todo el sitio
│   └── quiz.ts                # motor del simulacro (sin dependencias)
└── styles/global.css          # sistema de diseño; el acento lo pone cada examen
```

La interfaz tiene tema claro y oscuro: sigue la preferencia del sistema y el conmutador de la
cabecera la sobrescribe (se recuerda en `localStorage` y se aplica antes del primer pintado). Todo el
color sale de los tokens de `:root`, así que un examen nuevo solo aporta su acento.

El estado del intento vive en `sessionStorage` (sobrevive a una recarga, incluido el cronómetro) y
el historial de notas en `localStorage`, por examen. No hay servidor ni base de datos: el sitio es
estático.

## Contribuir

Las aportaciones son bienvenidas, sobre todo preguntas nuevas. Antes de abrir una pull
request lee [CONTRIBUTING.md](CONTRIBUTING.md); el resumen es corto:

- Las preguntas deben ser **originales**. No se aceptan preguntas copiadas de exámenes
  reales ni de *brain dumps*, aunque estén reescritas.
- `pnpm run validar` y `pnpm run build` tienen que pasar. CI ejecuta ambos y bloquea el
  despliegue si fallan.
- Cada opción incorrecta lleva su justificación en `distractors`, y las referencias
  apuntan a documentación oficial.

## Privacidad y seguridad

El sitio es estático y no recoge nada: no hay servidor, ni base de datos, ni API, ni
cookies, ni analítica, ni formularios. El progreso de un intento (`sessionStorage`) y el
historial de notas (`localStorage`) no salen del navegador, y se borran desde la propia
ficha del examen.

Los bancos de preguntas se sirven como JSON público (`/examenes/<slug>/preguntas.json`)
con las respuestas y las explicaciones dentro: es material de estudio, no un examen
vigilado, así que las respuestas no son un secreto.

El token de despliegue de Azure vive en los secretos del repositorio en GitHub, nunca en el
código. Si encuentras un problema de seguridad, abre una *issue* —o, si prefieres no
hacerlo en público, usa *Security → Report a vulnerability* en GitHub.

## Licencia

[MIT](LICENSE). Puedes usar, modificar y redistribuir el código y los bancos de preguntas,
también con fines comerciales, conservando el aviso de copyright y la licencia.

Las preguntas son originales y no están avaladas por AWS ni por Microsoft; los nombres de
las certificaciones y las marcas de cada proveedor pertenecen a sus dueños y la licencia no
concede ningún derecho sobre ellas.
