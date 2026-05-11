import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("child_process", () => ({
  execSync: vi.fn(),
}));

vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
    getGenerativeModel: vi.fn().mockReturnValue({
      generateContent: vi.fn().mockResolvedValue({
        response: {
          text: vi.fn().mockReturnValue(
            JSON.stringify({
              riskLevel: "safe",
              reason: "Atualização de patch sem mudanças na API.",
            })
          ),
        },
      }),
    }),
  })),
}));

vi.mock("fs", () => ({
  default: {
    existsSync: vi.fn().mockReturnValue(true),
  },
  existsSync: vi.fn().mockReturnValue(true),
}));

import * as scanner from "../securityScanner";
import { execSync } from "child_process";

const mockOutdatedOutput = {
  express: {
    current: "4.17.1",
    wanted: "4.18.2",
    latest: "5.0.0",
    location: "node_modules/express",
  },
  lodash: {
    current: "4.17.20",
    wanted: "4.17.21",
    latest: "4.17.21",
    location: "node_modules/lodash",
  },
  axios: {
    current: "0.21.1",
    wanted: "0.27.2",
    latest: "1.7.0",
    location: "node_modules/axios",
  },
};

const mockEmptyOutdated = {};

describe("Vulnerability-Sentinel AI", () => {
  describe("runNpmOutdated", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("deve retornar objeto vazio quando não há dependências desatualizadas", () => {
      (execSync as any).mockReturnValue(JSON.stringify(mockEmptyOutdated));

      const result = scanner.runNpmOutdated(process.cwd());
      expect(result).toEqual(mockEmptyOutdated);
    });

    it("deve retornar dependências desatualizadas quando npm outdated retorna exit code 1", () => {
      const error = new Error("Command failed") as any;
      error.status = 1;
      error.stdout = JSON.stringify(mockOutdatedOutput);
      (execSync as any).mockImplementation(() => { throw error; });

      const result = scanner.runNpmOutdated(process.cwd());
      expect(result).toEqual(mockOutdatedOutput);
      expect(Object.keys(result)).toHaveLength(3);
    });

    it("deve retornar objeto vazio em caso de erro sem stdout", () => {
      const error = new Error("Command failed") as any;
      error.status = 1;
      error.stdout = "";
      (execSync as any).mockImplementation(() => { throw error; });

      const result = scanner.runNpmOutdated(process.cwd());
      expect(result).toEqual({});
    });
  });

  describe("analyzeWithGemini", () => {
    it("deve retornar análise no formato correto", async () => {
      const analysis = await scanner.analyzeWithGemini(
        "fake-api-key",
        "express",
        "4.17.1",
        "5.0.0"
      );

      expect(analysis).toHaveProperty("riskLevel");
      expect(analysis).toHaveProperty("reason");
      expect(["safe", "caution", "critical"]).toContain(analysis.riskLevel);
    });
  });

  describe("generateReport", () => {
    it("deve exibir relatório sem dependências obsoletas", () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      scanner.generateReport([]);
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it("deve classificar corretamente os níveis de risco", () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const reports = [
        {
          packageName: "lodash",
          currentVersion: "4.17.20",
          targetVersion: "4.17.21",
          riskLevel: "safe" as const,
          reason: "Patch update segura.",
        },
        {
          packageName: "express",
          currentVersion: "4.17.1",
          targetVersion: "5.0.0",
          riskLevel: "caution" as const,
          reason: "Major version pode conter deprecations.",
        },
        {
          packageName: "axios",
          currentVersion: "0.21.1",
          targetVersion: "1.7.0",
          riskLevel: "critical" as const,
          reason: "Mudança de arquitetura significativa.",
        },
      ];
      scanner.generateReport(reports);
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it("deve sugerir comando npm install para atualizações seguras", () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const reports = [
        {
          packageName: "lodash",
          currentVersion: "4.17.20",
          targetVersion: "4.17.21",
          riskLevel: "safe" as const,
          reason: "Patch update segura.",
        },
      ];
      scanner.generateReport(reports);
      const logCalls = consoleSpy.mock.calls.map((call) => call[0]);
      const hasInstallSuggestion = logCalls.some(
        (msg) => msg && msg.includes("npm install")
      );
      expect(hasInstallSuggestion).toBe(true);
      consoleSpy.mockRestore();
    });

    it("deve exibir resumo quando nenhuma dependência é segura", () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const reports = [
        {
          packageName: "axios",
          currentVersion: "0.21.1",
          targetVersion: "1.7.0",
          riskLevel: "critical" as const,
          reason: "Breaking change major.",
        },
      ];
      scanner.generateReport(reports);
      const logCalls = consoleSpy.mock.calls.map((call) => call[0]);
      const hasSummary = logCalls.some(
        (msg) => msg && msg.includes("Resumo")
      );
      expect(hasSummary).toBe(true);
      consoleSpy.mockRestore();
    });
  });

  describe("main (integração)", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("deve encerrar com erro se GEMINI_API_KEY não estiver configurada", async () => {
      const originalKey = process.env.GEMINI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => {}) as any);

      await scanner.main();
      expect(exitSpy).toHaveBeenCalledWith(1);

      process.env.GEMINI_API_KEY = originalKey;
      exitSpy.mockRestore();
    });

    it("deve encerrar com sucesso se todas as dependências estão atualizadas", async () => {
      process.env.GEMINI_API_KEY = "test-key";
      (execSync as any).mockReturnValue(JSON.stringify(mockEmptyOutdated));
      const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => {}) as any);

      await scanner.main();
      expect(exitSpy).toHaveBeenCalledWith(0);

      exitSpy.mockRestore();
    });
  });
});
