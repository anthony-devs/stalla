const map = document.querySelector("stalla-map")!;

// Live mode when the API is configured (see apps/demo/.env.example); offline demo otherwise.
// Attributes must be set before the widget is defined, so it's imported afterwards.
const { VITE_STALLA_API: api, VITE_STALLA_KEY: key, VITE_STALLA_EVENT: event } = import.meta.env;
if (api && key && event) {
  map.setAttribute("api", api);
  map.setAttribute("key", key);
  map.setAttribute("event", event);
  map.setAttribute("checkout", "demo");
}

// The widget emits events a business would hook into its own checkout.
for (const name of ["seat:selected", "hold:created", "hold:expired", "checkout:ready"]) {
  map.addEventListener(name, (e) => console.info(`[stalla] ${name}`, (e as CustomEvent).detail));
}

// Light / dark: follow the system until the visitor picks one.
const root = document.documentElement;
const mq = matchMedia("(prefers-color-scheme: light)");
let picked: "light" | "dark" | null = null;
try {
  picked = localStorage.getItem("stalla-theme") as typeof picked;
} catch {
  /* storage blocked */
}
const apply = () => {
  const mode = picked ?? (mq.matches ? "light" : "dark");
  root.dataset.theme = mode;
  map.setAttribute("theme", mode);
};
mq.addEventListener("change", apply);
document.querySelector(".mode")!.addEventListener("click", () => {
  picked = root.dataset.theme === "light" ? "dark" : "light";
  try {
    localStorage.setItem("stalla-theme", picked);
  } catch {
    /* storage blocked */
  }
  apply();
});
apply();

void import("@stalla/widget");
