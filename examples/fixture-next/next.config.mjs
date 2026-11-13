/**
 * The OpenStudio wiring that `openstudio init` will add. All of it sits behind
 * OPENSTUDIO=1, so a normal build never loads the loader.
 *
 * Both keys are added together on purpose: Next.js 16 refuses to build with Turbopack when
 * a `webpack` function exists and no `turbopack` config does.
 */
const loader = '@openstudio/next/loader';

const openstudio =
  process.env.OPENSTUDIO === '1'
    ? {
        turbopack: {
          rules: {
            '*.tsx': { loaders: [loader] },
            '*.jsx': { loaders: [loader] },
          },
        },
        webpack(config) {
          config.module.rules.unshift({
            test: /\.[jt]sx$/,
            exclude: /node_modules/,
            enforce: 'pre',
            use: [{ loader }],
          });
          return config;
        },
      }
    : {};

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...openstudio,
};

export default nextConfig;
