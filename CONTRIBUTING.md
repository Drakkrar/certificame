# Cómo contribuir

Gracias por el interés. Lo más útil que se puede aportar son **preguntas nuevas**: los
bancos de AIF-C01 y AZ-305 son de ejemplo y están pidiendo crecer.

## Lo primero: de dónde salen las preguntas

Este proyecto solo acepta preguntas **originales**, redactadas a partir de la
documentación pública del proveedor y de las guías oficiales de examen.

No se aceptan —y se cerrarán sin más— aportaciones que copien, traduzcan o parafraseen
preguntas de exámenes reales, simulacros comerciales, *brain dumps* o cualquier material
con derechos de autor. Más allá de lo legal, quien aporta preguntas filtradas rompe el
acuerdo de confidencialidad que firmó al examinarse.

Una buena pregunta aquí es un escenario realista con una decisión arquitectónica detrás,
una respuesta defendible con documentación y una explicación de por qué cada distractor
falla.

## Antes de abrir la pull request

```sh
pnpm install
pnpm run validar    # coherencia de los bancos
pnpm run build      # el esquema Zod valida en compilación
```

CI ejecuta los dos pasos; si alguno falla, no se despliega.

## Añadir preguntas

1. Elige el examen: `src/content/question-sets/<slug>/`.
2. Crea o amplía un lote JSON (lo habitual es uno por dominio).
3. Cada pregunta necesita: `id` único en todo el repositorio, `stem`, `options`, `correct`,
   `explanation`, una entrada en `distractors` por cada opción incorrecta y al menos una
   referencia oficial en `references`.
4. Si `correct` tiene varias letras, dilo en el enunciado ("Elige DOS").

El formato completo, campo a campo, está en el
[README](README.md#cómo-se-añade-un-examen-nuevo).

## Añadir un examen entero

Un examen nuevo son dos cosas: un JSON de metadatos en `src/content/exams/<slug>.json` y al
menos un lote de preguntas. No hace falta tocar código. Si vas a añadir un examen completo,
abre primero una issue para no duplicar trabajo.

## Código

- La única dependencia de producción es Astro; no añadas librerías sin una razón de peso.
- El contenido inyectado en el DOM pasa por `escapeHtml()`, también en los atributos.
- Hay tema claro y oscuro: comprueba los cambios visuales en ambos.
- El texto de cara al usuario va en español.

Las convenciones completas están en [AGENTS.md](AGENTS.md).

## Seguridad

Si encuentras un problema de seguridad, usa *Security → Report a vulnerability* en GitHub
en lugar de una issue pública.

## Licencia de las aportaciones

El proyecto se publica bajo la licencia [MIT](LICENSE). Al abrir una pull request aceptas
que tu aportación se distribuya bajo esos mismos términos.
