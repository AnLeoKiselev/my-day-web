const test = require('node:test');
const assert = require('node:assert/strict');
const {arrangement, splitUrgent} = require('../web/sections');

const cards = [{id:'a', urgent:true}, {id:'b', urgent:false}, {id:'c', urgent:false}];
test('the zone a card is dropped into decides its urgency', () => {
  assert.deepEqual(arrangement(cards, 'c', true), {urgent:['a','c'], other:['b']});
  assert.deepEqual(arrangement(cards, 'a', false), {urgent:[], other:['a','b','c']});
  assert.deepEqual(arrangement([cards[1], cards[0], cards[2]], 'b', null), {urgent:['b','a'], other:['c']});
});
test('the owner choice wins over the date', () => {
  const overdue = {title:'x', due:'2026-01-01', urgent:'Нет'};
  const marked = {title:'y', urgent:'Да', order:1};
  const result = splitUrgent([overdue, marked], [], '2026-12-26');
  assert.deepEqual(result.urgent, [marked]);
  assert.deepEqual(result.tasks, [overdue]);
});
