const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const PACKAGE_ROOT = join(__dirname, "../..");
const SKILLS_ROOT = join(PACKAGE_ROOT, "skills");

/** @param {string} relativePath */
function readSkill(relativePath) {
  return readFileSync(join(SKILLS_ROOT, relativePath), "utf8");
}

describe("domain discovery skills package", () => {
  it("includes ph-domain-modeling SKILL.md for model invocation", () => {
    const skillPath = join(SKILLS_ROOT, "ph-domain-modeling", "SKILL.md");
    assert.equal(existsSync(skillPath), true);

    const skill = readSkill("ph-domain-modeling/SKILL.md");
    assert.match(skill, /^---\nname: ph-domain-modeling/m);
    assert.match(skill, /\.product-hero\/CONTEXT\.md/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /Optional engineering context/i);
    assert.match(skill, /Never write.*docs\/agents/s);
  });

  it("documents domain-modeling as model-invoked in context-map", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`ph-domain-modeling`/);
    assert.match(contextMap, /model-invoked only/i);
    assert.match(contextMap, /REDIRECT → \/ph-bootstrap/);
    assert.match(contextMap, /REDIRECT → \/ph-setup-product/);
  });

  it("grill-with-docs updates CONTEXT.md live via domain-modeling", () => {
    const skill = readSkill("shaping/ph-grill-docs/SKILL.md");
    assert.match(skill, /ph-domain-modeling/i);
    assert.match(skill, /CONTEXT\.md.*inline/i);
    assert.match(skill, /skills\/ph-domain-modeling\/SKILL\.md/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /English persistence/i);
    assert.doesNotMatch(skill, /write.*root `CONTEXT\.md`/i);
  });

  it("vocabulary-touching skills invoke domain-modeling", () => {
    for (const skillPath of [
      "main-flow/ph-to-spec/SKILL.md",
      "shaping/ph-decision-map/SKILL.md",
      "upkeep/ph-synthesis/SKILL.md",
    ]) {
      const skill = readSkill(skillPath);
      assert.match(
        skill,
        /ph-domain-modeling/i,
        `expected ${skillPath} to reference domain-modeling`
      );
      assert.match(
        skill,
        /skills\/ph-domain-modeling\/SKILL\.md/,
        `expected ${skillPath} to point at domain-modeling SKILL.md`
      );
    }
  });

  it("to-spec documents iteration mode, tracker boundary, and CLI helpers", () => {
    const skill = readSkill("main-flow/ph-to-spec/SKILL.md");
    assert.match(skill, /iteration mode/i);
    assert.match(skill, /Never publish spec body/i);
    assert.match(skill, /cli\/lib\/to-spec\.js/);
    assert.match(skill, /writeDraftSpec/);
    assert.match(skill, /\/ph-to-tickets/);
    assert.match(skill, /_unassigned/);
    assert.match(skill, /folder_mapping\.delivery_specs_draft/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /Never writes:.*root `CONTEXT\.md`/s);
  });

  it("decision-map documents map format, handoff, and CLI helpers", () => {
    const skill = readSkill("shaping/ph-decision-map/SKILL.md");
    assert.match(skill, /folder_mapping\.maps/);
    assert.match(skill, /Session handoff/i);
    assert.match(skill, /cli\/lib\/decision-map\.js/);
    assert.match(skill, /writeDecisionMap/);
    assert.match(skill, /updateDecisionTicket/);
    assert.match(skill, /buildHandoffSummary/);
    assert.match(skill, /ph-domain-modeling/i);
    assert.match(skill, /skills\/ph-domain-modeling\/SKILL\.md/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /Never writes:.*root `CONTEXT\.md`/s);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-handoff/);
  });

  it("grill-strategy documents persona stress test and read-only boundary", () => {
    const skill = readSkill("shaping/ph-grill-strategy/SKILL.md");
    assert.match(skill, /Differentiation from `\/ph-grill-docs`/);
    assert.match(skill, /CEO.*ROI/i);
    assert.match(skill, /Engineering.*technical debt/i);
    assert.match(skill, /User.*frustration/i);
    assert.match(skill, /Spec inputs for `\/ph-to-spec`/);
    assert.match(skill, /cli\/lib\/grill-strategy\.js/);
    assert.match(skill, /buildStrategyFeedbackDocument/);
    assert.match(skill, /buildStrategyStressTestPlan/);
    assert.match(skill, /suggestNextSkill/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /Writes: none/i);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /Do \*\*not\*\* invoke `domain-modeling`/);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /{{vocabulary\.user_target}}/);
    assert.match(skill, /\/ph-decision-map/);
    assert.match(skill, /\/ph-to-spec/);
  });

  it("to-tickets documents md-only embedding, migration path, and CLI helpers", () => {
    const skill = readSkill("main-flow/ph-to-tickets/SKILL.md");
    assert.match(skill, /## Vertical Slices/);
    assert.match(skill, /vertical tracer bullet/i);
    assert.match(skill, /Tracker migration path/i);
    assert.match(skill, /tracker_refs/);
    assert.match(skill, /cli\/lib\/to-tickets\.js/);
    assert.match(skill, /writeEmbeddedVerticalSlices/);
    assert.match(skill, /prepareTrackerVerticalSlices/);
    assert.match(skill, /writeTrackerVerticalSlices/);
    assert.match(skill, /Requires an existing draft spec/i);
    assert.match(skill, /Never store local ticket copies/i);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-handoff/);
  });

  it("ph-domain-modeling forbids writes to engineering-owned paths", () => {
    const skill = readSkill("ph-domain-modeling/SKILL.md");
    assert.match(skill, /Never write/i);
    assert.match(skill, /root `CONTEXT\.md`/);
    assert.match(skill, /docs\/agents/);
    assert.match(skill, /\.scratch/);
    assert.match(skill, /map.*canonical English/i);
  });
});

