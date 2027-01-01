'use strict';
// Dev helper: seed ONE of the Gujarat demo organizations (lets the two run in parallel). Usage: node runOne.js 1|2
require('dotenv').config();
const { seedOrganization } = require('./seedOrganization');
const { ORGS } = require('../20250101000011-gujarat-demo');
seedOrganization(ORGS[Number(process.argv[2]) - 1]).then(
  () => process.exit(0),
  (e) => {
    console.error('FAILED:', e.message);
    process.exit(1);
  },
);
