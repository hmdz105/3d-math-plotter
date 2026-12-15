import test from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardController } from '../src/ui/keyboardController.js';

test('KeyboardController.shouldIgnoreTarget blocks only text-entry fields and allows left-pane controls', () => {
  // Should allow global shortcuts on non-text controls in the left pane
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'color' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'radio' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'SELECT' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'BUTTON' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'DIV' }), false);
  assert.equal(KeyboardController.shouldIgnoreTarget(null), false);

  // Should still ignore shortcuts while typing in text/number fields
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT', type: 'number' }), true);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'INPUT' }), true);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(KeyboardController.shouldIgnoreTarget({ tagName: 'DIV', isContentEditable: true }), true);
});
