// Model registry (College-ERP style): every *.model.js exports a factory (sequelize) => Model. They are auto-loaded here and associated once.
// The same models are built for the tenant connection (hms_app, RLS) and, in db/platform.js, for the Super Admin connection (hms_platform).
const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const { sequelize } = require('../index');
const associate = require('./associations');

function buildModels(connection) {
  const db = {};
  for (const file of fs
    .readdirSync(__dirname)
    .filter((f) => f.endsWith('.model.js'))
    .sort()) {
    const model = require(path.join(__dirname, file))(connection);
    db[model.name] = model;
  }
  associate(db);
  return db;
}
const db = buildModels(sequelize);
module.exports = { ...db, db, sequelize, Sequelize, buildModels };
