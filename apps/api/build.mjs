import { build } from "esbuild";
for (const f of ["server", "seed"])
  await build({ entryPoints: [`src/${f}.ts`], bundle: true, platform: "node", target: "node22", format: "esm", outfile: `dist/${f}.js`, external: ["pg-native"], banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" } });
