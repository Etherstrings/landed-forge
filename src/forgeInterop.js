// The Forge bundler treats this package as strict ESM ("type": "module"), so a default import of a
// CommonJS package (@forge/api, @forge/resolver) yields module.exports instead of exports.default.
// Pick the real export explicitly so the same code works on Forge and against the ESM test fakes.
import * as resolverModule from '@forge/resolver';
import * as apiModule from '@forge/api';

const pick = (m, ok) => [m, m.default, m.default?.default].find((x) => x && ok(x));

export const Resolver = pick(resolverModule, (x) => typeof x === 'function');
export const api = pick(apiModule, (x) => typeof x.asUser === 'function');
