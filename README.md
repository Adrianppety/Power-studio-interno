# Studio Manager

Sistema de gestão para studio com Pilates, Fisio, Karatê e Kick.

## Relatório de atualizações — 27/11/2026

### Agenda

- Visualização diária e semanal; na semana, os agendamentos ficam separados por professor e dia, mostrando cliente e horário.
- Horários exibidos por hora, com horários e nomes dos alunos mais visíveis.
- Aulas passadas identificadas automaticamente.
- A agenda identifica cada aula como agendada, realizada, falta ou cancelada.
- Ao clicar em uma aula, é possível remarcar somente aquela aula, registrar presença ou falta após o término e cancelar aulas futuras.
- A remarcação é bloqueada se a aluna já tiver outra aula no dia escolhido. Também verifica conflitos e o limite de cinco alunos por horário e informa quando não há vaga.
- Aulas marcadas como falta podem ser remarcadas; ao remarcar, a falta é removida do registro.
- Agendamentos individuais de Karatê foram removidos da navegação e do formulário de novos agendamentos. Registros existentes são preservados.

### Alunas e planos

- Cadastro único de aluna, com verificação de nome e telefone duplicados.
- As funcionárias agendam usando a própria conta; a administração pode escolher qualquer funcionária cadastrada.
- O agendamento de plano usa os planos ativos cadastrados e associa o plano à modalidade da aluna.
- A página Valores consulta os planos e preços já cadastrados e permite adicionar planos por modalidade, frequência e valor; novos planos ativos ficam disponíveis nos cadastros e agendamentos compatíveis.
- Aulas recorrentes são geradas conforme a frequência e os horários definidos, até o fim do mês selecionado.

### Ficha do aluno

- Exibe a frequência semanal definida no plano.
- Mostra aulas concluídas, agendadas, faltas e cancelamentos do mês; o progresso conta somente presenças registradas.
- Aulas canceladas ou marcadas como falta não entram na contagem de aulas concluídas.
- Exibe as faltas do mês com opção de remarcar a aula.
- Exibe o histórico de mensalidades e pagamentos parciais, com data e forma de pagamento.

### Financeiro

- Mensalidade gerada uma vez por mês a partir do plano vinculado à aluna, preservando o nome e o valor como snapshot.
- Aulas de plano não geram cobranças por sessão; aula avulsa de Pilates custa R$ 50,00 e só entra no financeiro após ser registrada como realizada.
- Pagamentos parciais atualizam automaticamente total pago e saldo restante. Cada parcela guarda data e forma de pagamento.
- Filtros por mês, aluna, modalidade e situação; a ficha da aluna mantém o histórico financeiro completo.
- Gestão mensal de comissões baseada nas aulas do mês, com resumo do caixa, comissões e valores da equipe.

### Painel

- O cartão de últimas aulas também informa o total de aulas que já ocorreram.

### Verificação

- `npm.cmd run build` concluído com sucesso.
- `npm.cmd run lint` concluído; permanecem avisos preexistentes em outros arquivos.

## 🚀 Stack

- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS (mobile-first)
- **Database**: Supabase (PostgreSQL) — apenas client-side nesta fase
- **State**: TanStack Query (React Query) + React Context
- **Routing**: React Router v7
- **Deploy**: Vercel / Netlify

## 📋 Funcionalidades (v1 - Testes)

- [x] **Autenticação simples**: Seleção de conta (Admin/Funcionários) com senha única `1234`
- [x] **Admin: Contas** — Criar, editar, remover funcionários + % comissão
- [ ] **Alunos** — Cadastro, ficha por modalidade, evolução/anotações
- [x] **Planos** — Consultar preços existentes e cadastrar novos planos por modalidade
- [ ] **Agenda** — Grade fixa semanal + datas específicas (Pilates/Fisio)
- [ ] **Pilates** — Controle de aula (status + pagamento por aula)
- [ ] **Karatê** — Chamada (presente/ausente) + relatório de frequência
- [ ] **Pagamentos** — Por modalidade, período, comissão sobre valor recebido
- [ ] **Vagas** — Relatório por dia/hora com destaque lotado

## ⚙️ Configuração

### 1. Clone e instale

```bash
cd studio
npm install
```

### 2. Configure o Supabase

