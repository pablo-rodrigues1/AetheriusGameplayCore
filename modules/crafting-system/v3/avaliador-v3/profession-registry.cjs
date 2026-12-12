'use strict';

const ids = Object.freeze({ cook: 1, tailor: 2, tanner: 3 });
const drivers = new Map([
  [ids.tailor, require('./tailor/driver.cjs')],
  [ids.tanner, require('./tanner/driver.cjs')],
  [ids.cook, require('./cook/driver.cjs')],
]);

const getDriver = id => drivers.get(id);
const firstOp = id => 900 + id * 100;
module.exports = { ids, getDriver, firstOp };
