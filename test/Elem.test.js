const { test } = require('node:test');
const assert = require('node:assert/strict');
const { anim } = require('modapp-utils');
const { Button, Context, Elem, Fragment, Pair, RootElem, Select, Transition } = require('../.test-lib/index.js');
const { Fragment: JsxFragment, Html: JsxHtml, Pair: JsxPair, Select: JsxSelect } = require('../.test-lib/jsx/index.js');
const { jsx, jsxs } = require('../.test-lib/jsx/jsx-runtime.js');

function renderElem(t, elem = new Elem(n => n.elem('div', [ n.elem('child', 'button') ]))) {
	function createElement(tagName) {
		const el = new EventTarget();
		el.nodeType = 1;
		el.localName = tagName;
		el.style = {};
		el.childNodes = [];
		el.setAttribute = (name, value) => {
			if (name === 'style') {
				el.style.cssText = String(value);
			} else {
				el[name] = String(value);
			}
		};
		Object.defineProperty(el, 'firstChild', { get: () => el.childNodes[0] || null });
		el.appendChild = child => {
			if (child.nodeType === 11) {
				while (child.firstChild) {
					el.appendChild(child.firstChild);
				}
				return child;
			}
			if (child.parentNode) {
				child.parentNode.removeChild(child);
			}
			el.childNodes.push(child);
			child.parentNode = el;
			if (tagName === 'select' && el.childNodes.length === 1) {
				el.value = child.value;
				el.selectedIndex = 0;
			}
			return child;
		};
		el.removeChild = child => {
			const index = el.childNodes.indexOf(child);
			assert.notStrictEqual(index, -1);
			el.childNodes.splice(index, 1);
			child.parentNode = null;
			return child;
		};
		if (tagName === 'template') {
			el.content = createElement();
			el.content.nodeType = 11;
			el.content.ownerDocument = document;
		}
		return el;
	}

	const previous = global.document;
	global.document = { createElement, createTextNode: text => ({ textContent: text }) };
	t.after(() => {
		if (previous === undefined) {
			delete global.document;
		} else {
			global.document = previous;
		}
	});

	elem.render(createElement());
	return elem;
}

for (const Wrapper of [ Fragment, Pair ]) {
	test('Elem cleans up and remounts a ' + Wrapper.name + ' root that returns undefined', t => {
		const parent = renderElem(t, new Elem(n => n.elem('div'))).getElement();
		const first = new Elem(n => n.elem('span'));
		const second = new Elem(n => n.text('value'));
		const component = Wrapper === Fragment ? new Fragment([ first, second ]) : new Pair(first, second);
		const elem = new Elem(n => n.component(component));

		for (let i = 0; i < 2; i++) {
			assert.strictEqual(elem.render(parent), undefined);
			assert.strictEqual(parent.childNodes.length, 2);
			elem.unrender();
			assert.strictEqual(parent.childNodes.length, 0);
			assert.strictEqual(elem.getElement(), null);
		}
	});
}

test('JSX Fragment renders strings and numbers as text nodes in order', t => {
	const parent = renderElem(t, new Elem(n => n.elem('div'))).getElement();
	const fragment = jsxs(JsxFragment, { children: [ '<b>literal</b>', [ null, 0, false ], '', -1.5 ] });
	fragment.render(parent);
	assert.deepStrictEqual(parent.childNodes.map(node => node.textContent), [ '<b>literal</b>', '0', '', '-1.5' ]);
	fragment.unrender();
	assert.strictEqual(parent.childNodes.length, 0);
});

test('JSX Pair renders a string key and numeric zero as text nodes', t => {
	const parent = renderElem(t, new Elem(n => n.elem('div'))).getElement();
	const pair = jsxs(JsxPair, { children: [ 'Count', 0 ] });
	pair.render(parent);
	assert.deepStrictEqual(parent.childNodes.map(node => node.textContent), [ 'Count', '0' ]);
	pair.unrender();
	assert.strictEqual(parent.childNodes.length, 0);
});