1. Crie um projeto no [Supabase](https://supabase.com)
2. Vá em **Settings > API** e copie:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon public` key → `VITE_SUPABASE_ANON_KEY`
3. Cole no arquivo `.env`:

```env
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-aqui
```

### 3. Execute o Schema SQL

1. No painel do Supabase, vá em **SQL Editor**
2. Cole o conteúdo de `src/supabase/schema.sql`
3. Execute (Ctrl+Enter)

Para um banco Supabase que já contém os dados/tabelas do Studio, execute somente a migração `src/supabase/migrations/20261127_flow_d_finance.sql`. Não execute o schema inteiro sobre um banco existente. Os planos e valores cadastrados não são alterados pela migração.

### 4. Rode o projeto

```bash
npm run dev
```

Acesse `http://localhost:5173`

No modo local de desenvolvimento (sem credenciais Supabase), a primeira abertura carrega automaticamente a simulação fictícia de novembro/2026 no armazenamento do navegador. Ela substitui os alunos, vínculos, aulas, presenças e dados financeiros locais, preservando contas, planos e horários-base. Esse seed não roda no Supabase nem em produção; como usa `localStorage`, cada navegador recebe sua própria cópia.

## 🔐 Acesso (Versão de Teste)

- **Tela inicial**: Selecione uma conta
- **Senha para TODAS as contas**: `1234`
- **Admin**: Vê e edita tudo
- **Funcionário**: Vê apenas sua agenda e alunos

> ⚠️ **AVISO**: Esta é uma versão de teste. O filtro por conta é apenas visual. Não usar em produção.

## 📁 Estrutura

```
src/
├── auth.ts                    # Módulo isolado de autenticação (trocar por Supabase Auth depois)
├── routes.tsx                 # Configuração de rotas
├── supabase/
│   ├── client.ts              # Cliente Supabase singleton
│   ├── types.ts               # Tipos TypeScript do banco
│   └── schema.sql             # DDL completo do banco
├── features/
│   ├── auth/                  # Login
│   ├── layout/                # Layouts Admin/Funcionário
│   ├── dashboard/             # Dashboard Admin
│   ├── accounts/              # CRUD contas (Admin)
│   ├── students/              # Alunos + ficha + evolução
│   ├── plans/                 # Planos/preços
│   ├── schedule/              # Agenda (grade + exceções)
│   ├── pilates/               # Controle aula Pilates
│   ├── karate/                # Chamada Karatê
│   ├── payments/              # Pagamentos + comissão
│   └── vacancies/             # Relatório de vagas
└── shared/
    ├── components/            # UI reutilizável (Button, Modal, Table, etc.)
    ├── hooks/                 # useAuth, useSupabase, etc.
    ├── utils/                 # formatters (BRL, datas), validadores
    └── constants.ts           # Constantes globais
```

## 🛠️ Scripts

```bash
npm run dev       # Servidor de desenvolvimento
npm run build     # Build de produção
npm run preview   # Preview do build
npm run lint      # Oxlint
```

## 🚀 Deploy (Vercel)

1. Conecte o repositório no Vercel
2. Adicione as variáveis de ambiente:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy automático

## 🔄 Para Produção (Checklist)

- [ ] Substituir `auth.ts` por **Supabase Auth** (email/senha, magic link)
- [ ] Ativar **RLS (Row Level Security)** em todas as tabelas
- [ ] Criar policies por `account_id` (ex: `auth.uid() = account_id`)
- [ ] Senha única → hash por usuário (bcrypt via Supabase Auth)
- [ ] Adicionar `account_id` automático via RLS (não mais filtro manual)
- [ ] Auditoria: `created_by`/`updated_by` em tabelas sensíveis
- [ ] Logs de acesso e ações administrativas
- [ ] Testes automatizados (Vitest + Playwright)
- [ ] CI/CD com preview deployments
- [ ] Backup automático do banco
- [ ] Monitoramento de erros (Sentry)

## 📝 Modelo de Dados

Principais tabelas:

| Tabela | Descrição |
|--------|-----------|
| `accounts` | Admin + Funcionários (nome, role, comissão %) |
| `students` | Dados gerais do aluno |
| `student_modalities` | Ficha por modalidade (plano, status, datas) |
| `evolution_notes` | Anotações datadas com autor |
| `plans` | Tabela de preços editável |
| `schedule_slots` | Grade fixa semanal (Pilates/Fisio) |
| `schedule_exceptions` | Exceções da grade (cancelar, remarcar, extra) |
| `classes` | Aulas concretas (instâncias reais) |
| `class_records` | Presença, falta e cancelamento |
| `monthly_charges` | Snapshot mensal do plano e do valor cobrado |
| `payments` | Parcelas recebidas, com forma de pagamento |
| `fisio_repasse_config` | Dia fixo do repasse do Fisio |

## 🎨 Design System

- **Cores**: Primary (azul), Surface (cinza neutro), Semânticas (verde/vermelho/amarelo)
- **Tipografia**: Inter (Google Fonts)
- **Componentes**: Button, Input, Select, Modal, Table, Badge, Card, Loading
- **Mobile-first**: Breakpoints `sm` (640px), `md` (768px), `lg` (1024px), `xl` (1280px)

## 📄 Licença

MIT — Uso livre para o studio."# Power-studio-interno" 
