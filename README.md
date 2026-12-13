# Rusty plugin template

A starting point for [Rusty](https://github.com/Rusty-Discord/Rusty) script plugins: TypeScript plugins that run inside Phoenix, Discord's native client, on Android and iOS (and Desktop Phoenix).

One repository holds any number of plugins, one folder each under `plugins/`. Every push to `main` builds them and publishes a release, so anyone can add your repository in Rusty by typing `you/your-repo`.

## Use it

1. Press **Use this template** on GitHub (or `gh repo create my-plugins --template Rusty-Discord/rusty-plugin-template --public --clone`).
2. Install Node.js 20.11 or newer, then:

   ```sh
   npm install
   npm run check      # type-check against types/phoenix.d.ts
   npm run build      # dist/<name>.js and dist/index.json
   ```

3. Put `dist/hello-rusty.js` on your phone and install it with **Settings > Rusty > Plugins**, the gear (**Advanced**) > **Install from file**. Its log lines are in **Settings > Rusty > Console**.

## Layout

```text
plugins/
  hello-rusty/
    manifest.ts        description, version, author, permissions
    src/index.ts       the plugin, run once when it starts
types/
  phoenix.d.ts         the `phoenix` API, copied from Rusty's crates/runtime/phoenix.d.ts
  manifest-extra.d.ts  `contributors`, which the build lists in the index
build.mjs              bundles with esbuild, writes the `// @` manifest lines, runs Rusty's scanner, writes the index
.github/workflows/     CI: check, build, publish the `plugins` release with external.json
```

To add a plugin, copy `plugins/hello-rusty` to `plugins/<your-name>` (letters, digits, `-` and `_`) and edit both files. `.tsx` entries work too, with JSX compiled to `phoenix.ui.h` for [React-style pages](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/pages.md#react-style-pages).

## Fast reload on Android

1. **Settings > Rusty > Developer Mode** on (it opens a debug shell on the phone's `127.0.0.1:4242`; turn it off when you're done).
2. `adb forward tcp:4242 tcp:4242`
3. `npm run reload hello-rusty` after each change, and `npm run logs` for the console.

## Publish

- Your own repository: push to `main`. The workflow publishes the `plugins` release with every bundle and `external.json`. Users add `you/your-repo` under **Advanced > Add repository** and install from **Browse**.
- For everyone: open a pull request adding your plugin folder to [rusty-community-plugins](https://github.com/Rusty-Discord/rusty-community-plugins).

Raise `version` in `manifest.ts` with every release: Rusty compares versions to offer updates.

## Documentation

- [Getting started](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/getting-started.md)
- [API reference](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/api-reference.md)
- [Manifest and permissions](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/manifest.md)
- [Porting from Valenced](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/porting-with-ai.md) and [Step by step for AI models](https://github.com/Rusty-Discord/Rusty/blob/main/docs/plugins/ai-step-by-step.md)

## Rules

No self-bots, no token or password handling, no hidden or minified source, and only the permissions the plugin uses. The build runs the same scanner Rusty runs on install and fails on anything it would block.

## Keeping the types current

`types/phoenix.d.ts` is a copy. When Rusty adds API, copy the new `crates/runtime/phoenix.d.ts` over it.
