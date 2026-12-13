// Runs once when the plugin starts. `phoenix` is the whole API: see types/phoenix.d.ts.

const settings = phoenix.settings.define({
  greeting: { type: "text", title: "Greeting", default: "Hello from Rusty" },
  toast: { type: "switch", title: "Show a toast on connect", default: true },
});

// Needs the "gateway" permission (manifest.ts).
phoenix.on(phoenix.gateway.ready, (ready) => {
  // Read settings when needed: the user can change them at any time.
  phoenix.log.info(`${settings.greeting}, ${ready.user.username}`);
  if (settings.toast) phoenix.ui.toast(settings.greeting);
});

// Slash commands need no permission. ctx.reply shows text only to you.
phoenix.commands.register({
  name: "hello",
  description: "Shows the greeting only to you",
  execute: (_args, ctx) => {
    ctx.reply(settings.greeting);
  },
});

phoenix.onUnload(() => phoenix.log.info("hello-rusty stopped"));
