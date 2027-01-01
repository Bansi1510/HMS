// "Can I delete this?" preflight: GET /dependents/:entity/:id -> { canDelete, dependents: [{ label, count }] }.
// Guarded by the entity's own `<module>.delete` right, so only people who may delete it can ask.
const express = require('express');
const validate = require('../../middlewares/validate');
const authenticate = require('../../middlewares/authenticate');
const tenantContext = require('../../middlewares/tenantContext');
const requirePermission = require('../../middlewares/requirePermission');
const { ENTITIES } = require('../../helpers/dependents');
const { notFound } = require('../../../utils/lib/errors');
const c = require('./dependents.controller');
const v = require('./dependents.validation');

const router = express.Router();
router.use('/dependents', authenticate, tenantContext);
router.get(
  '/dependents/:entity/:id',
  validate(v.params, 'params'),
  (req, res, next) => {
    const def = ENTITIES[req.params.entity];
    if (!def) return next(notFound('Unknown record type'));
    return requirePermission(`${def.module}.delete`, { anyScope: true })(req, res, next);
  },
  c.check,
);
module.exports = router;
