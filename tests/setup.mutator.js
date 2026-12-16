// Minimal DOM shim for pure-Node mutation testing (avoids loading heavy jsdom / mermaid per worker)
const elementsById = new Map();
const bodyChildren = [];

class MockElement {
  constructor(tagName) {
    this.tagName = String(tagName || "").toUpperCase();
    this.id = "";
    this.value = "";
    this.style = {};
    this._attrs = new Map();
  }
  setAttribute(k, v) {
    this._attrs.set(k, String(v));
    if (k === "id") this.id = String(v);
  }
  getAttribute(k) {
    return this._attrs.has(k) ? this._attrs.get(k) : null;
  }
  click() {}
}

if (typeof globalThis.HTMLAnchorElement === "undefined") {
  globalThis.HTMLAnchorElement = MockElement;
}

if (typeof globalThis.document === "undefined") {
  globalThis.document = {
    createElement: (tag) => new MockElement(tag),
    getElementById: (id) => elementsById.get(id) || null,
    body: {
      appendChild(el) {
        bodyChildren.push(el);
        if (el && el.id) elementsById.set(el.id, el);
        return el;
      },
      removeChild(el) {
        const idx = bodyChildren.indexOf(el);
        if (idx !== -1) bodyChildren.splice(idx, 1);
        if (el && el.id && elementsById.get(el.id) === el) {
          elementsById.delete(el.id);
        }
        return el;
      },
    },
  };
}

if (typeof globalThis.navigator === "undefined") {
  Object.defineProperty(globalThis, "navigator", {
    value: { clipboard: { writeText: async () => {} } },
    writable: true,
    configurable: true,
  });
} else if (!globalThis.navigator.clipboard) {
  Object.defineProperty(globalThis.navigator, "clipboard", {
    value: { writeText: async () => {} },
    writable: true,
    configurable: true,
  });
}
