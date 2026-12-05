// Command-line flags shared by the scripts: `--name value` and `--switch`.

export const args = process.argv.slice(2);

/** The value after `--name`, or undefined. */
export const flag = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? undefined : args[at + 1];
};

export const has = (name: string): boolean => args.includes(`--${name}`);
