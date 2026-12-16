// Local card page server only; the npm bundles come from webpack.config.js, header values from headers.ts.
const path = require('path');
// Works only through Node 24's type stripping (.tool-versions), so headers.ts must stay erasable syntax.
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
