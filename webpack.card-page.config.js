// Serves the card page locally at https://localhost.cru.org:3000/card/v1/.
// Wiring only: every header value lives in src/card-page/headers.ts.
// This config does not change the npm bundles built by webpack.config.js.
const path = require('path');
// A plain require() of a .ts file needs Node's built-in type stripping (Node 24,
// see .tool-versions), so headers.ts must use erasable TypeScript syntax only.
const { cardPageHeaders } = require('./src/card-page/headers.ts');

module.exports = {
  mode: 'development',
  entry: {
    'card-page': './src/card-page/card-page.ts',
  },
  output: {
    filename: '[name].js',
    path: path.resolve(__dirname, 'card-page-dist/card/v1'),
    publicPath: '/card/v1/',
  },
  module: {
    rules: [
      // all files with a `.ts` extension but not `.spec.ts` will be handled by `ts-loader`
      { test: /^(?!.*\.spec\.ts$).*\.ts$/, loader: 'ts-loader' },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  devtool: 'source-map',
  devServer: {
    port: 3000, // Same port as yarn start; TSYS staging does not allow this origin (see EP-2341)
    server: 'https',
    allowedHosts: ['localhost.cru.org'],
    headers: cardPageHeaders,
    static: {
      directory: path.resolve(__dirname, 'src/card-page/public'),
      publicPath: '/card/v1/',
    },
    hot: false,
    liveReload: false,
    client: false,
    webSocketServer: false,
  },
};
