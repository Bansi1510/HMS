const { DataTypes } = require('sequelize');
const { sequelize } = require('../index');
const { id, catCols } = require('./_shared');

const PermissionGroup = sequelize.define('PermissionGroup', { id, code: DataTypes.STRING(60), name: DataTypes.STRING(120), icon: DataTypes.STRING(60), description: DataTypes.TEXT, ...catCols }, { tableName: 'permission_groups' });

module.exports = PermissionGroup;
