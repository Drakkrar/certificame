# Guía para agentes

Repositorio **público**. Todo lo que se escriba aquí es visible para cualquiera: no
introduzcas credenciales, tokens, rutas personales ni datos privados en el código, los
comentarios, los mensajes de commit o los bancos de preguntas.

## Qué es esto

`Certifícame` es un portal estático de simulacros para certificaciones cloud, hecho con
Astro. No hay servidor, ni base de datos, ni API, ni analítica: el sitio se compila a HTML
y el estado del intento vive en el navegador (`sessionStorage` para el intento en curso,
`localStorage` para el historial de notas y el tema). Cualquier propuesta que requiera un
backend está fuera del alcance del proyecto.

## Comandos

```sh
pnpm install
astro dev --background    # gestión: astro dev status | astro dev logs | astro dev stop
pnpm run validar          # coherencia de los bancos de preguntas
pnpm run build            # genera dist/
```

Arranca el servidor de desarrollo siempre en segundo plano (`--background`), nunca en
primer plano.

**Antes de dar por terminado un cambio que toque `src/content/`, ejecuta
`pnpm run validar` y `pnpm run build`.** La validación es un paso obligatorio del flujo de
CI: si falla, el despliegue no ocurre.

## Reglas de contenido (importante)

- Las preguntas son **originales**, redactadas a partir de la documentación pública y de
  las guías oficiales de examen. No copies, parafrasees ni importes preguntas de exámenes
  reales, *brain dumps* o material con derechos de autor: además de ser ilegal, viola los
  acuerdos de confidencialidad de los programas de certificación.
- Cada opción incorrecta necesita su entrada en `distractors` explicando por qué falla;
  `pnpm run validar` falla si falta alguna.
- Las referencias (`references[].url`) apuntan a documentación oficial y deben empezar por
  `http://` o `https://` (lo comprueba el validador).
- Los identificadores de pregunta (`id`) son únicos en todo el repositorio.
- El texto de cara al usuario está en español.

## Modelo de contenido

| Ruta | Contenido |
| --- | --- |
| `src/content/exams/<slug>.json` | Metadatos del examen; el nombre del fichero es la URL (`/examenes/<slug>`) |
| `src/content/question-sets/<slug>/<lote>.json` | Bancos de preguntas, normalmente uno por dominio |
| `src/content/study-cards/<proveedor>/<categoria>.json` | Tarjetas de estudio: recurso, casos de uso y ejemplo de arquitectura. La carpeta es la URL (`/tarjetas/<proveedor>`); una carpeta nueva crea su página sin tocar código |
| `src/content/glossary/<tema>.json` | Glosario: siglas y conceptos (`term`, `aliases`, `definition`). Las tarjetas resaltan la primera aparición de cada término y muestran la definición en una ventana emergente; `/glosario` los lista todos |
| `src/content.config.ts` | Esquema Zod de las colecciones |
| `src/lib/exams.ts` | Lectura, validación cruzada y agregados |
| `src/lib/cards.ts` | Lectura de las tarjetas de estudio |
| `src/lib/glossary.ts` | Lectura del glosario y marcado de los términos en un texto al compilar (los pinta `src/components/Gloss.astro`; la ventana emergente es `src/scripts/glossary.ts`) |
| `src/lib/diagram.ts` | Diagrama de arquitectura de cada tarjeta: convierte `architecture.flow` en un SVG al compilar (lo pinta `src/components/ArchDiagram.astro`). Sin Mermaid ni otras librerías |
| `src/scripts/quiz.ts` | Motor del simulacro, sin dependencias |
| `src/scripts/hotkeys.ts` | Atajos de teclado de todo el sitio |

Añadir un examen no requiere tocar código: basta con los JSON. El procedimiento completo,
con ejemplos de cada campo, está en el [README](README.md#cómo-se-añade-un-examen-nuevo).

## Convenciones de código

- La única dependencia de producción es Astro. No añadas librerías de terceros (ni de UI,
  ni de estado, ni de utilidades) sin una razón que no se pueda resolver con la plataforma.
- Todo el color sale de los tokens CSS de `:root` en `src/styles/global.css`; un examen
  nuevo solo aporta su `accent`.
- El contenido que se inyecta en el DOM pasa por `escapeHtml()`, incluidos los atributos.
  Si añades plantillas con `innerHTML`, mantén esa norma.
- Los atajos nuevos se declaran con `data-hotkey="…"` en el elemento y se documentan
  pasando `shortcuts` al layout; no hace falta editar `hotkeys.ts`.
- Hay tema claro y oscuro: comprueba los cambios visuales en los dos.

## Despliegue

GitHub Actions construye y publica en Azure Static Web Apps en cada `push` a `main`
(`.github/workflows/azure-static-web-apps-*.yml`). El token de despliegue vive en los
secretos del repositorio y nunca en el código. El flujo se ejecuta con permisos de solo
lectura. Los detalles de configuración están en el
[README](README.md#despliegue-en-azure-static-web-apps).

## Documentación de Astro

Documentación completa: https://docs.astro.build

- [Páginas, rutas dinámicas y middleware](https://docs.astro.build/en/guides/routing/)
- [Componentes de Astro](https://docs.astro.build/en/basics/astro-components/)
- [Colecciones de contenido](https://docs.astro.build/en/guides/content-collections/)
- [Estilos](https://docs.astro.build/en/guides/styling/)
- [Internacionalización](https://docs.astro.build/en/guides/internationalization/)
