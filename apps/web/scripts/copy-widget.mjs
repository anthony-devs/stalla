import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
copyFileSync("../../packages/widget/dist/stalla.js", "public/widget.js");
console.log("copied widget bundle to public/widget.js");
