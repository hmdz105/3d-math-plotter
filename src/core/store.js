/* =========================================================================
1. EVENT BUS & STATE STORE
========================================================================= */
export class EventBus {
constructor() {
this.listeners = new Map();
}
on(event, fn) {
if (!this.listeners.has(event)) this.listeners.set(event, new Set());
this.listeners.get(event).add(fn);
return () => this.listeners.get(event)?.delete(fn);
}
emit(event, payload) {
const set = this.listeners.get(event);
if (!set) return;
for (const fn of set) fn(payload);
}
}

export class StateStore {
constructor(bus, initial) {
this.bus = bus;
this.state = { ...initial };
}
get(key) {
return this.state[key];
}
set(patch) {
const changed = [];
for (const [k, v] of Object.entries(patch)) {
if (this.state[k] !== v) {
this.state[k] = v;
changed.push(k);
}
}
if (changed.length > 0) {
this.bus.emit('state:change', { changed, state: this.state });
for (const k of changed) {
this.bus.emit(`state:${k}`, this.state[k]);
}
}
}
}
