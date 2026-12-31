const { defineTenant, DataTypes: T } = require('./_define');
module.exports = (sequelize) =>
  defineTenant(sequelize, 'MessSubscription', 'mess_subscriptions', {
    hostelId: T.UUID,
    studentId: T.UUID,
    planId: T.UUID,
    fromDate: T.DATEONLY,
    toDate: T.DATEONLY,
    status: T.STRING(10),
    createdBy: T.UUID,
  });
