import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildFollowupView, isDateOverdue } from "./followup-queue.ts";

function person(id, status) {
  return {
    id,
    module: "leads",
    name: `Person ${id}`,
    workspaceId: "workspace-1",
    fields: { status },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function schedule(id, customerId, status, date = "2026-11-26") {
  return {
    id,
    module: "followups",
    name: `Call ${id}`,
    workspaceId: "workspace-1",
    fields: { customerId, status, date },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("Follow-ups queue", () => {
  it("includes a person when Lead status is Follow Up and removes them when it changes away", () => {
    assert.equal(buildFollowupView([person("lead-1", "Follow Up")], [], "").queue.length, 1);
    assert.equal(buildFollowupView([person("lead-1", "Interested")], [], "").queue.length, 0);
  });

  it("includes independently pending and overdue schedules regardless of Lead status", () => {
    const view = buildFollowupView(
      [person("lead-1", "Interested")],
      [schedule("schedule-1", "lead-1", "Upcoming")],
      "",
    );
    assert.equal(view.queue.length, 1);
    assert.equal(view.queue[0].statusBased, false);
    assert.equal(isDateOverdue(view.queue[0].schedules[0].fields.date, new Date(2026, 10, 27)), true);
  });

  it("deduplicates a person who qualifies by both status and multiple schedules", () => {
    const view = buildFollowupView(
      [person("lead-1", "Follow Up")],
      [
        schedule("schedule-1", "lead-1", "Upcoming", "2026-11-28"),
        schedule("schedule-2", "lead-1", "Pending", "2026-11-29"),
      ],
      "",
    );
    assert.equal(view.queue.length, 1);
    assert.equal(view.queue[0].schedules.length, 2);
    assert.equal(view.queue[0].statusBased, true);
  });

  it("keeps a person queued after status changes away when a schedule remains pending", () => {
    const view = buildFollowupView(
      [person("lead-1", "Interested")],
      [schedule("schedule-1", "lead-1", "Pending")],
      "",
    );
    assert.equal(view.queue.length, 1);
  });

  it("removes completed schedules from the queue while retaining them as history", () => {
    const view = buildFollowupView(
      [person("lead-1", "Interested")],
      [schedule("schedule-1", "lead-1", "Completed")],
      "",
    );
    assert.equal(view.queue.length, 0);
    assert.equal(view.completed.length, 1);

    const stillMarkedForFollowUp = buildFollowupView(
      [person("lead-1", "Follow Up")],
      [schedule("schedule-1", "lead-1", "Completed")],
      "",
    );
    assert.equal(stillMarkedForFollowUp.queue.length, 1);
    assert.equal(stillMarkedForFollowUp.queue[0].schedules.length, 0);
  });
});
