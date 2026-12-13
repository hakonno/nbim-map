<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Open-source development

- Write code, documentation and comments in English. A new contributor should be able to build and test a clean checkout with the README alone, without accounts or private tooling.
- Document user-visible changes, data assumptions and new commands in the same change. Explain the reason for non-obvious decisions near the relevant code. Remove stale comments when behavior changes.
- Keep personal machine paths, private services, credentials and private tools out of code, fixtures, examples and screenshots.
- Preserve public property links and the distinction between a missing observation and a zero stake. See [the data guide](docs/data.md).
- Check changes with the commands in [CONTRIBUTING.md](CONTRIBUTING.md). Pin time-dependent tests to a known disclosure so the next import does not invalidate them.
