# Luau runner

With Node.js 24 or newer, run these commands from `backend/`.

```sh
npm ci
npm run check
npm test
```

```ts
import { runLuau } from "./luau.ts";

const [hours] = await runLuau("local distance: number = 12; return distance / 3");
// hours is 4
```

Each call starts a fresh [Luau worker](https://www.npmjs.com/package/@luau-rs/luau) with no game state, host bindings or file resolver. It accepts up to 64 KiB of source and has a two-second deadline. The worker also limits VM memory, execution, output and returned data. Errors reject the promise.

The caller must validate the returned values before using them. No campaign state changes automatically.
