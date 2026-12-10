import { agentPrompt } from "@/lib/agent-prompt";
import { describe, expect, it } from "vitest";

describe("agentPrompt", () => {
  const prompt = agentPrompt("https://harbor.example/", "Ledger");

  it("tells the agent to read HARBOR_URL and HARBOR_TOKEN and does not ask for a pasted key", () => {
    expect(prompt).toContain("HARBOR_TOKEN");
    expect(prompt).toContain("HARBOR_URL");
    expect(prompt).toContain("Default base URL: https://harbor.example");
    expect(prompt).toContain("Harbor project: Ledger");
    expect(prompt).toContain('"$HARBOR_URL/api/v1/push"');
    expect(prompt).toContain("Bearer $HARBOR_TOKEN");
    expect(prompt.toLowerCase()).not.toContain("paste");
    expect(prompt.toLowerCase()).not.toContain("ask me");
  });

  it("names the project this key belongs to when the page has no project", () => {
    const general = agentPrompt("http://127.0.0.1:8787");
    expect(general).toContain("Harbor project: the project this key belongs to");
    expect(general).toContain("GET http://127.0.0.1:8787/api/v1/health");
    expect(general.toLowerCase()).not.toContain("paste");
    expect(general.toLowerCase()).not.toContain("ask me");
  });
});
