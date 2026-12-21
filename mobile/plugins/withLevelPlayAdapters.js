/* eslint-disable @typescript-eslint/no-require-imports */
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const POD_MARKER = '# LevelPlay: Unity Ads mediation adapter';
const POD_LINES = `
  ${POD_MARKER}
  pod 'IronSourceUnityAdsAdapter', '5.14.0.0'
`;

const UNUSED_RCT_IMAGE_VIEW_IMPORT = '#import <React/RCTImageView.h>\n';

const ANDROID_MARKER = '// LevelPlay mediation: Google Advertising ID + Unity Ads adapter';
const ANDROID_DEPS = `
    ${ANDROID_MARKER}
    implementation("com.google.android.gms:play-services-ads-identifier:18.0.1")
    implementation("com.google.android.gms:play-services-appset:16.0.2")
    implementation("com.unity3d.ads-mediation:unityads-adapter:5.17.0")
`;

/**
 * Unity LevelPlay needs its network adapters declared in the native projects.
 * This project uses CNG (`android/` and `ios/` are gitignored), so the adapter
 * dependencies must be injected at prebuild time:
 *
 * - Android: play-services GAID/app-set deps + the Unity Ads adapter, which
 *   bundles the Unity Ads SDK (adapter 5.15.0+), plus ACCESS_NETWORK_STATE.
 * - iOS: the IronSourceUnityAdsAdapter pod (bundles the Unity Ads SDK).
 */
function withAndroidAdapters(config) {
  return withAppBuildGradle(config, cfg => {
    if (cfg.modResults.language !== 'groovy') return cfg;
    if (!cfg.modResults.contents.includes(ANDROID_MARKER)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /dependencies\s*\{/,
        match => `${match}${ANDROID_DEPS}`
      );
    }
    return cfg;
  });
}

function withAndroidNetworkState(config) {
  return withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const hasPermission = manifest['uses-permission'].some(
      permission =>
        permission.$ && permission.$['android:name'] === 'android.permission.ACCESS_NETWORK_STATE'
    );
    if (!hasPermission) {
      manifest['uses-permission'].push({
        $: { 'android:name': 'android.permission.ACCESS_NETWORK_STATE' },
      });
    }
    return cfg;
  });
}

function withIosAdapterPod(config) {
  return withDangerousMod(config, [
    'ios',
    async cfg => {
      const podfilePath = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');
      if (!contents.includes(POD_MARKER)) {
        contents = contents.replace('use_expo_modules!', `use_expo_modules!\n${POD_LINES}`);
        fs.writeFileSync(podfilePath, contents);
      }
      return cfg;
    },
  ]);
}

function withIosPatchLevelPlayHeaders(config) {
  return withDangerousMod(config, [
    'ios',
    async cfg => {
      const headerPath = path.join(
        cfg.modRequest.projectRoot,
        'node_modules',
        'unity-levelplay-mediation',
        'ios',
        'LevelPlayNativeAdView.h'
      );
      if (fs.existsSync(headerPath)) {
        const contents = fs.readFileSync(headerPath, 'utf8');
        if (contents.includes(UNUSED_RCT_IMAGE_VIEW_IMPORT)) {
          fs.writeFileSync(headerPath, contents.replace(UNUSED_RCT_IMAGE_VIEW_IMPORT, ''));
        }
      }
      return cfg;
    },
  ]);
}

module.exports = function withLevelPlayAdapters(config) {
  config = withAndroidAdapters(config);
  config = withAndroidNetworkState(config);
  config = withIosAdapterPod(config);
  config = withIosPatchLevelPlayHeaders(config);
  return config;
};
