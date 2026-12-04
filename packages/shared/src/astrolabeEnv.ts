/**
 * Run once per process tree before anything reads the environment: `ALMAGIST_X` sets `T3CODE_X`,
 * and an inherited T3 Code or Astrolabe home, port and host are dropped so Almagist never opens
 * their database or takes their port. Children keep the values their Almagist parent set.
 */
const PREFIX = "ALMAGIST_";
const APPLIED = "ALMAGIST_ENV_APPLIED";
const STATE_VARIABLES = [
  "T3CODE_HOME",
  "T3CODE_PORT",
  "T3CODE_HOST",
  "ASTROLABE_HOME",
  "ASTROLABE_PORT",
  "ASTROLABE_HOST",
] as const;

export function applyAstrolabeEnv(env: Record<string, string | undefined>): void {
  if (env[APPLIED] === "1") return;
  for (const name of STATE_VARIABLES) delete env[name];
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith(PREFIX) && value !== undefined) {
      env[`T3CODE_${key.slice(PREFIX.length)}`] = value;
    }
  }
  env[APPLIED] = "1";
}
