# Triage Labels

Maps canonical Product Hero triage roles to tracker label strings on project **{{workspace_id}}**.

| Canonical role | Label | Meaning |
|---|---|---|
| `needsTriage` | `needs-triage` | Awaiting product/engineering triage |
| `needsInfo` | `needs-info` | Waiting on reporter for more information |
| `readyForAgent` | `ready-for-agent` | Fully specified — ready for an AFK coding agent |
| `readyForHuman` | `ready-for-human` | Requires human implementation or judgment |
| `wontfix` | `wontfix` | Will not be actioned |
| `prsOrigin` | `prs-triage` | Originated from Product Support (PRS) intake and triaged into delivery |

When a skill says "apply the agent-ready triage label", use **`ready-for-agent`**.

For tickets created from a PRS request via `/ph-to-tickets`, also apply **`prs-triage`**.

Edit the **Label** column to match your tracker's vocabulary. Keep canonical role names stable in skills.
