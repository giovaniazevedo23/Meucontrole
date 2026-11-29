# GESTE — Ecossistema de Gestão, Estoque, CRM e Loja Online

Este repositório reúne todo o ecossistema **GESTE**, organizado por responsabilidade para facilitar a manutenção, o deploy e o entendimento rápido do projeto.

---

## Estrutura de Pastas

```text
AWS CONTROLE DE ESTOQUE/
├── frontend/               # Painel GESTE Gestão (React + Vite)
│   ├── public/             # Arquivos estáticos e APK GESTE-Gestao.apk
│   └── src/
│       ├── assets/         # Imagens e logotipo
│       ├── components/     # Componentes reutilizáveis (Icons, AppInstallBanner)
│       ├── utils/          # Exportação PDF, Excel, DANFE e leitor de planilhas
│       ├── App.jsx         # Aplicação principal do painel gestor
│       └── firebase.js     # Configuração Firebase (Auth + Firestore)
│
├── cPRODUTOS-CONTROLE/     # Loja Online GESTE Loja + API de Pagamentos (repositório independente)
│   ├── public/             # Arquivos estáticos e APK GESTE-Loja.apk
│   ├── src/                # Front-end da vitrine do cliente (React + Vite)
│   └── server.js           # Servidor Express (serve a loja + proxy Mercado Pago / PIX / Cartão + DNS MX)
│
├── android-apps/           # Projetos Android nativos (WebView + Notificações nativas)
│   ├── geste-gestao/       # Código-fonte Android do GESTE Gestão (v1.2.0)
│   ├── geste-loja/         # Código-fonte Android da GESTE Loja (v1.2.1)
│   ├── build-apks.ps1      # Script automatizado que compila, assina e copia os 2 APKs
│   └── generate_icons.py   # Gera os ícones de launcher e splash dos dois apps
│
├── backend/                # Infraestrutura AWS CDK / Lambda (integrações legadas)
├── scripts/                # Scripts utilitários (Google Sheets, seed e diagnóstico Firebase)
│   ├── archiveToSheets.js  # Integração Firebase <-> Google Sheets
│   ├── checkDb.cjs         # Diagnóstico rápido das coleções no Firestore
│   └── seedCompany.cjs     # Cadastro inicial de empresa de teste
│
├── firestore.rules         # Regras de segurança do Firebase Firestore (LGPD & Multi-tenant)
├── .gitignore              # Ignora node_modules, builds e chaves sensíveis (.jks/.env)
└── README.md               # Este guia da arquitetura
```

> **Nota sobre os nomes `frontend/` e `cPRODUTOS-CONTROLE/`:** esses dois nomes são mantidos exatamente assim porque os deploys automáticos no Render e o repositório Git separado da loja apontam diretamente para eles.

---

## Ambientes em Produção

| Módulo | Repositório GitHub | URL em Produção |
| :--- | :--- | :--- |
| **GESTE Gestão** (`frontend/`) | `giovaniazevedo23/Meucontrole` | https://meucontrole-hbe8.onrender.com |
| **GESTE Loja + API** (`cPRODUTOS-CONTROLE/`) | `giovaniazevedo23/cPRODUTOS-CONTROLE` | https://geste.onrender.com |
| **APK GESTE Gestão** | `frontend/public/GESTE-Gestao.apk` | https://meucontrole-hbe8.onrender.com/GESTE-Gestao.apk |
| **APK GESTE Loja** | `cPRODUTOS-CONTROLE/public/GESTE-Loja.apk` | https://geste.onrender.com/GESTE-Loja.apk |

---

## Comandos Úteis

### Rodar o Painel GESTE Gestão localmente
```powershell
cd frontend
npm install
npm run dev
```

### Rodar a Loja GESTE Loja + API localmente
```powershell
cd cPRODUTOS-CONTROLE
npm install
npm run dev
```

### Compilar e assinar os APKs Android (Gestão + Loja)
```powershell
powershell -ExecutionPolicy Bypass -File "android-apps\build-apks.ps1"
```
*(Os APKs assinados são copiados automaticamente para `frontend/public/` e `cPRODUTOS-CONTROLE/public/`.)*

### Atualizar regras de segurança do Firebase
Copie o conteúdo de `firestore.rules` e cole em **Firebase Console → Firestore Database → Regras → Publicar**.
