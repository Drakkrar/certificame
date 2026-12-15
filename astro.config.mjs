// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // URL pública del sitio, usada para la etiqueta canonical. En Azure Static
  // Web Apps se define como variable del repositorio (SITE_URL) y el flujo de
  // despliegue la pasa como PUBLIC_SITE_URL. Sin ella no se emite canonical.
  site: process.env.PUBLIC_SITE_URL,
});
