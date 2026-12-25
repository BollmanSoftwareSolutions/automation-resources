# React review guidance

**Applies to:** `*.jsx`, `*.tsx`, and the hooks, state, styles, and tests that support them, plus `package.json`

Before reviewing, check `package.json` for the React version, framework (such as Next.js or Vite), state and data libraries, and whether React Compiler is enabled. Do not suggest APIs the installed versions do not have.

## Validation commands

Use these only when the config, CI pipeline, and repository docs do not define the check. Prefer the scripts in `package.json`, and use the package manager that matches the lock file.

| Check | Command (npm) |
| --- | --- |
| Setup | `npm ci` |
| Build | `npm run build` |
| Tests | `npm test`, in single-run mode: `npx vitest run`, or `npx jest --ci` |
| Lint | `npm run lint` |
| Type check | `npx tsc --noEmit` (`npx tsc -b --noEmit` for project references, if the TypeScript version supports it) |
| Format | `npx prettier --check .` |
| Dependency audit | `npm audit` |

- Check that scripts do not include `--fix`, `--write`, or snapshot updates before running them.
- Only run tools the project has installed. Do not let `npx` download one.
- A Vite build does not check types, so run the type check separately.

## What to check

### Hooks and effects

- Hooks called conditionally, in loops, or after an early return. The `use` API is an exception and may be called conditionally.
- Missing dependencies, or a disabled `react-hooks` lint rule with no valid reason.
- Stale values captured by callbacks, timers, or subscriptions.
- Effects without cleanup for subscriptions, listeners, timers, or requests.
- Requests in effects where a slow earlier response can overwrite a newer one.
- Effects that only derive state from props or state, or that respond to a user event. Calculate during render, or use the event handler.
- Objects, arrays, or functions created during render and used as dependencies, which rerun the effect every time.

### State and rendering

- State or props mutated in place.
- Updates based on the previous state without the function form, such as `setCount(c => c + 1)`, when several can be batched or the value can be stale.
- State that duplicates props or other state and can get out of sync.
- Array indexes or random values used as keys in lists that can change.
- Components defined inside other components. They remount and lose state on every render.
- `count && <Item />`, which renders `0` when `count` is zero.
- Inputs that switch between controlled and uncontrolled, such as a `value` that starts as `undefined`.
- Side effects during render.

### Data and errors

- Missing loading, empty, and error states.
- Rejected promises in event handlers that are not handled. Error boundaries do not catch them.
- Forms that can be submitted twice while a request is pending.
- Query keys that leave out a variable the query uses, or mutations that do not refresh affected data.

### Security

- `dangerouslySetInnerHTML` with content that is not sanitized.
- User-controlled URLs in `href` or `src` without a check of the protocol, such as `javascript:`.
- Secrets in client code. Variables prefixed with `VITE_`, `NEXT_PUBLIC_`, or `REACT_APP_` are included in the bundle.
- Authorization enforced only in the UI.

### Server rendering, when used

- Output that differs between server and client: dates, random values, locale, or `window` read during render.
- `'use client'` placed higher in the tree than necessary.
- Sensitive or non-serializable values passed from Server Components to Client Components.
- Server Actions that do not check authentication, authorization, and input. Treat them as public endpoints.

### Accessibility

- Clickable `div` or `span` elements where a `button` or link belongs.
- Inputs without labels, icon buttons without accessible names, and images without suitable `alt` text.
- Dialogs and menus that do not manage focus or work with a keyboard.

### TypeScript

- `any`, type assertions, or `!` used to hide a real mismatch.
- API responses trusted as typed without validation where the source is not reliable.

### Performance

Raise these only when the effect is noticeable, such as in large lists or frequently updated components.

- Context values recreated on each render with many consumers.
- `useMemo`, `useCallback`, or `memo` that have no effect because another prop or dependency always changes. If React Compiler is enabled, do not ask for manual memoization.
- Large dependencies added to the main bundle.

### Tests

- Tests that check implementation details instead of what the user sees and does.
- Missing `await` on `userEvent` calls, `findBy` queries, or `waitFor`.
- Large snapshots used in place of specific assertions.
