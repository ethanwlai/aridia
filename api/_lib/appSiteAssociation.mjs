import appConfig from '../../app.config.json' with { type: 'json' };

/** Universal link association. Returns null until APPLE_TEAM_ID is configured. */
export function appSiteAssociation(env) {
  const teamId = (env.APPLE_TEAM_ID || '').trim();
  if (!/^[A-Z0-9]{10}$/.test(teamId)) return null;
  const appId = `${teamId}.${(env.APPLE_BUNDLE_ID || '').trim() || appConfig.appId}`;
  return {
    applinks: {
      details: [{
        appIDs: [appId],
        components: [{ '/': '/auth/confirm' }, { '/': '/reset-password' }],
      }],
    },
    webcredentials: { apps: [appId] },
  };
}
