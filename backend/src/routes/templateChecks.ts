import express from 'express';
import { auditAllTemplates } from '../services/templateChecker';
import { superadminRoute } from './diagnosticPapers';

export function registerTemplateCheckRoutes(app: express.Express) {
  // Every template, checked: broken ones first, then those a person should look at. Superadmin only.
  app.get('/api/template-checks', superadminRoute(async (_req, res) => {
    res.json(await auditAllTemplates());
  }, { subject: 'template checks' }));
}
