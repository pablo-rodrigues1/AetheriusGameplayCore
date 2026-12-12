'use strict';

const FLOW = Object.freeze({ weave: 1, dye: 2, sew: 4, press: 8 });
const FLOW_IDS = Object.freeze({
  1: 'tailor.weave',
  2: 'tailor.dye',
  4: 'tailor.sew',
  8: 'tailor.press',
  12: 'tailor.sew-press',
  13: 'tailor.weave-sew-press',
  14: 'tailor.dye-sew-press',
  15: 'tailor.weave-dye-sew-press',
});

module.exports = { FLOW, FLOW_IDS };
