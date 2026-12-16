# Feature workflow

Follow the shared Git workflow under `~/work`. Maintain the project-wide registry and each feature's specification, design, tasks, test plan and handoff. Review the goal, roles, interfaces, measurable acceptance criteria, trust boundaries, failure handling and compatibility. Run `python3 -B tools/check_specs.py specs/` and `git diff --check` before publishing a draft pull request.

While the specification is in review, keep the implementation preview local. Use synthetic credentials and simulated Cloudflare responses for local acceptance. Record the commands actually run and the items still pending. Obtain approval of the reviewed revision before connecting to live Cloudflare resources or releasing the feature.

Use [the shared handoff](handoff.md) when work moves between the trusted Windows workstation and Ubuntu1. Record which environment owns the next action and which checks ran.
