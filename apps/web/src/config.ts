/** Where the business dashboard lives. Override with VITE_DASHBOARD_URL. */
export const DASH: string = import.meta.env.VITE_DASHBOARD_URL ?? (import.meta.env.DEV ? "http://localhost:5174" : "https://dashboard.stalla.askpinda.com");
export const API_URL: string = import.meta.env.VITE_PUBLIC_API_URL ?? "https://api.stalla.askpinda.com";
export const SITE = "https://stalla.askpinda.com";
export const GITHUB = "https://github.com/anthony-devs/stalla";
