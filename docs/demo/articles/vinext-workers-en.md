I ran my Next.js app locally with vinext.
I got stuck when I moved it to Cloudflare Workers and had to change my Vite config.

## Running it locally

I tried vinext after Cloudflare announced it. It reimplements Next.js on top of Vite. One number caught my eye: Cloudflare reported bundles up to 57% smaller than with Next.js. That figure came from Cloudflare’s announcement; my experiment was about getting an app running.

I started with a default Next.js project:

```bash
bun create next-app@latest
```

In the project directory, I migrated the app to vinext and started the dev server:

```bash
bunx vinext init
bunx run dev:vinext
```

## The change I made for Workers

The local app was running. The part that tripped me up was the Workers deployment. Here is the `vite.config.ts` I used:

```ts
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
```

I set the Cloudflare plugin’s Vite environment to `rsc` and listed `ssr` under `childEnvironments`.

With that config in place, the deploy command is:

```bash
bunx vinext deploy
```

Once the deployment finishes, open the Workers URL. You should see the same page you saw locally.

## Code and references

- [My sample app](https://github.com/mashharuki/cloudflare-workers-sample/tree/main/vinext-sample)
- [My original Japanese post, including the local screenshot](https://zenn.dev/mashharuki/articles/cloudflare_worker-1)
- [Cloudflare’s vinext announcement](https://blog.cloudflare.com/ja-jp/vinext/)
- [vinext on GitHub](https://github.com/cloudflare/vinext)
- [Cloudflare developer docs](https://developers.cloudflare.com/), [Workers docs](https://developers.cloudflare.com/workers/), [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/), and [Hono docs](https://hono.dev/)
