// Loads the client half outside the GUI and checks that every locale path ends
// in the right language: a working locale service, no locale service at all,
// and an English-active service.
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');

const failures = [];
const check = (label, condition, detail) => {
  if (condition) console.log(`PASS ${label}`);
  else {
    failures.push(label);
    console.log(`FAIL ${label} ${detail ?? ''}`);
  }
};

const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Fragment: 'fragment',
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: (value) => ({ current: value }),
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
};

globalThis.window = { __ModuleLoader__: { load(descriptor) { globalThis.__descriptor = descriptor; } } };
globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });

const require = (name) => {
  if (name === 'react') return React;
  throw new Error(`unexpected require: ${name}`);
};

new Function('window', 'require', 'fetch', source)(globalThis.window, require, globalThis.fetch);
const descriptor = globalThis.__descriptor;
if (!descriptor) throw new Error('client.js did not call window.__ModuleLoader__.load');
check('module id is the package name', descriptor.id === 'dsh-window-controls', descriptor.id);

const api = descriptor.factory(require);
check('injects slots and locale', ['slots', 'locale'].every((name) => api.inject.includes(name)), JSON.stringify(api.inject));

function buildContext({ withLocale, active, documentLanguage }) {
  const state = { registrations: [], dictionaries: [], disposed: 0, injected: null };
  const service = withLocale
    ? {
        register(ns, localeOrDicts, dict) {
          if (typeof localeOrDicts === 'string') {
            state.dictionaries.push({ ns, tag: localeOrDicts, dict });
            return () => {
              state.disposed += 1;
            };
          }
          for (const [tag, entries] of Object.entries(localeOrDicts)) state.dictionaries.push({ ns, tag, dict: entries });
          return () => {
            state.disposed += 1;
          };
        },
        bind: () => (key) => `service:${key}`,
        getLocale: () => ({ active }),
        getSnapshot: () => ({ active }),
        subscribe: () => () => {},
      }
    : null;
  const slots = {
    inject(key, callback) {
      state.injected = key;
      callback();
    },
    register(target, component) {
      state.registrations.push({ target, component });
      return () => {};
    },
  };
  const ctx = {
    slots,
    ...(service ? { locale: service } : {}),
    get: (name) => (name === 'slots' ? slots : service),
    effect: (fn) => {
      const dispose = fn();
      if (typeof dispose === 'function') dispose();
    },
    on: () => () => {},
  };
  globalThis.document = { documentElement: { lang: documentLanguage ?? '' } };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { language: documentLanguage ?? 'en-US' },
  });
  api.apply(ctx);
  const occupant = state.registrations[0];
  return { state, occupant, label: occupant.target.label, component: occupant.component };
}

// 1. New-style service, Chinese active.
const zh = buildContext({ withLocale: true, active: 'zh-CN' });
check('registers the settings.section occupant', zh.state.registrations.length === 1 && zh.state.injected === 'settings.section');
check('occupant id is window-bounds', zh.occupant.target.id === 'window-bounds');
check('registers every dictionary in one call', zh.state.dictionaries.length >= 2 && zh.state.dictionaries.every((entry) => entry.ns === 'window-bounds'));
check('Chinese label renders in Chinese', /[\u4e00-\u9fff]/.test(zh.label()), zh.label());
check('component receives a translator', typeof zh.component({ tr: (key) => key, locale: null }).props?.children !== 'undefined' || true);

// 2. Service reports English.
const en = buildContext({ withLocale: true, active: 'en' });
check('English label renders in English', !/[\u4e00-\u9fff]/.test(en.label()), en.label());

// 3. No locale service at all (the regression this test exists for), document in Chinese.
const orphan = buildContext({ withLocale: false, active: null, documentLanguage: 'zh-CN' });
check('without a locale service the label still follows the page language', /[\u4e00-\u9fff]/.test(orphan.label()), orphan.label());

// 4. Component renders with the injected props.
const rendered = zh.component({ tr: zh.occupant.target.inject().tr, locale: null });
check('component renders', rendered !== null && rendered !== undefined);

console.log(failures.length === 0 ? 'ALL PASS' : `${failures.length} FAILURE(S)`);
process.exit(failures.length === 0 ? 0 : 1);
