import "@stalla/widget";

// The widget emits events a business would hook into its own checkout.
const map = document.querySelector("stalla-map")!;
for (const name of ["seat:selected", "hold:created", "hold:expired", "checkout:ready"]) {
  map.addEventListener(name, (e) => console.info(`[stalla] ${name}`, (e as CustomEvent).detail));
}

// Light / dark: follow the system until the visitor picks one.
const root = document.documentElement;
const mq = matchMedia("(prefers-color-scheme: light)");
let picked: "light" | "dark" | null = null;
try {
  picked = localStorage.getItem("stalla-theme") as typeof picked;
} catch {}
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
  } catch {}
  apply();
});
apply();