for (const Wrapper of [ JsxFragment, JsxPair ]) {
	test('JSX ' + Wrapper.name + ' preserves the Html component and its lifecycle', t => {
		const parent = renderElem(t, new Elem(n => n.elem('div'))).getElement();
		const html = jsx(JsxHtml, { as: 'section', html: '<b>Hello</b>' });
		const wrapper = jsxs(Wrapper, { children: [ 'Label', html ] });
		const child = Wrapper === JsxFragment ? wrapper.getComponents()[1] : wrapper.getValueComponent();
		assert.strictEqual(child, html);

		wrapper.render(parent);
		assert.strictEqual(html.getElement(), parent.childNodes[1]);
		assert.strictEqual(html.getElement().localName, 'section');
		assert.strictEqual(html.getElement().innerHTML, '<b>Hello</b>');
		wrapper.unrender();
		assert.strictEqual(html.getElement(), null);
		assert.strictEqual(parent.childNodes.length, 0);
	});
}

test('Elem disposes an empty Context root and guards its lifecycle when render returns null', t => {
	const dispose = t.mock.fn();
	const context = new Context(() => ({}), dispose, () => null);
	const elem = new Elem({ component: context });

	assert.strictEqual(elem.render({}), null);
	const value = context.getContext();
	assert.throws(() => elem.render({}), /Already rendered/);
	assert.throws(() => elem.setRootNode({ text: 'replacement' }), /while rendered/);
	elem.unrender();
	elem.unrender();
	assert.strictEqual(dispose.mock.callCount(), 1);
	assert.strictEqual(dispose.mock.calls[0].arguments[0], value);
	assert.strictEqual(context.getContext(), null);
	elem.setRootNode({ text: 'replacement' });
});

test('Elem does not unrender a component whose render failed and allows a retry', t => {
	const error = t.mock.method(console, 'error', () => {});
	const child = renderElem(t);
	const original = child.getElement();
	const parent = original.parentNode;
	const elem = new Elem({ component: child });

	assert.strictEqual(elem.render(parent), null);
	assert.strictEqual(error.mock.callCount(), 1);
	elem.unrender();
	assert.strictEqual(child.getElement(), original);

	child.unrender();
	assert.strictEqual(elem.render(parent), parent.firstChild);
	elem.unrender();
	assert.strictEqual(parent.childNodes.length, 0);
});

test('HTML roots track live nodes and remove only their own markup on unrender', t => {
	const parent = renderElem(t).getElement();
	const before = parent.firstChild;
	const elem = new Elem(n => n.html('content', '<b>hello</b> world'));
	document.createElementNS = (ns, tagName) => {
		assert.strictEqual(tagName, parent.localName);
		const context = document.createElement(tagName);
		context.insertAdjacentHTML = (position, html) => {
			assert.strictEqual(position, 'beforeend');
			assert.strictEqual(html, '<b>hello</b> world');
			context.appendChild(document.createElement('b'));
			context.appendChild(document.createTextNode(' world'));
		};
		return context;
	};

	// Simulate a connectedCallback adding a sibling during insertion.
	const append = parent.appendChild;
	const after = document.createTextNode('after');
	parent.appendChild = child => {
		append(child);
		if (child.nodeType === 11) {
			append(after);
		}
	};
	const first = elem.render(parent);
	const text = parent.childNodes[2];
	assert.strictEqual(first, parent.childNodes[1]);
	assert.strictEqual(elem.getElement(), first);
	assert.strictEqual(elem.getNode('content'), first);
	elem.unrender();
	assert.strictEqual(first.parentNode, null);
	assert.strictEqual(text.parentNode, null);
	assert.strictEqual(elem.getElement(), null);
	assert.strictEqual(elem.getNode('content'), null);
	assert.strictEqual(parent.childNodes.length, 2);
	assert.strictEqual(parent.firstChild, before);
	assert.strictEqual(parent.childNodes[1], after);

	assert.notStrictEqual(elem.render(parent), first);
	elem.unrender();
	assert.strictEqual(parent.childNodes.length, 2);
});

test('empty HTML roots can be unrendered without removing existing siblings', t => {
	const parent = renderElem(t).getElement();
	const before = parent.firstChild;
	document.createElementNS = () => ({ insertAdjacentHTML() {} });
	const elem = new Elem(n => n.html(''));
	assert.strictEqual(elem.render(parent), null);
	elem.unrender();
	assert.strictEqual(parent.firstChild, before);
});

