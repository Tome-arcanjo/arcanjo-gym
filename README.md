# Arcanjo Gym

Aplicativo pessoal de academia: treinos, checklist mensal, volume e progressão de carga.

## Stack

- **React 18 + TypeScript + Vite 6**: interface
- **Dexie (IndexedDB)**: banco de dados local, no próprio navegador (não precisa de servidor)
- CSS puro, sem framework (paleta preto e amarelo)

## Como rodar

```bash
npm install
npm run dev
```

Abra http://localhost:5173. O servidor de desenvolvimento só aceita conexões do próprio computador
(não fica exposto na rede). Para usar no celular, use o endereço publicado no GitHub Pages
(veja a seção abaixo).

Build de produção: `npm run build` (saída em `dist/`).

## Usar offline / instalar no celular (PWA)

O app é um **PWA**: depois de aberto uma vez pelo endereço publicado, ele fica salvo no aparelho e
abre **sem internet**. Os dados ficam no próprio aparelho (IndexedDB).

- **Publicação**: a cada `git push` na branch `main`, o GitHub Actions
  ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) gera o build e publica em
  `https://<usuario>.github.io/<repositorio>/`. Requisito (uma vez): no repositório,
  **Settings → Pages → Source: GitHub Actions**.
- **Android (Chrome)**: abra o endereço → menu ⋮ → **Instalar app** / **Adicionar à tela inicial**.
- **iPhone (Safari)**: abra o endereço → **Compartilhar** → **Adicionar à Tela de Início**.
- **Atualizações**: quando houver versão nova publicada, o app se atualiza sozinho na próxima vez
  que abrir com internet.
- Cada aparelho/endereço tem os **seus próprios dados**. Para levar o histórico de um para outro, use
  **Dados → Exportar backup** e **Importar backup**.

## Telas

| Aba | O que faz |
|---|---|
| **Hoje** | Treino(s) do dia, botão "Concluir treino", alertas de estagnação e plano da semana |
| **Checklist** | Só o calendário do mês: linhas = treinos, colunas = dias. Clique marca/desmarca. Tracejado = dia programado |
| **Treinos** | CRUD de treinos: nome, dias da semana, exercícios com séries × reps × kg (ou min × km no cardio) |
| **Exercícios** | Base com ~200 exercícios por grupo muscular + criar/editar/excluir os seus |
| **Relatório** | Abas **Resumo** (volume ganho, totais do mês e do ano, cardio), **Exercícios** (excedente, cardio, por treino) e **Registros** (lista do mês com "Ajustar") |

**Cardio:** exercícios do grupo "Cardio" usam **minutos** e **km** em vez de séries/reps/kg. Podem
estar dentro de qualquer treino ou num treino só de cardio. Não entram no volume nem no alerta de
estagnação; têm totais próprios no Relatório.

**Visual:** fonte Plus Jakarta Sans (empacotada no app, funciona offline), preto + amarelo,
verde para saldos positivos e vermelho para negativos.
| **Dados** | Exportar/importar backup em JSON, apagar tudo |

## Regras de cálculo

- **Planejado × efetuado**: o treino tem o planejado (séries × reps × kg). Na tela **Hoje**, abaixo do
  planejado fica o **treino efetuado**, onde cada série é registrada separadamente (kg + reps).
  Série sem repetições = ainda não feita (não conta). Tudo é **salvo automaticamente** enquanto você
  registra; "Finalizar treino" fecha o registro e dispara os alertas.
- **Volume** = soma de repetições × carga de **cada série efetuada**.
  Ex.: 65×12 + 65×10 + 60×8 + 60×6 = 2.270 kg.
- **Excedente** = volume efetuado − volume efetuado da **sessão anterior do mesmo exercício**.
  O detalhe mostra a diferença de séries feitas, de repetições totais e de carga máxima
  (ex.: "−4 reps · +5 kg máx."). A primeira vez no ano não gera excedente.
- "Atualizar planejado com a maior carga": ao finalizar, se você usou uma carga maior que a planejada,
  ela vira a nova carga planejada.
- O app guarda uma **cópia** do planejado e do efetuado de cada dia; alterar o treino depois não muda o histórico.
- Na **Checklist**, clicar numa célula faz uma marcação rápida com o planejado
  (dá para ajustar série a série em Relatório → Registros).
- **Progressão no ano**: em Relatório → Exercícios, clique num exercício para ver o gráfico de carga
  máxima / volume e o histórico de todas as sessões do ano, série a série.
- Registros antigos (antes das séries individuais) são convertidos automaticamente:
  "4×10 @ 60 kg" vira 4 séries de 10 reps com 60 kg.
- **Escopo anual**: telas e cálculos usam só os registros do ano atual. Em 1º de janeiro tudo
  recomeça do zero (o 1º registro de cada exercício no ano não tem excedente). Registros de anos
  anteriores não são apagados automaticamente: ficam no backup e podem ser apagados em **Dados**.
- **Alerta de estagnação (por treino)**: cada exercício é comparado só com a sessão anterior do
  **mesmo treino** (ex.: Supino no Treino A × Supino no Treino A anterior). Se as **2 últimas sessões
  daquele treino** tiveram excedente ≤ 0 (diminuiu ou ficou igual, nem 1 rep a mais), aparece um aviso
  ao finalizar o treino, no topo da tela **Hoje** e uma marca "estagnado" no **Relatório**.
  Cardio, treinos em andamento e exercícios sem séries feitas não contam. O número de sessões fica em
  `STAGNATION_STREAK` ([src/progress.ts](src/progress.ts)).
- **Relatório**:
  - **Volume ganho no mês** = soma dos excedentes de todas as sessões do mês.
  - Por exercício: último efetuado, excedente acumulado e volume ganho (clique para ver o ano).
  - Por treino: volume ganho, volume total e comparação com o mês anterior.

## Estrutura

```
src/
  db.ts           modelos, banco (Dexie) e ações (concluir treino, backup…)
  seed.ts         exercícios base e grupos musculares
  utils.ts        datas, formatação e cálculo de volume
  App.tsx         navegação por abas (hash)
  pages/          Today, Checklist, Workouts, Exercises, Report, Data
  components/     Modal, MonthNav, ExercisePicker, SessionEditor, DeltaBadge
  styles.css      tokens de cor e estilos
```

## Sobre os dados

**Importação segura:** antes de substituir qualquer coisa, o backup é validado por inteiro
([src/backup.ts](src/backup.ts)): tipos, datas no formato AAAA-MM-DD e existentes, números finitos e
não negativos, limite de 20 séries por exercício e de tamanho (20 MB), ids repetidos e referências.
Se qualquer campo for inválido, o arquivo inteiro é rejeitado e nada é alterado.

Tudo fica salvo **só neste navegador** (IndexedDB). Limpar os dados do site apaga o histórico,
por isso use **Dados → Exportar backup** de vez em quando.

Se quiser sincronizar entre celular e computador, o próximo passo é trocar `db.ts` por
Supabase (Postgres + login). O resto do app usa apenas as funções de `db.ts`.
