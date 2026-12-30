// Model instance -> plain object with snake_case keys (the API/DB column naming). Lets services read `row.plan_id`
// regardless of the camelCase model attribute names.
const snakeKey = (k) => k.replace(/([A-Z])/g, '_$1').toLowerCase();
const snake = (inst) =>
  inst
    ? Object.fromEntries(
        Object.entries(typeof inst.get === 'function' ? inst.get({ plain: true }) : inst).map(
          ([k, v]) => [snakeKey(k), v],
        ),
      )
    : null;
const snakeAll = (rows) => rows.map(snake);
/** Picks the listed snake_case keys only. */
const pick = (inst, keys) => {
  const s = snake(inst);
  return s && Object.fromEntries(keys.map((k) => [k, s[k]]));
};
module.exports = { snake, snakeAll, snakeKey, pick };
