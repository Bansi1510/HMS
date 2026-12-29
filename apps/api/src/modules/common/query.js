// Small helpers for building Sequelize `where` objects.
const { Op } = require('sequelize');
/** Drops undefined keys (Sequelize rejects them). */
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
/** Hostel-scope filter: ids = the hostels a role holds a right for. */
const inScope = (ids) => ({ [Op.in]: ids });
module.exports = { clean, inScope, Op };
