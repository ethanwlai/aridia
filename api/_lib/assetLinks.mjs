import appConfig from '../../app.config.json' with { type: 'json' };

/** Digital Asset Links for Android App Links. Returns null until a SHA-256 fingerprint is configured. */
export function assetLinks(env) {
  const fingerprints = String(env.ANDROID_SHA256_CERT_FINGERPRINTS || '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value));
  if (!fingerprints.length) return null;
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: (env.ANDROID_PACKAGE_NAME || '').trim() || appConfig.appId,
      sha256_cert_fingerprints: fingerprints,
    },
  }];
}