test('RootElem.getStyle returns the stored style before render and the live style after render', t => {
	const root = new RootElem('div');
	root.setStyle('color', 'red');
	assert.strictEqual(root.getStyle('color'), 'red');

	renderElem(t, root);
	root.getElement().style.color = 'blue';
	assert.strictEqual(root.getStyle('color'), 'blue');
	root.unrender();
});

test('Button passes itself and the original click event to its callback', t => {
	const click = t.mock.fn();
	const button = renderElem(t, new Button('Save', click));
	const event = new Event('click');
	button.getElement().dispatchEvent(event);

	assert.strictEqual(click.mock.callCount(), 1);
	const args = click.mock.calls[0].arguments;
	assert.strictEqual(args[0], button);
	assert.strictEqual(args[1], event);
	button.unrender();
});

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

test('setNodeChildren replaces rendered elements and text and updates nested IDs', t => {
	const elem = renderElem(t, new Elem(n => n.elem('div', [
		n.elem('target', 'div', [ n.text('old', 'before'), n.elem('item', 'i', [ n.text('nested', 'x') ]) ]),
		n.elem('sibling', 'span')
	])));
	const target = elem.getNode('target');
	const sibling = elem.getNode('sibling');
	const oldItem = elem.getNode('item');
	const oldText = elem.getNode('old');

	assert.strictEqual(elem.setNodeChildren('target', n => n.elem('item', 'b', [ n.text('new', 'after') ])), elem);
	assert.strictEqual(oldItem.parentNode, null);
	assert.strictEqual(oldText.parentNode, null);
	assert.strictEqual(target.childNodes.length, 1);
	assert.strictEqual(elem.getNode('item'), target.firstChild);
	assert.strictEqual(elem.getNode('new'), target.firstChild.firstChild);
	assert.strictEqual(elem.getNode('sibling'), sibling);
	assert.throws(() => elem.getNode('old'), /Unknown node id/);
	assert.throws(() => elem.getNode('nested'), /Unknown node id/);

	elem.setNodeChildren('target', null);
	assert.strictEqual(target.childNodes.length, 0);
	assert.throws(() => elem.getNode('item'), /Unknown node id/);
	assert.throws(() => elem.getNode('new'), /Unknown node id/);
});

test('setNodeChildren indexes children before render and cleans up components on replacement', t => {
	const elem = new Elem(n => n.elem('target', 'div', [ n.text('old', 'before') ]));
	const component = new Elem(n => n.elem('span'));
	elem.setNodeChildren('target', [{ id: 'label', text: 'after' }, n => n.component('part', component) ]);
	assert.throws(() => elem.getNode('old'), /Unknown node id/);
	assert.strictEqual(elem.getNode('label'), null);
	assert.strictEqual(elem.getNode('part'), component);

	renderElem(t, elem);
	assert.strictEqual(elem.getNode('label').textContent, 'after');
	assert.strictEqual(component.getElement().parentNode, elem.getElement());
	elem.setNodeChildren('target', []);
	assert.strictEqual(component.getElement(), null);
	assert.strictEqual(elem.getElement().childNodes.length, 0);
	assert.throws(() => elem.getNode('part'), /Unknown node id/);
});

test('setNodeChildren rejects duplicate IDs without disturbing the current children', t => {
	const elem = renderElem(t, new Elem(n => n.elem('root', 'div', [ n.text('old', 'before') ])));
	const old = elem.getNode('old');
	assert.throws(() => elem.setNodeChildren('root', n => n.text('root', 'conflict')), /used multiple times/);
	assert.throws(() => elem.setNodeChildren('root', [ n => n.text('x', 'a'), n => n.text('x', 'b') ]), /used multiple times/);
	assert.strictEqual(elem.getNode('old'), old);
	assert.strictEqual(elem.getElement().firstChild, old);
	assert.throws(() => elem.getNode('x'), /Unknown node id/);
});

test('setNodeChildren can reuse a builder that returns the same node', t => {
	const elem = renderElem(t);
	const item = { id: 'item', tagName: 'span' };
	const build = () => item;
	elem.setNodeChildren('child', build);
	const previous = elem.getNode('item');
	elem.setNodeChildren('child', build);
	assert.strictEqual(previous.parentNode, null);
	assert.strictEqual(elem.getNode('item'), elem.getNode('child').firstChild);
});

