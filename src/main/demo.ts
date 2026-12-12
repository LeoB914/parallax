/**
 * Builds a sample model in the running app through real pointer events.
 *
 * It doubles as an end-to-end test of the whole interaction chain: palette,
 * placing, containment in pools, attaching boundary events, automatically
 * chosen connection type, properties panel.
 *
 * Between steps it waits for one frame -- the UI does not process a state
 * change within the same call, and the next click needs the new state.
 *
 * Only called via PX_CAPTURE from capture.ts, never in the finished app.
 */
export const DEMO_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));
  const canvas = document.querySelector('.canvas');
  if (!canvas) return { errors: 'no canvas' };

  const steps = [];
  const counter = () => document.querySelector('.statusbar span')?.textContent;
  const errors = [];
  window.addEventListener('error', (e) => errors.push(String(e.message)));

  const box = () => canvas.getBoundingClientRect();
  const snap = (v) => Math.round(v / 10) * 10;
  let pid = 0;

  const fire = (type, wx, wy) => {
    const b = box();
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width / 2 + wx, clientY: b.top + b.height / 2 + wy
    }));
  };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };

  const pickTool = async (label) => {
    const item = [...document.querySelectorAll('.palette__item')]
      .find((b) => b.textContent.replace(/\u00AD/g, '').trim() === label);
    if (!item) throw new Error('Tool not found:' + label);
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0, isPrimary: true }));
    await tick();
  };

  /** Places an element; returns its rectangle in world coordinates. */
  const place = async (label, wx, wy, w, h) => {
    await pickTool(label);
    await click(wx, wy);
    steps.push('place' + label + ' -> ' + counter());
    return { x: snap(wx - w / 2), y: snap(wy - h / 2), w: w, h: h };
  };

  const connect = async (a, b) => {
    await click(a.x + a.w / 2, a.y + a.h / 2);
    const hx = a.x + a.w + 13, hy = a.y + a.h / 2;
    const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
    pid++;
    fire('pointerdown', hx, hy); await tick();
    fire('pointermove', (hx + tx) / 2, (hy + ty) / 2); await tick();
    fire('pointermove', tx, ty); await tick();
    fire('pointerup', tx, ty); await tick();
    steps.push('connect ->' + counter());
  };

  /** Finds a field of the properties panel by its label. */
  const field = (labelText) => [...document.querySelectorAll('.sidebar--right .field')]
    .find((f) => f.querySelector('.field__label')?.textContent.trim() === labelText)
    ?.querySelector('input, select');

  const setField = async (labelText, val) => {
    const el = field(labelText);
    if (!el) { steps.push('MISSING field:' + labelText); return false; }
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick();
    return true;
  };

  const nameIt = async (rect, text) => {
    await click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    await setField('Label', text);
  };

  // --- Two pools. They sit behind everything and contain the elements. ---
  const customer = await place('Pool', 0, -160, 600, 200);
  const supplier = await place('Pool', 0, 70, 600, 200);

  // Name each pool via an empty spot inside it
  await click(250, -240); await setField('Label', 'Customer');
  await click(250, -10);  await setField('Label', 'Supplier');

  // --- Customer flow ---
  const kStart = await place('Start', -200, -160, 36, 36);
  const kOrder = await place('User', -40, -160, 100, 80);
  const kEnd = await place('End', 160, -160, 36, 36);

  // --- Supplier flow ---
  const lStart = await place('Start', -200, 70, 36, 36);
  const lCheck = await place('Service', -40, 70, 100, 80);
  const lGate = await place('XOR', 110, 70, 50, 50);
  const lEnd = await place('End', 240, 70, 36, 36);

  // --- Boundary event: snaps to the bottom edge of the check task ---
  await pickTool('Boundary');
  await click(-60, 108);
  steps.push('boundary event attached ->' + counter());
  await setField('Event type', 'timer');
  const lBoundary = { x: -80, y: 92, w: 36, h: 36 };

  // --- Connections. The app picks the type itself. ---
  await connect(kStart, kOrder);
  await connect(kOrder, kEnd);
  await connect(lStart, lCheck);
  await connect(lCheck, lGate);
  await connect(lGate, lEnd);
  await connect(kOrder, lStart);   // across the pool boundary

  // --- Labels and event type ---
  await nameIt(kOrder, 'Place order');
  await nameIt(lCheck, 'Check order');
  await click(lStart.x + 18, lStart.y + 18);
  await setField('Event type', 'message');

  await click(0, 330);
  return { status: counter(), steps: steps, errors: errors };
})()`

/**
 * Second sample model: an event-driven process chain.
 *
 * Shows that another language really is just a pack -- built with exactly
 * the same interaction steps as the BPMN model.
 */
export const EPC_DEMO_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));

  // Close open tabs so the start screen shows the language choice.
  // Via the start screen rather than closing: a modified tab asks before
  // closing, and nobody answers that in an automated run.
  document.querySelector('.titlebar__home')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 900, button: 0 }));
  await tick(350);
  const card = [...document.querySelectorAll('.welcome__card')]
    .find((k) => k.textContent.trim().startsWith('EPC'));
  if (!card) return { errors: 'EPC not selectable' };
  card.querySelector('.welcome__card-main').click();
  await tick(450);

  const canvas = document.querySelector('.canvas');
  const box = () => canvas.getBoundingClientRect();
  const snap = (v) => Math.round(v / 10) * 10;
  let pid = 0;
  const steps = [];
  const counter = () => document.querySelector('.statusbar span')?.textContent;

  const fire = (type, wx, wy) => {
    const b = box();
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width / 2 + wx, clientY: b.top + b.height / 2 + wy
    }));
  };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };
  const pickTool = async (label) => {
    const item = [...document.querySelectorAll('.palette__item')].find((b) => b.textContent.replace(/\u00AD/g, '').trim() === label);
    if (!item) throw new Error('Tool not found:' + label);
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0, isPrimary: true }));
    await tick();
  };
  const place = async (label, wx, wy, w, h) => {
    await pickTool(label);
    await click(wx, wy);
    return { x: snap(wx - w / 2), y: snap(wy - h / 2), w: w, h: h };
  };
  const connect = async (a, b) => {
    await click(a.x + a.w / 2, a.y + a.h / 2);
    const hx = a.x + a.w + 13, hy = a.y + a.h / 2;
    const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
    pid++;
    fire('pointerdown', hx, hy); await tick();
    fire('pointermove', (hx + tx) / 2, (hy + ty) / 2); await tick();
    fire('pointermove', tx, ty); await tick();
    fire('pointerup', tx, ty); await tick();
    steps.push('connect ->' + counter());
  };
  const nameIt = async (rect, text) => {
    await click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const field = [...document.querySelectorAll('.sidebar--right .field')]
      .find((f) => f.querySelector('.field__label')?.textContent.trim() === 'Label')
      ?.querySelector('input');
    if (!field) return;
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
  };

  // Drawn top to bottom, as is usual for EPCs.
  const e1 = await place('Event', 0, -260, 140, 60);
  const f1 = await place('Function', 0, -140, 140, 60);
  const x  = await place('XOR', 0, -30, 42, 42);
  const e2 = await place('Event', -210, 70, 140, 60);
  const e3 = await place('Event', 210, 70, 140, 60);
  const f2 = await place('Function', -210, 180, 140, 60);
  const f3 = await place('Function', 210, 180, 140, 60);
  const e4 = await place('Event', -210, 290, 140, 60);
  const e5 = await place('Event', 210, 290, 140, 60);
  const org = await place('Organisation', 260, -140, 130, 46);

  await connect(e1, f1);
  await connect(f1, x);
  await connect(x, e2);
  await connect(x, e3);
  await connect(e2, f2);
  await connect(e3, f3);
  await connect(f2, e4);
  await connect(f3, e5);
  await connect(org, f1);

  await nameIt(e1, 'Order received');
  await nameIt(f1, 'Check order');
  await nameIt(e2, 'Order correct');
  await nameIt(e3, 'Order faulty');
  await nameIt(f2, 'Approve order');
  await nameIt(f3, 'Notify customer');
  await nameIt(e4, 'Order approved');
  await nameIt(e5, 'Customer notified');
  await nameIt(org, 'Sales');

  await click(0, 420);
  return { status: counter(), steps: steps };
})()`


