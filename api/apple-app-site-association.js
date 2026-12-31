import { appSiteAssociation } from './_lib/appSiteAssociation.mjs';

export default function handler(_req, res) {
  const body = appSiteAssociation(process.env);
  res.statusCode = body ? 200 : 404;
  res.setHeader('Content-Type', 'application/json');
  if (body) res.setHeader('Cache-Control', 'public, max-age=3600');
  res.end(JSON.stringify(body || { error: 'Not found' }));
}
