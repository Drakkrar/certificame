// @ts-check
import { defineConfig } from 'astro/config';

// URL pública del sitio, usada para la etiqueta canonical. En Azure Static
// Web Apps se define como variable del repositorio (SITE_URL) y el flujo de
// despliegue la pasa como PUBLIC_SITE_URL. Sin ella no se emite canonical.
// Una cadena vacía (variable declarada pero sin valor, o ausente en GitHub
// Actions) equivale a no definirla: Astro rechaza '' como URL inválida.
const site = process.env.PUBLIC_SITE_URL?.trim() || undefined;

// https://astro.build/config
export default defineConfig({
  site,
});
