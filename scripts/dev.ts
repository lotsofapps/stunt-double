// Runs the service in watch mode and the buyer page Vite dev server together.
// The service needs a buyer build for its static route, so build once first.
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const bun = process.execPath;

function run(args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(bun, args, { cwd: root, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

await run(["run", "build"]);

const children: ChildProcess[] = [
  spawn(bun, ["run", "--filter", "@stunt-double/service", "dev"], { cwd: root, stdio: "inherit" }),
  spawn(bun, ["run", "--filter", "@stunt-double/buyer", "dev"], { cwd: root, stdio: "inherit" }),
];

function shutdown(signal: NodeJS.Signals): void {
  for (const child of children) child.kill(signal);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

await Promise.race(
  children.map(
    (child) =>
      new Promise<void>((resolve) => {
        child.on("exit", () => resolve());
      }),
  ),
);
shutdown("SIGTERM");
