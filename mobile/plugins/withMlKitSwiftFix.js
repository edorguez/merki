/* eslint-disable @typescript-eslint/no-require-imports */
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * In Expo SDK 58 / Xcode 27, ExpoModulesCore exposes SwiftUI.Text, making the
 * unqualified `Text` parameter in @infinitered/react-native-mlkit-text-recognition's
 * RNMLKitTextRecord.swift ambiguous with MLKitTextRecognitionCommon.Text.
 * Qualify the type explicitly during iOS prebuild.
 */
module.exports = function withMlKitSwiftFix(config) {
  return withDangerousMod(config, [
    'ios',
    async cfg => {
      const swiftFilePath = path.join(
        cfg.modRequest.projectRoot,
        'node_modules',
        '@infinitered',
        'react-native-mlkit-text-recognition',
        'ios',
        'RNMLKitTextRecord.swift'
      );
      if (!fs.existsSync(swiftFilePath)) {
        return cfg;
      }
      let contents = fs.readFileSync(swiftFilePath, 'utf8');
      let changed = false;

      if (
        contents.includes('import MLKitTextRecognition\n') &&
        !contents.includes('import MLKitTextRecognitionCommon')
      ) {
        contents = contents.replace(
          'import MLKitTextRecognition\n',
          'import MLKitTextRecognition\nimport MLKitTextRecognitionCommon\n'
        );
        changed = true;
      }

      if (contents.includes('func mapTextToRecord(_ text: Text) -> TextRecord')) {
        contents = contents.replace(
          'func mapTextToRecord(_ text: Text) -> TextRecord',
          'func mapTextToRecord(_ text: MLKitTextRecognitionCommon.Text) -> TextRecord'
        );
        changed = true;
      }

      if (changed) {
        fs.writeFileSync(swiftFilePath, contents);
      }
      return cfg;
    },
  ]);
};