test('setNodeChildren preserves sibling updates made during component cleanup', t => {
	const component = {
		render() {},
		unrender() {
			elem.setNodeChildren('sidebar', n => n.text('new', 'after'));
		}
	};
	const elem = renderElem(t, new Elem(n => n.elem('div', [
		n.elem('main', 'main', [ n.component(component) ]),
		n.elem('sidebar', 'aside', [ n.text('old', 'before') ])
	])));
	elem.setNodeChildren('main', null);
	assert.strictEqual(elem.getNode('new'), elem.getNode('sidebar').firstChild);
	assert.throws(() => elem.getNode('old'), /Unknown node id/);
});

test('Transition calls onRender once per rendered component', t => {
	const first = new Elem(n => n.elem('span'));
	const second = new Elem(n => n.elem('div'));
	const calls = [];
	const transition = new Transition({
		onRender(component) {
			assert.ok(component.getElement().parentNode);
			calls.push(component);
		}
	});

	transition.set(first);
	assert.strictEqual(calls.length, 0);
	renderElem(t, transition);
	transition.set(first);
	transition.set(second);
	transition.set(null);
	transition.unrender();
	assert.strictEqual(calls.length, 2);
	assert.strictEqual(calls[0], first);
	assert.strictEqual(calls[1], second);
});

test('Transition can cancel a replacement fade started by onRender', t => {
	const active = new Set();
	t.mock.method(anim, 'swipeIn', el => {
		active.add(el);
		return el;
	});
	t.mock.method(anim, 'stop', token => active.delete(token));
	t.mock.method(anim, 'swipeOut', (el, direction, opt) => {
		// An outgoing component at zero opacity finishes synchronously.
		opt.callback();
		return null;
	});
	const first = new Elem(n => n.elem('span'));
	const second = new Elem(n => n.elem('div'));
	const transition = new Transition({
		onRender(component) {
			if (component === first) {
				transition.fade(second);
			}
		}
	});

	renderElem(t, transition);
	transition.fade(first);
	assert.strictEqual(first.getElement(), null);
	assert.strictEqual(transition.getComponent(), second);
	assert.ok(second.getElement());
	assert.strictEqual(active.size, 1);
	transition.unrender();
	assert.strictEqual(second.getElement(), null);
	assert.strictEqual(active.size, 0);
});

test('JSX Select forwards properties and styles to the rendered select', t => {
	const select = jsx(JsxSelect, {
		options: [{ value: 'a', text: 'Alpha' }],
		disabled: true,
		multiple: true,
		tabIndex: 1,
		properties: { tabIndex: 0, size: 3 },
		style: { width: '12em' },
	});
	assert.strictEqual(select.getProperty('disabled'), true);
	assert.strictEqual(select.getStyle('width'), '12em');
	renderElem(t, select);
	const el = select.getElement();
	assert.strictEqual(el.disabled, true);
	assert.strictEqual(el.multiple, true);
	assert.strictEqual(el.tabIndex, 0);
	assert.strictEqual(el.size, 3);
	assert.strictEqual(el.style.width, '12em');
	select.unrender();
});

test('JSX Select applies selection properties after its options are mounted', t => {
	const parent = renderElem(t, new Elem(n => n.elem('div'))).getElement();
	const options = [{ value: 'a', text: 'Alpha' }, { value: 'b', text: 'Beta' }];
	const byIndex = jsx(JsxSelect, { options, selectedIndex: 1 });
	assert.strictEqual(byIndex.render(parent).selectedIndex, 1);
	byIndex.unrender();

	const byValue = jsx(JsxSelect, { options, properties: { value: 'b' }});
	assert.strictEqual(byValue.render(parent).value, 'b');
	byValue.unrender();
	byValue.setSelected('a');
	assert.strictEqual(byValue.render(parent).value, 'a');
	byValue.unrender();
});