/**
 * Third sample model: a Petri net with a limited number of workers.
 *
 * Two open orders but only one worker -- the net enforces that only one is
 * in progress at a time. Guarantees like this can not only be drawn here
 * but played through.
 */
export const PETRI_DEMO_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));

  // Via the start screen rather than closing: a modified tab asks before
  // closing, and nobody answers that in an automated run.
  document.querySelector('.titlebar__home')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 900, button: 0 }));
  await tick(350);
  const card = [...document.querySelectorAll('.welcome__card')]
    .find((k) => k.textContent.trim().startsWith('Petri'));
  if (!card) return { errors: 'Petri net not selectable' };
  card.querySelector('.welcome__card-main').click();
  await tick(450);

  const canvas = document.querySelector('.canvas');
  const box = () => canvas.getBoundingClientRect();
  const snap = (v) => Math.round(v / 10) * 10;
  let pid = 0;
  const counter = () => document.querySelector('.statusbar span')?.textContent;

  const fire = (type, wx, wy) => {
    const b = box();
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width / 2 + wx, clientY: b.top + b.height / 2 + wy
    }));
  };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };
  const pickTool = async (label) => {
    const item = [...document.querySelectorAll('.palette__item')].find((b) => b.textContent.replace(/\u00AD/g, '').trim() === label);
    if (!item) throw new Error('Tool not found:' + label);
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0, isPrimary: true }));
    await tick();
  };
  const place = async (label, wx, wy, w, h) => {
    await pickTool(label);
    await click(wx, wy);
    return { x: snap(wx - w / 2), y: snap(wy - h / 2), w: w, h: h };
  };
  const connect = async (a, b) => {
    await click(a.x + a.w / 2, a.y + a.h / 2);
    const hx = a.x + a.w + 13, hy = a.y + a.h / 2;
    const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
    pid++;
    fire('pointerdown', hx, hy); await tick();
    fire('pointermove', (hx + tx) / 2, (hy + ty) / 2); await tick();
    fire('pointermove', tx, ty); await tick();
    fire('pointerup', tx, ty); await tick();
  };
  const field = (labelText) => [...document.querySelectorAll('.sidebar--right .field')]
    .find((f) => f.querySelector('.field__label')?.textContent.trim().startsWith(labelText))
    ?.querySelector('input, select');
  const setField = async (labelText, val) => {
    const el = field(labelText);
    if (!el) return false;
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, String(val));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    return true;
  };
  const setUp = async (rect, name, tokens) => {
    await click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    await setField('Label', name);
    if (tokens !== undefined) await setField('Tokens', tokens);
  };

  const job  = await place('Place',     -330, -70, 48, 48);
  const free     = await place('Place',     -330,  80, 48, 48);
  const begin = await place('Transition', -180,   0, 48, 48);
  const inProgress = await place('Place',      -30,   0, 48, 48);
  const finished   = await place('Transition',  120,   0, 48, 48);
  const done = await place('Place',      270,   0, 48, 48);

  await connect(job, begin);
  await connect(free, begin);
  await connect(begin, inProgress);
  await connect(inProgress, finished);
  await connect(finished, done);
  await connect(finished, free);

  await setUp(job, 'Job open', 2);
  await setUp(free, 'Worker free', 1);
  await setUp(begin, 'Start work');
  await setUp(inProgress, 'In progress', 0);
  await setUp(finished, 'Finish work');
  await setUp(done, 'Done', 0);

  await click(0, 300);
  return { status: counter() };
})()`

/** Starts the simulation and fires once -- for the screenshot. */
export const PETRI_RUN_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 250));
  const btn = [...document.querySelectorAll('.statusbar__button')]
    .find((b) => b.textContent.trim() === 'Start simulation');
  if (!btn) return { errors: 'simulation cannot start' };
  btn.click();
  await tick(400);
  const before = document.querySelector('.simbar__text')?.textContent;
  [...document.querySelectorAll('.simbar__button')].find((b) => b.textContent.trim() === 'Step')?.click();
  await tick(400);
  return { before: before, after: document.querySelector('.simbar__text')?.textContent };
})()`


