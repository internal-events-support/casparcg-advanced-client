// Packaging, from the settings every neriftafu app shares: an installer on Windows, an AppImage and a .deb on Linux.
const { builderConfig } = require('@neriftafu/app-core/build');

module.exports = builderConfig({
  appId: 'com.neriftafu.casparcg-advanced-client',
  productName: 'CasparCG Advanced Client',
  repo: 'casparcg-advanced-client',
  artifact: 'CasparCG-Advanced-Client-Setup',
  linuxName: 'casparcg-advanced-client',
  category: 'AudioVideo',
  winIcon: 'static/icon.png',
  extra: { files: ['dist/**/*', '!dist/**/*.map', '!dist/test', 'static/**/*', 'package.json'] },
});
