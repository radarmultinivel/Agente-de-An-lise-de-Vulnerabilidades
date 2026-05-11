import { GoogleGenerativeAI } from "@google/generative-ai";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

interface OutdatedInfo {
  current: string;
  wanted: string;
  latest: string;
  location?: string;
}

interface GeminiAnalysis {
  riskLevel: "safe" | "caution" | "critical";
  reason: string;
}

export interface RiskReport {
  packageName: string;
  currentVersion: string;
  targetVersion: string;
  riskLevel: "safe" | "caution" | "critical";
  reason: string;
}

const RESET = "\x1b[0m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const RED = "\x1b[31m";
const CYAN = "\x1b[36m";
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";

const RISK_ICONS: Record<string, string> = {
  safe: "\u{1F7E2}",
  caution: "\u{1F7E1}",
  critical: "\u{1F534}",
};

export function runNpmOutdated(projectPath: string): Record<string, OutdatedInfo> {
  if (!fs.existsSync(path.join(projectPath, "package.json"))) {
    console.error(`${RED}${BOLD}Erro:${RESET} package.json não encontrado em ${projectPath}`);
    return {};
  }

  try {
    const output = execSync("npm outdated --json", {
      cwd: projectPath,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 30000,
    });
    return JSON.parse(output);
  } catch (error: any) {
    if (error.status === 1 && error.stdout) {
      try {
        const parsed = JSON.parse(error.stdout.toString());
        if (typeof parsed === "object" && Object.keys(parsed).length > 0) {
          return parsed;
        }
      } catch {
        // json invalido
      }
    }
    return {};
  }
}

export async function analyzeWithGemini(
  apiKey: string,
  packageName: string,
  currentVersion: string,
  targetVersion: string,
  modelName: string = "gemini-1.5-flash"
): Promise<GeminiAnalysis> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: modelName });

  const prompt = `Atue como um Consultor de Segurança Senior e especialista em compatibilidade de pacotes npm.

Analise o seguinte cenário de atualização de dependência:

Pacote: ${packageName}
Versão Atual: ${currentVersion}
Versão de Destino: ${targetVersion}

Com base no histórico de versões e práticas comuns de versionamento semântico (SemVer), classifique o risco desta atualização em uma das categorias:
- safe (🟢 Segura): Patches ou Minor updates sem mudanças na API.
- caution (🟡 Atenção): Mudanças de Major com deprecations.
- critical (🔴 Crítica): Remoção de métodos utilizados ou mudanças de arquitetura.

Forneça sua resposta EXATAMENTE neste formato JSON (sem marcadores de código, sem formatação extra):
{"riskLevel": "safe" | "caution" | "critical", "reason": "Explicação curta e objetiva do motivo em português."}`;

  const result = await model.generateContent(prompt);
  const text = result.response.text().trim();

  const cleaned = text
    .replace(/```(?:json)?\s*/g, "")
    .trim();

  const analysis: GeminiAnalysis = JSON.parse(cleaned);

  if (!["safe", "caution", "critical"].includes(analysis.riskLevel)) {
    return { riskLevel: "caution", reason: "Classificação retornada pela IA não reconhecida. Definido como Atenção por segurança." };
  }

  return analysis;
}

export function generateReport(reports: RiskReport[]): void {
  const safe = reports.filter((r) => r.riskLevel === "safe");
  const caution = reports.filter((r) => r.riskLevel === "caution");
  const critical = reports.filter((r) => r.riskLevel === "critical");

  const separator = "=".repeat(70);

  console.log(`\n${CYAN}${separator}${RESET}`);
  console.log(`${CYAN}  VULNERABILITY-SENTINEL AI - RELATÓRIO DE RISCO${RESET}`);
  console.log(`${CYAN}${separator}${RESET}\n`);

  if (reports.length === 0) {
    console.log(`${GREEN}${BOLD}Nenhuma dependência desatualizada encontrada.${RESET}`);
    console.log(`${GREEN}Todas as dependências estão atualizadas!${RESET}\n`);
    return;
  }

  console.log(`${BOLD}Resumo:${RESET} ${reports.length} dependência(s) analisada(s)`);
  console.log(`  ${GREEN}${safe.length} Segura(s)${RESET}`);
  console.log(`  ${YELLOW}${caution.length} Atenção${RESET}`);
  console.log(`  ${RED}${critical.length} Crítica(s)${RESET}\n`);

  if (safe.length > 0) {
    console.log(`${GREEN}${BOLD}${RISK_ICONS.safe} ATUALIZAÇÕES SEGURAS:${RESET}\n`);
    for (const r of safe) {
      console.log(`  ${GREEN}${r.packageName}${RESET}`);
      console.log(`    ${DIM}${r.currentVersion}${RESET} ${CYAN}→${RESET} ${GREEN}${r.targetVersion}${RESET}`);
      console.log(`    ${DIM}Motivo: ${r.reason}${RESET}\n`);
    }
  }

  if (caution.length > 0) {
    console.log(`${YELLOW}${BOLD}${RISK_ICONS.caution} ATENÇÃO:${RESET}\n`);
    for (const r of caution) {
      console.log(`  ${YELLOW}${r.packageName}${RESET}`);
      console.log(`    ${DIM}${r.currentVersion}${RESET} ${CYAN}→${RESET} ${YELLOW}${r.targetVersion}${RESET}`);
      console.log(`    ${DIM}Motivo: ${r.reason}${RESET}\n`);
    }
  }

  if (critical.length > 0) {
    console.log(`${RED}${BOLD}${RISK_ICONS.critical} CRÍTICAS:${RESET}\n`);
    for (const r of critical) {
      console.log(`  ${RED}${r.packageName}${RESET}`);
      console.log(`    ${DIM}${r.currentVersion}${RESET} ${CYAN}→${RESET} ${RED}${r.targetVersion}${RESET}`);
      console.log(`    ${DIM}Motivo: ${r.reason}${RESET}\n`);
    }
  }

  console.log(`${CYAN}${separator}${RESET}`);

  if (safe.length > 0) {
    const packages = safe.map((r) => `${r.packageName}@${r.targetVersion}`).join(" ");
    console.log(`\n${GREEN}${BOLD}COMANDO SUGERIDO (Dry-run):${RESET}`);
    console.log(`  ${CYAN}npm install ${packages} --dry-run${RESET}\n`);
    console.log(`${DIM}  Para executar a atualização, remova a flag --dry-run${RESET}\n`);
  }

  console.log(`${YELLOW}${BOLD}${DIM}Modo Dry-run ativado. Nenhuma alteração foi feita no projeto.${RESET}\n`);
}

export async function main(): Promise<void> {
  const projectPath = process.cwd();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error(`${RED}${BOLD}Erro:${RESET} Variável de ambiente GEMINI_API_KEY não configurada.`);
    console.error(`${DIM}  Configure com: set GEMINI_API_KEY=sua-chave-aqui (Windows)`);
    console.error(`  Ou: export GEMINI_API_KEY=sua-chave-aqui (Linux/Mac)${RESET}`);
    process.exit(1);
  }

  console.log(`\n${CYAN}${BOLD}Vulnerability-Sentinel AI${RESET} - Scanner de Dependências\n`);

  console.log(`${DIM}Escaneando diretório: ${projectPath}${RESET}`);
  console.log(`${DIM}Executando npm outdated...${RESET}`);

  const outdated = runNpmOutdated(projectPath);
  const packages = Object.keys(outdated);

  if (packages.length === 0) {
    console.log(`\n${GREEN}${BOLD}Todas as dependências estão atualizadas!${RESET}\n`);
    process.exit(0);
  }

  console.log(`\n${YELLOW}${packages.length} dependência(s) desatualizada(s) encontrada(s).${RESET}\n`);

  const reports: RiskReport[] = [];

  for (const pkg of packages) {
    const info = outdated[pkg];
    console.log(`  ${DIM}Analisando${RESET} ${pkg} ${DIM}(${info.current} → ${info.latest})${RESET} ...`);

    try {
      const analysis = await analyzeWithGemini(apiKey, pkg, info.current, info.latest);
      reports.push({
        packageName: pkg,
        currentVersion: info.current,
        targetVersion: info.latest,
        riskLevel: analysis.riskLevel,
        reason: analysis.reason,
      });
      console.log(`    ${RISK_ICONS[analysis.riskLevel]} ${analysis.riskLevel === "safe" ? GREEN : analysis.riskLevel === "caution" ? YELLOW : RED}${analysis.riskLevel.toUpperCase()}${RESET} - ${analysis.reason}`);
    } catch (aiError: any) {
      console.warn(`    ${YELLOW}⚠${RESET} Erro na análise com IA: ${aiError.message}`);
      reports.push({
        packageName: pkg,
        currentVersion: info.current,
        targetVersion: info.latest,
        riskLevel: "caution",
        reason: "Falha na consulta à IA. Classificado como Atenção por precaução.",
      });
    }
  }

  generateReport(reports);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`${RED}${BOLD}Erro fatal:${RESET} ${error.message}`);
    process.exit(1);
  });
}
