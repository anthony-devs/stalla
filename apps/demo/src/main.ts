import "@stalla/widget";

// The widget emits events a business would hook into its own checkout.
const map = document.querySelector("stalla-map")!;
for (const name of ["seat:selected", "hold:created", "hold:expired", "checkout:ready"]) {
  map.addEventListener(name, (e) => console.info(`[stalla] ${name}`, (e as CustomEvent).detail));
}
