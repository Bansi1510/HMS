// Schema-building helpers on top of Sequelize's queryInterface (createTable / addIndex / addConstraint / createFunction / createTrigger).
// Anything the queryInterface cannot express (extensions, RLS policies, privileges) lives in ./pgFeatures.js.
const { DataTypes: T, Op, fn, col: column, literal } = require('sequelize');
const pg = require('./pgFeatures');

const NOW = literal('now()');
const ZERO = literal(pg.ZERO_UUID);

// ---------- column builders ----------
/** o: { required, default, unique, ref: 'table' (-> table.id), onDelete } */
const col = (type, o = {}) => ({
  type,
  allowNull: !o.required,
  ...(o.default !== undefined ? { defaultValue: o.default } : {}),
  ...(o.unique ? { unique: true } : {}),
  ...(o.ref
    ? { references: { model: o.ref, key: 'id' }, ...(o.onDelete ? { onDelete: o.onDelete } : {}) }
    : {}),
});
const id = {
  type: T.UUID,
  primaryKey: true,
  allowNull: false,
  defaultValue: literal('gen_random_uuid()'),
};
const uuid = (o) => col(T.UUID, o);
const str = (n, o) => col(T.STRING(n), o);
const chr = (n, o) => col(T.CHAR(n), o);
const text = (o) => col(T.TEXT, o);
const int = (o) => col(T.INTEGER, o);
const bool = (o) => col(T.BOOLEAN, o);
const json = (o) => col(T.JSONB, o);
const date = (o) => col(T.DATEONLY, o);
const num = (p, s, o) => col(T.DECIMAL(p, s), o);
/** timestamptz; required + now() by default when `now: true`. */
const ts = (o = {}) => col(T.DATE, { ...o, ...(o.now ? { required: true, default: NOW } : {}) });
const createdAt = ts({ now: true });
const updatedAt = ts({ now: true });
const orgId = uuid({ required: true, ref: 'organizations' });
const createdBy = uuid({ ref: 'users' });

// ---------- table builder ----------
const inList = (field, values) => ({ fields: [field], where: { [field]: { [Op.in]: values } } });
/**
 * createTable + constraints.
 *  checks:  [{ name?, fields, where }] or shortcuts [field, [allowed values]]
 *  uniques: [[col, col]]      fks: [{ fields: [orgCol, col], table, to?: [orgCol, 'id'], onDelete? }]
 */
async function table(qi, tx, name, columns, { checks = [], uniques = [], fks = [] } = {}) {
  await qi.createTable(name, columns, { transaction: tx });
  let n = 0;
  for (const c of checks) {
    const spec = Array.isArray(c) ? inList(c[0], c[1]) : c;
    await qi.addConstraint(name, {
      type: 'check',
      name: spec.name || `${name}_${spec.fields.join('_')}_chk${++n}`,
      fields: spec.fields,
      where: spec.where,
      transaction: tx,
    });
  }
  for (const f of uniques)
    await qi.addConstraint(name, {
      type: 'unique',
      name: `${name}_${f.join('_')}_key`,
      fields: f,
      transaction: tx,
    });
  for (const f of fks) {
    await qi.addConstraint(name, {
      type: 'foreign key',
      name: `${name}_${f.fields.join('_')}_fkey`,
      fields: f.fields,
      references: { table: f.table, fields: f.to || ['organization_id', 'id'] },
      ...(f.onDelete ? { onDelete: f.onDelete } : {}),
      transaction: tx,
    });
  }
}
/** Standard tail of a soft-deletable tenant table: created_by, created_at, updated_at, deleted_at (+ UNIQUE (organization_id, id) via `unique`). */
const softTail = {
  created_by: createdBy,
  created_at: createdAt,
  updated_at: updatedAt,
  deleted_at: ts(),
};
/** Tenant table: id + organization_id + columns; always UNIQUE (organization_id, id) so children can use composite FKs. */
const tenantTable = (qi, tx, name, columns, o = {}) =>
  table(
    qi,
    tx,
    name,
    { id, organization_id: orgId, ...columns },
    { ...o, uniques: [['organization_id', 'id'], ...(o.uniques || [])] },
  );
const index = (qi, tx, tableName, name, fields, { unique = false, where } = {}) =>
  qi.addIndex(tableName, fields, { name, unique, where, transaction: tx });
/** Expression builders for index fields. */
const lower = (c) => fn('lower', column(c));
const coalesceZero = (c) => fn('coalesce', column(c), ZERO);
const desc = (c) => ({ name: c, order: 'DESC' });
const live = { deleted_at: null }; // partial-index predicate for soft-deleted tables

// ---------- functions & triggers ----------
/** CREATE OR REPLACE FUNCTION (raw text lives in pgFeatures: queryInterface.createFunction cannot express LANGUAGE sql bodies). */
const fnCreate = (qi, tx, def) => pg.createFunction(qi, tx, def);
/** events: ['insert','update','delete'] */
const trigger = (qi, tx, tableName, name, timing, events, fnName) =>
  qi.createTrigger(
    tableName,
    name,
    timing,
    Object.fromEntries(events.map((e) => [e, e])),
    fnName,
    [],
    ['FOR EACH ROW'],
    { transaction: tx },
  );

/** Standard updated_at trigger. */
const addUpdatedAtTrigger = (qi, table, tx) =>
  trigger(qi, tx, table, `trg_${table}_updated_at`, 'before', ['update'], 'hms_set_updated_at');
/** Block UPDATE/DELETE (append-only tables: ledger, audit). */
const makeImmutable = (qi, table, tx) =>
  trigger(
    qi,
    tx,
    table,
    `trg_${table}_immutable`,
    'before',
    ['update', 'delete'],
    'hms_prevent_mutation',
  );
const enableTenantRls = (qi, table, tx) => pg.enableTenantRls(qi, tx, table);

module.exports = {
  T,
  Op,
  fn,
  column,
  literal,
  NOW,
  ZERO,
  col,
  id,
  uuid,
  str,
  chr,
  text,
  int,
  bool,
  json,
  date,
  num,
  ts,
  createdAt,
  updatedAt,
  orgId,
  createdBy,
  table,
  tenantTable,
  softTail,
  index,
  lower,
  coalesceZero,
  desc,
  live,
  fnCreate,
  trigger,
  addUpdatedAtTrigger,
  makeImmutable,
  enableTenantRls,
  pg,
};
