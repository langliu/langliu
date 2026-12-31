import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isTaskOverdue } from '../src/features/plan/model.ts'

void test('按本地日历日期判断逾期，排除今天、已完成和未设截止日期的任务', () => {
  const today = '2027-01-01'
  assert.equal(isTaskOverdue('2026-12-31', 'todo', today), true)
  assert.equal(isTaskOverdue('2026-12-31', 'done', today), false)
  assert.equal(isTaskOverdue(today, 'in_progress', today), false)
  assert.equal(isTaskOverdue('2027-01-02', 'todo', today), false)
  assert.equal(isTaskOverdue(null, 'todo', today), false)
})
