/* eslint-disable @typescript-eslint/no-require-imports */
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '# Ad SDKs: raise pod deployment targets to 16.4';
const SCRIPT = `
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f
        if current > 0 && current < 16.4
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.4'
        end
      end
    end
`;

/**
 * The ad SDK pods (UnityAds, IronSourceSDK and friends) ship with older iOS
 * deployment targets, which Xcode 27 / iOS 27 SDK rejects. Raise every pod
 * target below 16.4 to 16.4 (matching ios.deploymentTarget) inside the
 * generated Podfile's post_install hook.
 */
module.exports = function withRaisedPodDeploymentTargets(config) {
  return withDangerousMod(config, [
    'ios',
    async cfg => {
      const podfilePath = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');

      if (!contents.includes(MARKER)) {
        if (!contents.includes('post_install do |installer|')) {
          throw new Error(
            'withRaisedPodDeploymentTargets: expected `post_install do |installer|` hook in ios/Podfile'
          );
        }
        contents = contents.replace(
          'post_install do |installer|',
          `post_install do |installer|\n    ${MARKER}\n${SCRIPT}`
        );
        fs.writeFileSync(podfilePath, contents);
      }

      return cfg;
    },
  ]);
};
