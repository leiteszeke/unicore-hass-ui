import typescript from "@rollup/plugin-typescript";
import resolve from "@rollup/plugin-node-resolve";
import terser from "@rollup/plugin-terser";

const plugins = [
  resolve(),
  typescript(),
  terser({
    format: {
      comments: false,
    },
  }),
];

export default [
  {
    input: "src/temperature-humidity-card.ts",
    output: {
      file: "dist/temperature-humidity-card.js",
      format: "es",
      sourcemap: true,
    },
    plugins,
  },
  {
    input: "src/luminosity-tracker-card.ts",
    output: {
      file: "dist/luminosity-tracker-card.js",
      format: "es",
      sourcemap: true,
    },
    plugins,
  },
];
