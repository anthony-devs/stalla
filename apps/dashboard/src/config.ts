/** The marketing and docs site. Override with VITE_SITE_URL. */
export const SITE: string = import.meta.env.VITE_SITE_URL ?? (import.meta.env.DEV ? "http://localhost:5173" : "https://stalla.askpinda.com");
export const PUBLIC_API: string = import.meta.env.VITE_PUBLIC_API_URL ?? (import.meta.env.DEV ? "http://localhost:8080" : "https://api.stalla.askpinda.com");
