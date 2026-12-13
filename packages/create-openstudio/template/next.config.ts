import type { NextConfig } from 'next';

/**
 * OpenStudio: tags elements in dev so the studio can find them in your code. It does
 * nothing unless `openstudio dev` starts the app.
 */
const withOpenStudio = (config: NextConfig): NextConfig => {
  if (process.env.OPENSTUDIO !== '1') return config;
  const loader = '@openstudio/next/loader';
  return {
    ...config,
    turbopack: {
      ...config.turbopack,
      rules: {
        ...config.turbopack?.rules,
        '*.tsx': { loaders: [loader] },
        '*.jsx': { loaders: [loader] },
      },
    },
    webpack(webpackConfig, context) {
      webpackConfig.module.rules.unshift({
        test: /\.[jt]sx$/,
        exclude: /node_modules/,
        enforce: 'pre',
        use: [{ loader }],
      });
      return config.webpack ? config.webpack(webpackConfig, context) : webpackConfig;
    },
  };
};

const nextConfig: NextConfig = {};

export default withOpenStudio(nextConfig);
