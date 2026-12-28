const { registerModule, isRegistered } = require('./permissions');
test('unregistered keys are denied by default', () => {
  expect(isRegistered('x.y')).toBe(false);
  registerModule('x', ['y']);
  expect(isRegistered('x.y')).toBe(true);
});
