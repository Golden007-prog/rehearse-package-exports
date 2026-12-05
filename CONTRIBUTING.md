# Add a consumer case

Use a synthetic package name and two local snapshots. Include a small consumer contract, then name the exact target that should remain present, change, disappear, or require review.

1. Copy the sample inputs under skills/rehearse-package-exports/examples into a distinct fixture directory.
2. Add a node:test case that checks both snapshots and the final verdict.
3. Run `node --test` from the repository root. For CLI changes, exercise both the human-readable and JSON output.
4. Describe which real consumer operation motivated the case. For unsupported resolution features, link the relevant Node or TypeScript documentation and keep uncertain results marked for review until tested.
