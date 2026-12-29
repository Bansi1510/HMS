const { DataTypes } = require('sequelize');
const { sequelize } = require('../index');
const { id, catCols } = require('./_shared');

const PermissionRight = sequelize.define('PermissionRight', { id, moduleId: DataTypes.UUID, action: DataTypes.STRING(60), name: DataTypes.STRING(120), isEnforced: { type: DataTypes.BOOLEAN, defaultValue: false }, ...catCols }, { tableName: 'permission_rights' });

module.exports = PermissionRight;
