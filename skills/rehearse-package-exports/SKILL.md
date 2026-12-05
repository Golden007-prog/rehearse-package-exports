---
name: rehearse-package-exports
description: Before an npm release, compare two npm pack inventories with the imports, declaration paths, and commands downstream users rely on. Use when export maps, files lists, package formats, type declarations, or bin entries change and the maintainer needs evidence from both versions.
compatibility: Node.js 22 or later and local JSON inputs
---

# Rehearse package exports

1. Identify the package, previous version, candidate, and consumer-facing operations the maintainer wants to preserve. Use import statements, require calls, documented CLI commands, or TypeScript usage to build a short consumer contract. A contract derived only from the candidate could hide an omitted export.
2. Gather both matching package manifests and saved single-package npm pack JSON inventories. Ask for missing snapshots. For a local staging tree whose build outputs already exist, the maintainer can capture the inventory with `npm pack --dry-run --json --ignore-scripts`. Keep the output file outside that tree. Compare the files staged for release, since a separate publish-time build can change the result.
3. Start from [the example contract](examples/consumer.json). Use `.` for a package root, `./name` for a concrete package subpath, and plain binary names. Give each JavaScript consumer an explicit `import` or `require` mode. The types list checks declaration availability under import-oriented conditions.
4. Resolve [the checker](scripts/compare.mjs) relative to this SKILL.md. Pass the five local input paths. The program reads JSON only.

    node "<skill-directory>/scripts/compare.mjs" --before-manifest "<old manifest>" --before-pack "<old inventory>" --after-manifest "<new manifest>" --after-pack "<new inventory>" --contract "<consumer contract>" --json

5. Report the package versions and the consumer operation, old target, new target and evidence for each regression. A missing file with an unchanged export points to the packed file set. A removed mapping points to the manifest. Preserve separate entries for existing gaps, retargets and unresolved routes. Ask for the relevant environment or compiler behavior when a wildcard, array fallback or unmodeled condition needs review.

A present target establishes that the entry file ships. Its symbols, runtime behavior, import format, executable permissions and declaration contents require separate checks. Exit 0 means each declared route has a present candidate target and a conclusive comparison. Exit 1 identifies a regression, 2 an invalid invocation or input, and 3 an existing gap or inconclusive result.