/**
 * Fourth sample model: an entity-relationship model.
 *
 * Department 1:n employee, with key, multivalued and relationship
 * attributes -- enough for the SQL export to have something to decide.
 */
export const ERM_DEMO_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));

  // Via the start screen rather than closing: a modified tab asks before
  // closing, and nobody answers that in an automated run.
  document.querySelector('.titlebar__home')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 900, button: 0 }));
  await tick(350);
  const card = [...document.querySelectorAll('.welcome__card')]
    .find((k) => k.textContent.trim().startsWith('ERM'));
  if (!card) return { errors: 'ERM not selectable' };
  card.querySelector('.welcome__card-main').click();
  await tick(450);

  const canvas = document.querySelector('.canvas');
  const box = () => canvas.getBoundingClientRect();
  const snap = (v) => Math.round(v / 10) * 10;
  let pid = 0;
  const counter = () => document.querySelector('.statusbar span')?.textContent;

  const fire = (type, wx, wy) => {
    const b = box();
    canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width / 2 + wx, clientY: b.top + b.height / 2 + wy
    }));
  };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };
  const pickTool = async (label) => {
    const item = [...document.querySelectorAll('.palette__item')].find((b) => b.textContent.replace(/\u00AD/g, '').trim() === label);
    if (!item) throw new Error('Tool not found:' + label);
    item.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0, isPrimary: true }));
    await tick();
  };
  const place = async (label, wx, wy, w, h) => {
    await pickTool(label);
    await click(wx, wy);
    return { x: snap(wx - w / 2), y: snap(wy - h / 2), w: w, h: h };
  };
  const connect = async (a, b) => {
    await click(a.x + a.w / 2, a.y + a.h / 2);
    const hx = a.x + a.w + 13, hy = a.y + a.h / 2;
    const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
    pid++;
    fire('pointerdown', hx, hy); await tick();
    fire('pointermove', (hx + tx) / 2, (hy + ty) / 2); await tick();
    fire('pointermove', tx, ty); await tick();
    fire('pointerup', tx, ty); await tick();
  };
  const field = (prefix) => [...document.querySelectorAll('.sidebar--right .field')]
    .find((f) => f.querySelector('.field__label')?.textContent.trim().startsWith(prefix))
    ?.querySelector('input, select');
  const setField = async (prefix, val) => {
    const el = field(prefix);
    if (!el) return false;
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(val));
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick();
    return true;
  };
  const nameIt = async (rect, name) => {
    await click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    await setField('Label', name);
  };
  const toggle = async (labelText, on) => {
    const label = [...document.querySelectorAll('.sidebar--right .toggle')]
      .find((l) => l.textContent.trim() === labelText);
    const frame = label?.querySelector('input');
    if (frame && frame.checked !== on) { frame.click(); await tick(); }
  };

  const department   = await place('Entity',   -330,    0, 152, 62);
  const relationship   = await place('Relationship',  -70,    0, 134, 78);
  const employee = await place('Entity',    190,    0, 152, 62);
  const aNo         = await place('Attribute',  -440, -140, 124, 46);
  const aName       = await place('Attribute',  -250, -140, 124, 46);
  const mNo         = await place('Attribute',   110, -140, 124, 46);
  const mPhone        = await place('Attribute',   300, -140, 124, 46);
  const since        = await place('Attribute',   -70,  160, 124, 46);

  await connect(department, relationship);
  await connect(relationship, employee);
  await connect(department, aNo);
  await connect(department, aName);
  await connect(employee, mNo);
  await connect(employee, mPhone);
  await connect(relationship, since);

  await nameIt(department, 'Department');
  await nameIt(relationship, 'employs');
  await nameIt(employee, 'Employee');

  await nameIt(aNo, 'DeptNo');
  await toggle('Key attribute', true);
  await setField('Data type', 'INTEGER');

  await nameIt(aName, 'Title');
  await nameIt(mNo, 'EmployeeNo');
  await toggle('Key attribute', true);
  await setField('Data type', 'INTEGER');

  await nameIt(mPhone, 'Phone');
  await toggle('Multivalued', true);

  await nameIt(since, 'since');
  await setField('Data type', 'DATE');

  // Cardinalities: a department takes part in many relationships,
  // an employee in exactly one.
  await click(-199, 0);
  const edgeA = field('Minimum') !== undefined;
  await setField('Maximum', 'n');
  await click(52, 0);
  await setField('Minimum', '1');
  await setField('Maximum', '1');

  await click(0, 300);
  return { status: counter(), edgeFound: edgeA };
})()`

/** Switches the notation -- the same model, read differently. */
export const ERM_NOTATION_SCRIPT = (notation: 'chen' | 'minmax' | 'crowsfoot'): string => `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 250));
  const selection = [...document.querySelectorAll('.sidebar--right select')]
    .find((s) => [...s.options].some((o) => o.value === 'crowsfoot'));
  if (!selection) return { errors: 'notation field not found' };
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(selection, '${notation}');
  selection.dispatchEvent(new Event('change', { bubbles: true }));
  await tick(400);
  return { notation: selection.value };
})()`


/** Fifth sample model: a UML class diagram with inheritance. */
export const UML_DEMO_SCRIPT = `(async () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));
  // Via the start screen rather than closing: a modified tab asks before
  // closing, and nobody answers that in an automated run.
  document.querySelector('.titlebar__home')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 900, button: 0 }));
  await tick(350);
  const card = [...document.querySelectorAll('.welcome__card')].find((c) => c.textContent.trim().startsWith('UML'));
  if (!card) return { errors: 'UML not selectable' };
  card.querySelector('.welcome__card-main').click();
  await tick(450);

  const canvas = document.querySelector('.canvas');
  const box = () => canvas.getBoundingClientRect();
  const snap = (v) => Math.round(v / 10) * 10;
  let pid = 0;
  const fire = (t, wx, wy) => { const b = box();
    canvas.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width/2 + wx, clientY: b.top + b.height/2 + wy })); };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };
  const pick = async (l) => { const it = [...document.querySelectorAll('.palette__item')].find((n) => n.textContent.trim() === l);
    if (!it) throw new Error('tool missing:' + l);
    it.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0 })); await tick(); };
  // The connect handle of the selected element, in the same coordinates
  // 'fire' measures in. Read from the UI instead of computed: class boxes
  // grow as attributes are entered, so a remembered height would be wrong
  // afterwards.
  const handle = () => {
    const circle = document.querySelector('.canvas__connect circle');
    if (!circle) return null;
    const r = circle.getBoundingClientRect(); const b = box();
    return { x: r.left + r.width/2 - (b.left + b.width/2), y: r.top + r.height/2 - (b.top + b.height/2) };
  };
  const place = async (l, wx, wy, w, h) => { await pick(l); await click(wx, wy);
    return { x: snap(wx - w/2), y: snap(wy - h/2), w, h }; };
  /** Selects an element and returns its connect handle. */
  const choose = async (r) => {
    await click(r.x + r.w/2, r.y + 20);
    const g = handle();
    if (!g) throw new Error('no connect handle');
    return g;
  };
  /** Centre of the element: vertically the handle, horizontally half a width before it. */
  const mid = (r, g) => ({ x: g.x - 13 - r.w/2, y: g.y });
  const connect = async (a, b) => {
    // Measure both before the gesture -- a click in the middle would cancel it.
    const target = mid(b, await choose(b));
    const ga = await choose(a);
    pid++; fire('pointerdown', ga.x, ga.y); await tick();
    fire('pointermove', target.x, target.y); await tick();
    fire('pointerup', target.x, target.y); await tick();
  };
  const field = (prefix) => [...document.querySelectorAll('.sidebar--right .field')]
    .find((f) => f.querySelector('.field__label')?.textContent.trim().startsWith(prefix))
    ?.querySelector('input, select, textarea');
  const setValue = async (prefix, val) => {
    const el = field(prefix); if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick(120); return true;
  };
  const toggle = async (text, on) => {
    const l = [...document.querySelectorAll('.sidebar--right .toggle')].find((x) => x.textContent.trim() === text);
    const k = l?.querySelector('input');
    if (k && k.checked !== on) { k.click(); await tick(); }
  };

  const vehicle = await place('Class', -320, 0, 190, 100);
  await setValue('Label', 'Vehicle');
  await toggle('Abstract', true);
  await setValue('Attribute', '- plate: String\\n- year: int');
  await setValue('Operations', '+ start(): void\\n+ stop(): void');

  const car = await place('Class', 0, -150, 190, 100);
  await setValue('Label', 'Car');
  await setValue('Attribute', '- seats: int');

  const truck = await place('Class', 0, 150, 190, 100);
  await setValue('Label', 'Truck');
  await setValue('Attribute', '- payload: double');

  const maintainable = await place('Interface', 330, 0, 190, 100);
  await setValue('Label', 'Maintainable');
  await setValue('Operations', '+ service(): void');

  // Inheritance: connect and set the type in the properties panel. The
  // freshly drawn edge is already selected -- clicking it again would mean
  // guessing where it is.
  await connect(car, vehicle);
  await setValue('Relationship type', 'uml:Generalization');
  await connect(truck, vehicle);
  await setValue('Relationship type', 'uml:Generalization');

  // Class to interface becomes a realisation on its own.
  await connect(vehicle, maintainable);

  await click(0, 330);
  return { status: document.querySelector('.statusbar span')?.textContent };
})()`

/** Transforms the open EPC into a Petri net (via the menu command). */
export const TRANSFORM_CHECK_SCRIPT = `(() => ({
  tabs: [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim().replace(/×.*$/, '')),
  language: document.querySelector('.sidebar--right .field__static')?.textContent,
  stock: document.querySelector('.statusbar span')?.textContent
}))()`


/**
 * Shared preamble of the UML runs: go to the requested diagram type via
 * the start screen and provide the usual pointer helpers.
 */
const UML_HEAD = (kind: string) => `
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 35));
  document.querySelector('.titlebar__home')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 900, button: 0 }));
  await tick(350);
  const card = [...document.querySelectorAll('.welcome__card')].find((c) => c.textContent.trim().startsWith('UML'));
  if (!card) return { errors: 'UML not selectable' };
  const chip = [...card.querySelectorAll('.welcome__variant')].find((b) => b.textContent.trim() === '${kind}');
  if (!chip) return { errors: 'diagram type not selectable: ${kind}' };
  chip.click();
  await tick(500);

  const canvas = document.querySelector('.canvas');
  if (!canvas) return { errors: 'no canvas' };
  const box = () => canvas.getBoundingClientRect();
  let pid = 0;
  const fire = (t, wx, wy) => { const b = box();
    canvas.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: pid, pointerType: 'mouse',
      isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1,
      clientX: b.left + b.width/2 + wx, clientY: b.top + b.height/2 + wy })); };
  const click = async (x, y) => { pid++; fire('pointerdown', x, y); await tick(); fire('pointerup', x, y); await tick(); };
  const pick = async (l) => { const it = [...document.querySelectorAll('.palette__item')].find((n) => n.textContent.trim() === l);
    if (!it) throw new Error('tool missing:' + l);
    it.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: ++pid, button: 0 })); await tick(); };

  // The connect handle of the selected element, in the same coordinates
  // 'fire' measures in. Reading it from the UI instead of computing it keeps
  // the runs independent of grid and zoom.
  const handle = () => {
    const circle = document.querySelector('.canvas__connect circle');
    if (!circle) return null;
    const r = circle.getBoundingClientRect(); const b = box();
    return { x: r.left + r.width/2 - (b.left + b.width/2), y: r.top + r.height/2 - (b.top + b.height/2) };
  };

  /** Places an element and reads its actual position back from the handle. */
  const place = async (l, wx, wy, w, h) => {
    await pick(l); await click(wx, wy);
    const g = handle();
    if (!g) throw new Error('not set:' + l);
    return { x: g.x - 13 - w, y: g.y - h/2, w, h };
  };
  const field = (prefix) => [...document.querySelectorAll('.sidebar--right .field')]
    .find((f) => f.querySelector('.field__label')?.textContent.trim().startsWith(prefix))
    ?.querySelector('input, select, textarea');
  const setValue = async (prefix, val) => {
    const el = field(prefix); if (!el) return false;
    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
      : el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick(120); return true;
  };
  const findings = () => [...document.querySelectorAll('.problems__item')]
    .map((b) => b.dataset.severity + ': ' + b.querySelector('.problems__text').textContent);