describe("session continuity skills package", () => {
  it("handoff documents session-state helpers and read-only external boundary", () => {
    const skill = readSkill("upkeep/ph-handoff/SKILL.md");
    assert.match(skill, /telemetry\/session-state\.json/);
    assert.match(skill, /telemetry\/usage-metrics\.json/);
    assert.match(skill, /cli\/lib\/handoff\.js/);
    assert.match(skill, /cli\/lib\/telemetry\.js/);
    assert.match(skill, /writeSessionState/);
    assert.match(skill, /recordHandoffUsageMetric/);
    assert.match(skill, /maybeRecordHighTokenGateWarning/);
    assert.match(skill, /shouldWarnHighTokenWindow/);
    assert.match(skill, /30 messages/i);
    assert.match(skill, /High token window/i);
    assert.match(skill, /\/ph/);
    assert.match(skill, /Never mutate/i);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
  });

  it("documents telemetry reads and writes in context-map", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /telemetry\/usage-metrics\.json/);
    assert.match(contextMap, /telemetry\/evolution-backlog\.md/);
    assert.match(contextMap, /cli\/lib\/telemetry\.js/);
    assert.match(contextMap, /maybeRecordHighTokenGateWarning/);
  });

  it("ask-hero documents v1 pipeline routing and global registry lookup", () => {
    const skill = readSkill("upkeep/ph/SKILL.md");
    assert.match(skill, /v1 main pipeline/i);
    assert.match(skill, /\/ph-grill-docs/);
    assert.match(skill, /\/ph-decision-map/);
    assert.match(skill, /\/ph-grill-strategy/);
    assert.match(skill, /\/ph-to-spec/);
    assert.match(skill, /\/ph-to-tickets/);
    assert.match(skill, /\/ph-handoff/);
    assert.match(skill, /global-registry\.json/);
    assert.match(skill, /cli\/lib\/ask-hero\.js/);
    assert.match(skill, /resolveAskHeroRouting/);
    assert.match(skill, /requiresConfirmation/i);
    assert.match(skill, /never auto-executes/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /skills\/context-map\.md/);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /Writes: none/i);
  });

  it("prioritize documents RICE/MoSCoW scoring, tracker read boundary, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-prioritize/SKILL.md");
    assert.match(skill, /sole writer/i);
    assert.match(skill, /RICE/i);
    assert.match(skill, /MoSCoW/i);
    assert.match(skill, /prioritization_framework/i);
    assert.match(skill, /current-okrs\.md/);
    assert.match(skill, /business-model\.md/);
    assert.match(skill, /cli\/lib\/prioritize\.js/);
    assert.match(skill, /applyPrioritizationToRoadmap/);
    assert.match(skill, /buildTrackerReadPlan/);
    assert.match(skill, /writePrioritizedRoadmap/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /Never mutate the tracker/i);
    assert.match(skill, /Writes: `roadmap\.md` only/);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-sync/);
  });

  it("documents prioritize in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-prioritize`/);
    assert.match(contextMap, /roadmap\.md/);
    assert.match(contextMap, /read-only/i);
  });

  it("review-spec documents spec-axis gate, ship block, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-review-spec/SKILL.md");
    assert.match(skill, /Spec-axis/i);
    assert.match(skill, /Prerequisite for `\/ph-ship-spec`/);
    assert.match(skill, /matched/i);
    assert.match(skill, /gap/i);
    assert.match(skill, /deviation/i);
    assert.match(skill, /cli\/lib\/review-spec\.js/);
    assert.match(skill, /buildSpecReviewReport/);
    assert.match(skill, /assertShipAllowed/);
    assert.match(skill, /buildTrackerAcReadPlan/);
    assert.match(skill, /loadReviewSpecContext/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /Never mutate tracker/i);
    assert.match(skill, /Writes: none/i);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /{{vocabulary\.spec_document_name}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /embedded vertical slices/i);
    assert.match(skill, /\/ph-to-spec/);
  });

  it("documents review-spec in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-review-spec`/);
    assert.match(contextMap, /blocks `\/ph-ship-spec`/);
    assert.match(contextMap, /read-only/i);
  });

  it("ship-spec documents draft to live promotion, PDR, review gate, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-ship-spec/SKILL.md");
    assert.match(skill, /draft.*live/i);
    assert.match(skill, /PDR/i);
    assert.match(skill, /ph-review-spec/i);
    assert.match(skill, /assertReviewGatePassed/);
    assert.match(skill, /assertParentAssigned/);
    assert.match(skill, /_unassigned/);
    assert.match(skill, /cli\/lib\/ship-spec\.js/);
    assert.match(skill, /shipSpec/);
    assert.match(skill, /buildPdrDocument/);
    assert.match(skill, /promoteRoadmapNowToShipped/);
    assert.match(skill, /buildTrackerShipHitlPlan/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /\/ph-to-gtm/);
    assert.match(skill, /HITL/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /{{core_entities\.strategic_decision}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /Never writes:.*external tracker/s);
  });

  it("documents ship-spec in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-ship-spec`/);
    assert.match(contextMap, /`\/ph-to-gtm`/);
    assert.match(contextMap, /PDR/);
  });

  it("to-gtm documents GTM materials, live spec requirement, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-to-gtm/SKILL.md");
    assert.match(skill, /live spec/i);
    assert.match(skill, /Public changelog/i);
    assert.match(skill, /Sales brief/i);
    assert.match(skill, /Marketing copy/i);
    assert.match(skill, /cli\/lib\/to-gtm\.js/);
    assert.match(skill, /loadGtmContext/);
    assert.match(skill, /buildGtmMaterialsDocument/);
    assert.match(skill, /buildExternalPublishHitlPlan/);
    assert.match(skill, /assertLiveSpecReady/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /\/ph-ship-spec/);
    assert.match(skill, /HITL/i);
    assert.match(skill, /Writes: none/i);
    assert.match(skill, /Never writes:.*external/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /{{vocabulary\.user_target}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-handoff/);
  });

  it("documents to-gtm in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-to-gtm`/);
    assert.match(contextMap, /GTM materials/i);
    assert.match(contextMap, /`\/ph-handoff`/);
  });

  it("backlog-health documents linter checks and read-only boundary", () => {
    const skill = readSkill("upkeep/ph-backlog-health/SKILL.md");
    assert.match(skill, /duplicate/i);
    assert.match(skill, /orphan/i);
    assert.match(skill, /spec ↔ tracker drift/i);
    assert.match(skill, /_unassigned/);
    assert.match(skill, /48h/i);
    assert.match(skill, /cli\/lib\/backlog-health\.js/);
    assert.match(skill, /cli\/lib\/reconciliation\.js/);
    assert.match(skill, /runBacklogHealth/);
    assert.match(skill, /Canvas/i);
    assert.match(skill, /priority_authority/i);
    assert.match(skill, /status_authority/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /Writes: none/i);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-sync/);
  });

  it("sync documents drift table and Canvas preference", () => {
    const skill = readSkill("upkeep/ph-sync/SKILL.md");
    assert.match(skill, /drift table/i);
    assert.match(skill, /three layers/i);
    assert.match(skill, /cli\/lib\/sync\.js/);
    assert.match(skill, /cli\/lib\/reconciliation\.js/);
    assert.match(skill, /runSync/);
    assert.match(skill, /buildDriftTableRows/);
    assert.match(skill, /Canvas/i);
    assert.match(skill, /sync_mode/i);
    assert.match(skill, /priority_authority/i);
    assert.match(skill, /status_authority/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /Writes: none/i);
    assert.match(skill, /Never mutate/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /\/ph-prioritize/);
  });

  it("documents backlog-health and sync in context-map", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-backlog-health`/);
    assert.match(contextMap, /`\/ph-sync`/);
    assert.match(contextMap, /read-only/i);
  });

  it("capture-feedback documents conversational intake, routing, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-capture-feedback/SKILL.md");
    assert.match(skill, /conversational/i);
    assert.match(skill, /No pre-existing spec/i);
    assert.match(skill, /ph-synthesis/i);
    assert.match(skill, /HITL/i);
    assert.match(skill, /stripImplementationInternals/);
    assert.match(skill, /buildTrackerBugHitlPlan/);
    assert.match(skill, /buildSynthesisInputNotes/);
    assert.match(skill, /cli\/lib\/capture-feedback\.js/);
    assert.match(skill, /docs\/agents\/issue-tracker\.md/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /PRD §12\.2/);
    assert.match(skill, /Never.*file paths/i);
    assert.match(skill, /\/ph-handoff/);
  });

  it("documents capture-feedback in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-capture-feedback`/);
    assert.match(contextMap, /ph-synthesis notes/i);
    assert.match(contextMap, /no spec required/i);
    assert.match(contextMap, /`\/ph-handoff`/);
  });

  it("synthesis documents unstructured clustering, persona updates, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-synthesis/SKILL.md");
    assert.match(skill, /unstructured/i);
    assert.match(skill, /ph-capture-feedback/i);
    assert.match(skill, /cli\/lib\/synthesis\.js/);
    assert.match(skill, /parseSynthesisInput/);
    assert.match(skill, /clusterOpportunities/);
    assert.match(skill, /writeUserPersonaUpdates/);
    assert.match(skill, /ph-domain-modeling/i);
    assert.match(skill, /source: synthesis-/);
    assert.match(skill, /\/ph-prioritize/);
    assert.match(skill, /\/ph-to-spec/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /Never writes:.*roadmap\.md/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
  });

  it("documents synthesis in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-synthesis`/);
    assert.match(contextMap, /grouped opportunities/i);
    assert.match(contextMap, /`\/ph-prioritize`/);
  });

  it("prototype-flow documents Canvas wireframes, next-skill routing, and CLI helpers", () => {
    const skill = readSkill("shaping/ph-prototype-flow/SKILL.md");
    assert.match(skill, /Canvas/i);
    assert.match(skill, /\.canvas\.tsx/);
    assert.match(skill, /cli\/lib\/prototype-flow\.js/);
    assert.match(skill, /buildPrototypeFlowBrief/);
    assert.match(skill, /shouldPreferCanvasForFlow/);
    assert.match(skill, /buildCanvasVsChatGuidance/);
    assert.match(skill, /suggestNextSkill/);
    assert.match(skill, /\/ph-to-spec/);
    assert.match(skill, /\/ph-grill-docs/);
    assert.match(skill, /\/ph-decision-map/);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /throwaway/i);
    assert.match(skill, /Never writes:.*specs/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
  });

  it("documents prototype-flow in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-prototype-flow`/);
    assert.match(contextMap, /Canvas wireframe/i);
    assert.match(contextMap, /`\/ph-to-spec`/);
  });

  it("triage documents inbox buckets, VIP elevation, HITL labels, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-triage/SKILL.md");
    assert.match(skill, /inbox/i);
    assert.match(skill, /unlabeled/i);
    assert.match(skill, /needs-triage/i);
    assert.match(skill, /needs-info/i);
    assert.match(skill, /VIP/i);
    assert.match(skill, /triage-labels\.md/);
    assert.match(skill, /cli\/lib\/triage\.js/);
    assert.match(skill, /buildTrackerInboxReadPlan/);
    assert.match(skill, /buildTriageLabelHitlPlan/);
    assert.match(skill, /recordTriageLabelMutations/);
    assert.match(skill, /specs\/live/);
    assert.match(skill, /Canvas/i);
    assert.match(skill, /HITL/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /\/ph-sync/);
    assert.match(skill, /Never writes:.*specs/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
    assert.match(skill, /Never writes:.*external tracker/s);
  });

  it("documents triage in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-triage`/);
    assert.match(contextMap, /inbox classification/i);
    assert.match(contextMap, /`\/ph-sync`/);
  });

  it("escalate documents Slack MCP, VIP churn scoring, HITL, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-escalate/SKILL.md");
    assert.match(skill, /Slack/i);
    assert.match(skill, /slack-mcp\.md/);
    assert.match(skill, /business-model/i);
    assert.match(skill, /product-stack/i);
    assert.match(skill, /VIP/i);
    assert.match(skill, /churn/i);
    assert.match(skill, /cli\/lib\/escalate\.js/);
    assert.match(skill, /cli\/lib\/slack\.js/);
    assert.match(skill, /buildSlackEscalationReadPlan/);
    assert.match(skill, /buildEscalationHitlPlan/);
    assert.match(skill, /recordEscalationMutations/);
    assert.match(skill, /Canvas/i);
    assert.match(skill, /HITL/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /\/ph-triage/);
    assert.match(skill, /\/ph-handoff/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
    assert.match(skill, /Never writes:.*external tracker/s);
    assert.match(skill, /Never read or write `\.env`/i);
  });

  it("documents escalate in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-escalate`/);
    assert.match(contextMap, /VIP churn escalation/i);
    assert.match(contextMap, /`\/ph-triage`/);
  });

  it("self-upgrade documents telemetry analysis, backups, HITL patches, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-self-upgrade/SKILL.md");
    assert.match(skill, /usage-metrics\.json/);
    assert.match(skill, /evolution-backlog\.md/);
    assert.match(skill, /telemetry\/backups/i);
    assert.match(skill, /SKILL\.md/i);
    assert.match(skill, /cli\/lib\/self-upgrade\.js/);
    assert.match(skill, /loadSelfUpgradeTelemetry/);
    assert.match(skill, /clusterFrictionPatterns/);
    assert.match(skill, /writeSkillBackups/);
    assert.match(skill, /buildSelfUpgradeHitlPlan/);
    assert.match(skill, /recordSelfUpgradeMutations/);
    assert.match(skill, /applyPromptPatches/);
    assert.match(skill, /HITL/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /\/ph-rollback/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
    assert.match(skill, /Never writes:.*specs/);
  });

  it("documents self-upgrade in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-self-upgrade`/);
    assert.match(contextMap, /telemetry\/backups/);
    assert.match(contextMap, /`\/ph-rollback`/);
  });

  it("rollback documents backup listing, diff preview, HITL restore, and CLI helpers", () => {
    const skill = readSkill("upkeep/ph-rollback/SKILL.md");
    assert.match(skill, /telemetry\/backups/i);
    assert.match(skill, /ph-self-upgrade/i);
    assert.match(skill, /cli\/lib\/rollback\.js/);
    assert.match(skill, /listAvailableBackups/);
    assert.match(skill, /buildRestoreDiffPreview/);
    assert.match(skill, /buildRollbackHitlPlan/);
    assert.match(skill, /recordRollbackRestore/);
    assert.match(skill, /manifest/i);
    assert.match(skill, /HITL/i);
    assert.match(skill, /Preconditions/i);
    assert.match(skill, /\/ph-bootstrap/);
    assert.match(skill, /\/ph-setup-product/);
    assert.match(skill, /English persistence/i);
    assert.match(skill, /{{core_entities\.delivery_unit}}/);
    assert.match(skill, /Never writes:.*engineering-owned paths/);
    assert.match(skill, /Never restore/i);
  });

  it("documents rollback in context-map routing table", () => {
    const contextMap = readSkill("context-map.md");
    assert.match(contextMap, /`\/ph-rollback`/);
    assert.match(contextMap, /restore via HITL/i);
    assert.match(contextMap, /telemetry\/backups/);
  });

  it("to-tickets documents publish gate and setup-tracker", () => {
    const skill = readSkill("main-flow/ph-to-tickets/SKILL.md");
    assert.match(skill, /docs\/agents\/issue-tracker\.md/);
    assert.match(skill, /docs\/agents\/triage-labels\.md/);
    assert.match(skill, /\/ph-setup-tracker/);
    assert.match(skill, /buildTicketPublishGate/);
    assert.match(skill, /buildDevReadyTicketBody/);
    assert.match(skill, /READY-FOR-DEV/);
    assert.match(skill, /applyTrackerRefsToSpec/);
    assert.doesNotMatch(skill, /cli\/lib\/jira\.js/);
  });
});
