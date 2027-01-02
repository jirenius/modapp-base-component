import RootElem from './RootElem.js';
import Txt from './Txt.js';
import { obj } from 'modapp-utils';

/**
 * A select component
 */
class Select extends RootElem {

	/**
	 * Creates an instance of Select
	 * @param {object} options An array of objects to use as options in the select.
	 * @param {object} [opt] Optional parameters.
	 * @param {string} [opt.value] Initial selection. Omit to keep the browser's default selection.
	 * @param {string} [opt.className] Class name.
	 * @param {object} [opt.attributes] Key/value attributes object.
	 * @param {object} [opt.events] Key/value events object, where the key is the event name, and value is the callback.
	 * @param {function} [opt.optionFactory] A function that builds an option from an object.
	 */
	constructor(options, opt) {
		opt = obj.copy(opt, {
			value: { type: '?string' },
			className: { type: '?string' },
			attributes: { type: '?object' },
			events: { type: '?object' },
			optionFactory: {
				type: 'function', default: m => {
					return new Txt(m.text, {
						tagName: 'option',
						attributes: {
							value: m.value
						}
					});
				}
			}
		});

		let optionElements = [];

		for (let i of options) {
			optionElements.push({ component: opt.optionFactory(i) });
		}

		super('select', opt, optionElements);

		this.value = opt.value || '';
		this._hasValue = opt.value !== null;
	}

	/**
	 * Sets the selected option
	 * @param {string} value The value of the option to set as selected
	 * @returns {this}
	 */
	setSelected(value) {
		this.value = value;
		this._hasValue = value !== undefined;
		let el = super.getElement();
		if (el) {
			el.value = value;
		}
		return this;
	}

	getSelected() {
		let el = super.getElement();
		if (!el) {
			return null;
		}

		return el.value;
	}

	render(parent) {
		let el = super.render(parent);
		// The browser can only match a value once the options exist.
		if (this._hasValue) {
			el.value = this.value;
		}
		return el;
	}

	unrender() {
		let el = super.getElement();
		// Keep the user's choice. An unmatched value also reads as an empty string.
		if (el && this._hasValue && el.selectedIndex !== -1) {
			this.value = el.value;
		}
		super.unrender();
	}
}

export default Select;
