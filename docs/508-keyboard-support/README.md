# Section 508 keyboard and screen reader audit: detail files

This folder holds the per-tier findings behind
[`508-Keyboard-Support.md`](../../508-Keyboard-Support.md), the plan for epic
[#914](https://github.com/mieweb/ui/issues/914). Read the plan first. It has
the summary, the Priority 1 set (PatientHeader, Dropdown and their
dependencies), the cross-cutting fixes and the phased plan.

| File                                                   | Tier                                          |
| ------------------------------------------------------ | --------------------------------------------- |
| [1-foundations-inputs.md](1-foundations-inputs.md)     | Foundations and Inputs (base)                 |
| [2-components-a-m.md](2-components-a-m.md)             | Components, Accordion to OrbitRing (base)     |
| [3-components-p-z.md](3-components-p-z.md)             | Components, PageHeader to YearTimeline (base) |
| [4-modules.md](4-modules.md)                           | Modules                                       |
| [5-healthcare-templates.md](5-healthcare-templates.md) | Healthcare, Templates and deprecated          |
| [6-bluehive.md](6-bluehive.md)                         | BlueHive                                      |

Each component entry gives a severity (Blocker, Major, Minor or Pass), its
findings with `file:line` references against checklist IDs K1–K5 and S1–S4, a
fix outline and its keyboard test coverage.

**Limits.** These come from a static source review on 22 Dec 2026. Nothing was
run with a screen reader, and items marked "(unverified)" were inferred from
code. Line numbers drift as code changes. When a component is fixed, update its
entry (severity and findings) in the same PR, so this folder stays the current
state of the backlog.
