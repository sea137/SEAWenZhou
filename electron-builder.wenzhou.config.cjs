module.exports = {
  appId: 'com.haijing.wenzhou', productName: '海京文舟', electronVersion: '41.10.3',
  ...(process.env.WENZHOU_ELECTRON_DIST ? { electronDist: process.env.WENZHOU_ELECTRON_DIST } : {}),
  asar: true, npmRebuild: false, directories: { output: '../release-wenzhou' },
  files: ['dist-wenzhou/**', 'dist-electron-wenzhou/**', 'licenses/**', 'LICENSE', 'WENZHOU-NOTICES.md', 'wenzhou.ico', 'package.json'],
  win: { icon: 'wenzhou.ico', target: [{ target: 'nsis', arch: ['x64'] }], artifactName: '海京文舟-${version}-Windows-安装.exe' },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: '海京·文舟', deleteAppDataOnUninstall: false, installerLanguages: ['zh_CN'], displayLanguageSelector: false, language: '2052' },
}
