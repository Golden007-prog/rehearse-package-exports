# Rehearse Package Exports

Catch the release where `import` still works on paper, but the CommonJS file or CLI vanished from the package. This agent skill checks a short list of actual consumer operations against two sets of npm pack inventory data. Everything runs locally with Node 22 or later and its standard library.

## Install for your coding agents

With Git and Node.js 22.20 or later, install this skill for your user account across projects.

```sh
npx --yes skills@1.10.1 add Golden007-prog/rehearse-package-exports --skill rehearse-package-exports -g -a codex claude-code antigravity gemini-cli cursor --copy
```

Use `$rehearse-package-exports` in Codex or `/rehearse-package-exports` in Claude Code and Antigravity CLI. You can also describe the task in a new session. Omit `-g` for a project-only install. Local user installs apply to that machine. [Browse the ten skills and setup guide](https://golden007-prog.github.io/one-fact-flip/toolbox/skills/).

## Try a release rehearsal

From this repository root, run the bundled synthetic example.

```sh
node skills/rehearse-package-exports/scripts/compare.mjs --before-manifest skills/rehearse-package-exports/examples/before.package.json --before-pack skills/rehearse-package-exports/examples/before.pack.json --after-manifest skills/rehearse-package-exports/examples/after.package.json --after-pack skills/rehearse-package-exports/examples/after.pack.json --contract skills/rehearse-package-exports/examples/consumer.json
```

The previous package contains a working inventory entry for each of five declared operations. The candidate keeps the ESM root and type declaration, redirects the format subpath to another packed entry, and drops the files for the CommonJS root and the `ledger` command. The demo intentionally exits with status 1. Add `--json` for a machine-readable report.

## Check your package

1. Obtain the old and new package.json and the corresponding single-package JSON inventories. For prebuilt local staging directories, `npm pack --dry-run --json --ignore-scripts` captures the files npm would include without running package lifecycle scripts. Redirect output outside the staging directory. A later build or lifecycle hook can change the final published files.
2. Copy [consumer.json](skills/rehearse-package-exports/examples/consumer.json) and list the public operations that matter to your users. Compare each supported import mode. Types are concrete subpaths checked in an import-oriented consumer. Bins are command names. Each inventory must match its manifest name and version.
3. Run the command above with your own five paths. Use the [skill instructions](skills/rehearse-package-exports/SKILL.md) for the agent workflow.

| Verdict | Evidence |
| --- | --- |
| regression | A target present in the old package became absent or inaccessible. |
| existing gap | Both versions lack a target for the declared operation. |
| retargeted | Both files ship, with different entry filenames. |
| preserved / restored | The target stays present or becomes present. |
| review | The input needs a resolver or compiler decision beyond the static checks. |

Exit codes are 0 for a conclusive comparison with present candidate targets, 1 for any regression, 2 for input errors, and 3 for unresolved checks or existing gaps. Reports retain every row even when several exit conditions occur.

### What the check covers

The checker supports exact export keys, common ordered conditions, explicit declaration targets, `main`, root `types` or `typings` and binary mappings. It reads filenames case-sensitively and never loads or runs package code. Wildcards, arrays, unmodeled custom conditions, implicit TypeScript inference and uncertain legacy fallbacks go to review. Static presence leaves actual behavior, format interoperability and declaration accuracy open. A contract covers only its listed operations.

## Contribute

Run `node --test`. Add a synthetic before/after pair that represents a consumer you have seen, specify the expected verdict and cover it with a test. For resolver changes, include the package configuration, consumer mode and why the expected result follows. [Contribution guide](CONTRIBUTING.md)

## Prior art

- npm documents the pack command, JSON format option and dry-run behavior. [npm pack](https://docs.npmjs.com/cli/v11/commands/npm-pack/)
- publint checks packaging compatibility and configuration errors in a package. This project adds a before/after comparison for consumer operations selected by a maintainer. [publint](https://publint.dev/docs/)
- Node documents conditional exports, condition order, subpaths and target rules. [Node package entry points](https://nodejs.org/api/packages.html#package-entry-points)