`

/**
 * Sixth sample model: a sequence diagram.
 *
 * This checks something no other language demands -- that a message lies
 * exactly at the height where it was released.
 */
export const UML_SEQUENCE_DEMO_SCRIPT = `(async () => {
${UML_HEAD('Sequence')}
  // Messages are placed at the height where you release.
  const msg = async (a, b, y, name, diagramKind) => {
    // Select the lifeline first -- the connect handle sits centred on its
    // right edge. Release at the desired height: it becomes the time of the
    // message.
    await click(a.x + a.w/2, a.y + 20);
    const g = handle();
    if (!g) throw new Error('no connect handle for' + name);
    pid++;
    fire('pointerdown', g.x, g.y); await tick();
    fire('pointermove', (a.x + b.x) / 2, y); await tick();
    // The last move has to end over the target: releasing itself no longer
    // moves the pointer.
    fire('pointermove', b.x + b.w/2, y); await tick();
    fire('pointerup', b.x + b.w/2, y); await tick(150);
    if (diagramKind) await setValue('Relationship type', diagramKind);
    await setValue('Message', name);
  };

  const customer = await place('Lifeline', -320, 0, 150, 420);
  await setValue('Label', 'customer: Customer');
  const till = await place('Lifeline', 0, 0, 150, 420);
  await setValue('Label', 'till: Till');
  const account = await place('Lifeline', 320, 0, 150, 420);
  await setValue('Label', 'account: Account');

  await msg(customer, till, -140, 'pay(amount)', null);
  await msg(till, account, -80, 'debit(amount)', null);
  await msg(account, account, -20, 'checkFunds()', null);
  await msg(account, till, 60, 'confirmation', 'uml:Reply');
  await msg(till, customer, 120, 'receipt', 'uml:Reply');

  await click(0, 340);
  return {
    status: document.querySelector('.statusbar span')?.textContent,
    findings: findings()
  };
})()`

/** Seventh sample model: a state diagram of an order. */
export const UML_STATE_DEMO_SCRIPT = `(async () => {
${UML_HEAD('State')}
  const connect = async (a, b) => {
    await click(a.x + a.w/2, a.y + a.h/2);
    const g = handle();
    if (!g) throw new Error('no connect handle');
    pid++; fire('pointerdown', g.x, g.y); await tick();
    fire('pointermove', (a.x + b.x) / 2, (a.y + b.y) / 2); await tick();
    fire('pointermove', b.x + b.w/2, b.y + b.h/2); await tick();
    fire('pointerup', b.x + b.w/2, b.y + b.h/2); await tick(120);
  };

  const start = await place('Start', -370, -170, 26, 26);
  const openState = await place('State', -230, -170, 170, 70);
  await setValue('Label', 'Open');
  await setValue('Behaviours', 'entry / reserve goods\\ndo / await payment');

  // There is deliberately room between the two: a transition's label sits
  // centred on it and needs that room.
  const paid = await place('State', 250, -170, 170, 70);
  await setValue('Label', 'Paid');

  const shipped = await place('State', 250, 30, 170, 70);
  await setValue('Label', 'Shipped');

  const cancelled = await place('State', -230, 30, 170, 70);
  await setValue('Label', 'Cancelled');

  const endNode = await place('End', 10, 210, 30, 30);

  await connect(start, openState);
  await connect(openState, paid);
  await setValue('Trigger', 'paymentReceived');
  await setValue('Guard', 'amount >= total');
  await connect(paid, shipped);
  await setValue('Trigger', 'packed');
  await setValue('Effect', 'sendTracking()');
  await connect(openState, cancelled);
  await setValue('Trigger', 'cancelled');
  await connect(shipped, endNode);
  await connect(cancelled, endNode);

  await click(0, 340);
  return {
    status: document.querySelector('.statusbar span')?.textContent,
    findings: findings()
  };
})()`
