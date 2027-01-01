const { test } = require('node:test');
const assert = require('node:assert/strict');
const Elem = require('../.test-lib/Elem.js').default;

function renderElem(t) {
	function createElement() {
		return Object.assign(new EventTarget(), { appendChild() {} });
	}

	const previous = global.document;
	global.document = { createElement };
	t.after(() => {
		if (previous === undefined) {
			delete global.document;
		} else {
			global.document = previous;
		}
	});

	const elem = new Elem(n => n.elem('div', [ n.elem('child', 'button') ]));
	elem.render(createElement());
	return elem;
}

test('setEvent attaches a listener after render and forwards context and event', t => {
	const elem = renderElem(t);
	const context = {};
	const click = new Event('click');
	let args;
	elem.setContext(context);
	elem.setEvent('click', (ctx, ev) => { args = [ ctx, ev ]; });
	elem.getElement().dispatchEvent(click);
	assert.strictEqual(args[0], context);
	assert.strictEqual(args[1], click);
});

test('setNodeEvent replaces a listener on the rendered child and allows removal', t => {
	const elem = renderElem(t);
	const child = elem.getNode('child');
	const calls = [];
	elem.setNodeEvent('child', 'click', () => calls.push('first'));
	child.dispatchEvent(new Event('click'));
	elem.setNodeEvent('child', 'click', () => calls.push('second'));
	child.dispatchEvent(new Event('click'));
	elem.removeNodeEvent('child', 'click');
	child.dispatchEvent(new Event('click'));
	assert.deepStrictEqual(calls, [ 'first', 'second' ]);
});
