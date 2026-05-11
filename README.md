# Vulnerability-Sentinel AI

Scanner de dependências que usa Google Gemini para analisar riscos de atualização e Breaking Changes em projetos Node.js.

## Funcionalidades

- Executa `npm outdated --json` e compara versões atuais com as disponíveis
- Consulta o Gemini para classificar o risco de cada atualização
- Gera relatório colorido no terminal com recomendações
- Sugere comandos `npm install` para atualizações seguras
- Modo dry-run por padrão - nada é alterado sem confirmação

## Casos de Uso

**Manutenção de legado**: Descubra quais pacotes podem quebrar o sistema se atualizados antes de rodar o npm install.

**CI/CD**: Integre no pipeline para alertar sobre versões com possíveis breaking changes.

**Onboarding**: Mapeie o débito técnico de dependências ao assumir um projeto existente.

## Requisitos

- Node.js 18+ (recomendado 20+)
- npm 9+
- Chave de API do Google Gemini (gratuita em https://aistudio.google.com/apikey)

## Instalação

```bash
git clone https://github.com/seu-usuario/vulnerability-sentinel.git
cd vulnerability-sentinel
npm install
```

Configure a chave de API:

```bash
# Windows PowerShell
$env:GEMINI_API_KEY="sua-chave-aqui"

# Linux / Mac
export GEMINI_API_KEY=sua-chave-aqui
```

## Uso

```bash
npm start
```

O scanner lê o `package.json` do diretório atual, executa `npm outdated`, consulta o Gemini para cada pacote desatualizado e exibe um relatório.

### Interpretando o relatório

- **Verde** - Patch ou Minor version, sem quebra de API. Pode atualizar.
- **Amarelo** - Major version, pode ter deprecações. Leia o changelog antes.
- **Vermelho** - Possível remoção de APIs ou mudança de arquitetura. Requer validação manual.

O relatório gera um comando como `npm install pacote@versao --dry-run`. Execute sem `--dry-run` para aplicar.

## Estrutura

```
src/
  securityScanner.ts    # motor principal
  tests/
    scanner.test.ts     # testes automatizados
```

## Testes

```bash
npm test
```

Cobre parser do npm outdated, classificação de risco, geração de relatório e validação de ambiente.

## Licença

MIT
