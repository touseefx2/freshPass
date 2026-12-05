// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // src/utils/qrcode/vendor: third-party QR encoder (MIT), kept as copied
    ignores: ['dist/*', 'src/utils/qrcode/vendor/*'],
  },
]);