test('Select keeps an unmatched property value distinct from an empty option on remount', t => {
	const options = [{ value: '', text: 'Choose' }, { value: 'a', text: 'Alpha' }];
	const select = jsx(JsxSelect, { options, properties: { value: 'missing' }});
	renderElem(t, select);
	const el = select.getElement();
	const parent = el.parentNode;
	// Browsers report an empty value when no option matched.
	el.selectedIndex = -1;
	el.value = '';
	select.unrender();
	select.render(parent);
	assert.strictEqual(select.value, 'missing');
	select.unrender();
});

test('Select keeps mutable properties and styles separate from caller-owned objects', t => {
	const properties = Object.freeze({ disabled: true });
	const style = Object.freeze({ width: '12em' });
	const select = new Select([], { properties, style });
	renderElem(t, select);
	select.setDisabled(false).setStyle('width', '8em');
	select.unrender();
	assert.strictEqual(select.getProperty('disabled'), false);
	assert.strictEqual(select.getStyle('width'), '8em');
	assert.strictEqual(properties.disabled, true);
	assert.strictEqual(style.width, '12em');
});

test('Select defaults value to an empty string but only selects it when explicitly supplied', t => {
	const options = [{ value: 'a', text: 'Alpha' }, { value: '', text: 'None' }];
	const select = new Select(options);
	assert.strictEqual(select.value, '');
	renderElem(t, select);
	const parent = select.getElement().parentNode;
	assert.strictEqual(select.getSelected(), 'a');
	select.unrender();

	const empty = new Select(options, { value: '' });
	assert.strictEqual(empty.render(parent).value, '');
	empty.unrender();
});

test('Select applies the constructor value after rendering the options', t => {
	const select = new Select([{ value: 'a', text: 'Alpha' }, { value: 'b', text: 'Beta' }], { value: 'b' });
	assert.strictEqual(select.value, 'b');
	renderElem(t, select);
	assert.strictEqual(select.getSelected(), 'b');
	select.unrender();
});

test('Select applies the last pending value after rendering its options', t => {
	const select = new Select([{ value: 'a', text: 'Alpha' }, { value: '', text: 'None' }]);
	assert.strictEqual(select.setSelected('a'), select);
	select.setSelected('');
	renderElem(t, select);
	assert.strictEqual(select.getElement().value, '');
	assert.strictEqual(select.getSelected(), '');
	select.unrender();
});

test('Select updates the live value even after a user changes the selection', t => {
	const select = renderElem(t, new Select([{ value: 'a', text: 'Alpha' }, { value: 'b', text: 'Beta' }]));
	const el = select.getElement();
	assert.strictEqual(select.getSelected(), 'a');
	assert.strictEqual(select.setSelected('b'), select);
	assert.strictEqual(el.value, 'b');
	el.value = 'a';
	select.setSelected('b');
	assert.strictEqual(select.getSelected(), 'b');
	select.unrender();
});

test('Select restores the live selection on remount and accepts a new pending value', t => {
	const select = new Select([
		{ value: 'a', text: 'Alpha' },
		{ value: 'b', text: 'Beta' },
		{ value: 'c', text: 'Gamma' }
	]);
	select.setSelected('b');
	renderElem(t, select);
	const parent = select.getElement().parentNode;
	assert.strictEqual(select.getSelected(), 'b');
	select.getElement().value = 'c';
	select.unrender();
	assert.strictEqual(select.getSelected(), null);
	assert.strictEqual(select.render(parent).value, 'c');
	select.unrender();
	select.setSelected('b');
	assert.strictEqual(select.render(parent).value, 'b');
	select.unrender();
});

test('Select.unrender removes the select and its option before rendering again', t => {
	const option = new Elem(n => n.elem('option'));
	const select = new Select([{ value: 'a', text: 'Alpha' }], { optionFactory: () => option });
	renderElem(t, select);
	const first = select.getElement();
	const parent = first.parentNode;
	assert.strictEqual(option.getElement().parentNode, first);

	select.unrender();
	assert.strictEqual(parent.childNodes.length, 0);
	assert.strictEqual(select.getElement(), null);
	assert.strictEqual(option.getElement(), null);

	const second = select.render(parent);
	assert.notStrictEqual(second, first);
	assert.strictEqual(parent.firstChild, second);
	assert.strictEqual(option.getElement().parentNode, second);
	select.unrender();
});
