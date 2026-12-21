// Tailwind drops a class it does not know without a warning, so an animation
// class whose package is not imported does nothing and nobody hears about it.
// Compiles the client's stylesheet the way the build does and checks that every
// enter and exit class in the source has a rule.
//
// Run from the repo root. Needs no build first.

import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createReport } from "./lib/report.mjs";

const client = join(dirname(fileURLToPath(import.meta.url)), "..", "client");
const fromClient = createRequire(join(client, "package.json"));
const tailwind = fromClient("@tailwindcss/postcss");
// The copy Tailwind's plugin was written against. The client does not declare
// one of its own.
const postcss = createRequire(fromClient.resolve("@tailwindcss/postcss"))(
  "postcss",
);

const ANIMATION_CLASS =
  /^(animate-(in|out)|(fade|zoom)-(in|out)(-.+)?|slide-(in-from|out-to)-.+)$/;

const sources = ["app", "components"].flatMap((dir) =>
  readdirSync(join(client, dir), { recursive: true })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => join(client, dir, name)),
);

const used = new Map();
for (const file of sources) {
  for (const token of readFileSync(file, "utf8").split(/[\s"'`]+/)) {
    const name = token.slice(token.lastIndexOf(":") + 1);
    if (ANIMATION_CLASS.test(name)) used.set(token, file);
  }
}

const stylesheet = join(client, "app", "globals.css");
const { css } = await postcss([tailwind({ base: client })]).process(
  readFileSync(stylesheet, "utf8"),
  { from: stylesheet },
);

const selectorFor = (token) => `.${token.replace(/[^\w-]/g, "\\$&")}`;
const silent = [...used.keys()].filter((t) => !css.includes(selectorFor(t)));

const report = createReport();
report.check("the source uses enter and exit classes", used.size > 0);
report.check(
  "every one of them has a rule in the compiled stylesheet",
  silent.length === 0,
  silent.length ? `no CSS for ${silent.join(", ")}` : "",
);
report.finish({
  passed: () => "\nEvery enter and exit class animates something.",
  failed: () =>
    "\nThese classes do nothing. Is the animation package still imported in client/app/globals.css?",
});
