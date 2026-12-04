# Manual Técnico, de Configuração e Transferência — Ecossistema GESTE

> **Documento oficial de entrega para compradores, licenciados e desenvolvedores.**
> Este guia explica **o que faz parte do projeto**, **quais arquivos abrir e alterar** para adaptar o sistema à sua empresa/marca, **como configurar bancos e recebimentos via Mercado Pago** (tanto conta única quanto múltiplas lojas com contas próprias) e **como publicar site, API, subdomínios e aplicativos Android**.

---

## 1. O que você está adquirindo (Visão Geral do Ecossistema)

O **GESTE** é uma plataforma SaaS completa **multi-empresa (multi-tenant)** que integra gestão empresarial, controle de estoque, CRM de vendas, loja virtual com subdomínio exclusivo por loja, pagamentos integrados (PIX e Cartão) e aplicativos Android nativos com notificações em segundo plano.

```mermaid
flowchart LR
  A["Cliente da Loja<br/>(https://nomedaloja.geste.app.br<br/>ou APK GESTE Loja)"] --> B["Cloudflare Worker<br/>(*.seudominio.com.br)"]
  B --> C["GESTE Loja + API<br/>(cPRODUTOS-CONTROLE/<br/>React + Express no Render)"]
  D["Gestor / Equipe<br/>(https://painel.seudominio.com.br<br/>ou APK GESTE Gestão)"] --> E["GESTE Gestão<br/>(frontend/<br/>React + Vite no Render)"]
  C <--> F["Firebase<br/>(Auth + Firestore LGPD)"]
  E <--> F
  C --> G["Mercado Pago API<br/>(PIX QR Code + Cartão)"]
  E --> C
  C --> H["EmailJS<br/>(OTP, Recibos e Nova Senha)"]
  E --> H
```

### Inventário das pastas entregues

| Pasta / Arquivo | O que contém | Tecnologia |
| :--- | :--- | :--- |
| `frontend/` | **Painel GESTE Gestão**: Produtos, Estoque, Movimentações, Compras, CRM/Funil, Relatórios/Curva ABC, Pedidos Online, Chat interno, Equipe (RBAC: *Administrador, Subadministrador, Vendedor*), Planos/Upgrades, NF-e e Consulta LGPD. | React 19 + Vite + Firebase |
| `cPRODUTOS-CONTROLE/` | **GESTE Loja (Vitrine)** + **Backend Express (`server.js`)**: Catálogo por loja, Carrinho/Favoritos sincronizados em nuvem, Checkout Transparente (PIX + Cartão), Chat com vendedor, Proxy seguro de pagamentos, Validação DNS MX, Criptografia AES-256-GCM de CPF e Firebase Admin SDK. | React 19 + Vite + Node/Express |
| `android-apps/` | **Aplicativos Android Nativos** (`geste-gestao/` e `geste-loja/`): WebView otimizado, Deep Links (`*.seudominio.com.br`), notificações push nativas na barra do Android mesmo fora do app (`NotificationJobService`) e script automático `build-apks.ps1`. | Java + Android SDK 35 |
| `firestore.rules` | Regras de segurança **LGPD e Multi-Tenant** do Firebase Firestore (isolamento por empresa/CNPJ, bloqueio de autopromoção de cargo e proteção de dados de clientes). | Firebase Security Rules v2 |
| `scripts/` | Utilitários: `archiveToSheets.js` (sincronização Firebase ↔ Google Sheets), `checkDb.cjs` (diagnóstico rápido) e `seedCompany.cjs` (cadastro inicial). | Apps Script / Node.js |
| `backend/` | Infraestrutura AWS CDK / Lambda para integrações e extensões futuras. | TypeScript / AWS CDK |

---

## 2. Por que algumas pastas e chaves não vêm no pacote (e como reconstruir)

Para manter o código **limpo, leve e 100% seguro**, arquivos reconstruíveis e chaves privadas pessoais **nunca** devem ser distribuídos junto com o código-fonte:

1. **Dependências e builds (`node_modules/`, `dist/`, `build/`):**
   - São reconstruídos automaticamente em qualquer máquina rodando:
     ```powershell
     cd frontend
     npm install
     npm run build
     ```
     e na pasta da loja/servidor:
     ```powershell
     cd cPRODUTOS-CONTROLE
     npm install
     npm run build
     ```
2. **Chaves privadas que cada comprador deve gerar na sua própria conta:**
   - **Firebase Service Account (`*-firebase-adminsdk-*.json`):** gerado no Firebase Console do novo proprietário e colado **somente** nas Variáveis de Ambiente do servidor (Render).
   - **Certificado Android (`android-apps/geste-release.jks`):** criado automaticamente na primeira execução do `android-apps/build-apks.ps1` com a assinatura da empresa compradora.
   - **Tokens de Pagamento (`MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `DATA_ENCRYPTION_KEY`):** configurados exclusivamente no painel de variáveis de ambiente do Render (nunca escritos no código).

---

## 3. Mapa Rápido: Qual Arquivo Abrir e O Que Alterar

| O que você quer alterar | Arquivo para abrir | Onde mexer |
| :--- | :--- | :--- |
| **Banco de Dados e Login (Firebase)** | `frontend/src/firebase.js` e `cPRODUTOS-CONTROLE/src/firebase.js` | Linhas `5–13`: substitua `firebaseConfig` pelas chaves do seu projeto Firebase. |
| **Regras de Segurança (Firestore)** | `firestore.rules` | Copie tudo e publique em *Firebase Console → Firestore Database → Regras*. |
| **Chave Pública do Mercado Pago (Cartão)** | `cPRODUTOS-CONTROLE/src/App.jsx` | Linha `2590`: altere `const MP_PUBLIC_KEY = 'APP_USR-...'` para a Public Key da sua conta. |
| **Chave Privada do Mercado Pago (PIX/API)** | Painel do **Render** (serviço da Loja/API) | Menu *Environment* → defina `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`. |
| **E-mails (Código OTP, Recibos, Nova Senha)** | `frontend/src/App.jsx` e `cPRODUTOS-CONTROLE/src/App.jsx` | Busque por `service_n2k30o9`, `template_tht2nks` e `mNLHg4WMPI_KmzA8c` e troque pelas credenciais da sua conta **EmailJS**. |
| **Planos, Nomes e Preços Mensais/Licença** | `frontend/src/App.jsx` | A partir da linha `187`: edite o array `GESTE_PLANS` (nomes, preços, limites de usuários e módulos liberados). |
| **Domínio Oficial da Plataforma** | `cPRODUTOS-CONTROLE/server.js`, `frontend/src/App.jsx` e `cPRODUTOS-CONTROLE/src/App.jsx` | Substitua `geste.app.br` e `painel.geste.app.br` pelo seu domínio em `ALLOWED_RESET_ORIGINS`, URLs de API e links exibidos no painel. |
| **Logotipo e Imagens de Capa** | `frontend/src/assets/logo.jpg`, `frontend/public/favicon.jpg`, `cPRODUTOS-CONTROLE/src/assets/logo.jpg` e `*/public/login-hero.jpg` | Substitua mantendo os mesmos nomes de arquivo (o script dos APKs já gera os ícones Android automaticamente a partir delas). |
| **Cores da Marca** | `frontend/src/index.css`, `frontend/src/App.css`, `cPRODUTOS-CONTROLE/src/App.css` | Ajuste `--primary-color` (hoje `#FF921C`) e demais variáveis CSS no topo. |
| **Aplicativos Android (Nome, URL e Push)** | `android-apps/geste-gestao/` e `android-apps/geste-loja/` | `AndroidManifest.xml` (nome/versão/host), `MainActivity.java` (`APP_URL` e `resolveDeepLinkUrl`) e `NotificationJobService.java` (`projectId` do Firestore). |
| **Integração Google Sheets** | `scripts/archiveToSheets.js` | Linha `10`: altere `projectId` para o ID do seu projeto Firebase. |

---

## 4. Pagamentos, Bancos e Mercado Pago (Como Receber o Dinheiro)

Esta é uma das partes mais importantes para quem vai operar ou vender a plataforma.

### 4.1. Como configurar a conta Mercado Pago principal (já funcionando hoje)

Hoje o sistema utiliza o **Checkout Transparente do Mercado Pago** (o cliente paga PIX com QR Code na hora ou Cartão sem sair do site/app, com visual 100% marca própria).

1. Acesse **https://www.mercadopago.com.br/developers/panel** com a conta Mercado Pago que receberá o dinheiro.
2. Crie uma aplicação (*Suas integrações → Criar aplicação → Pagamentos online → Checkout Transparente*).
3. No menu lateral da aplicação, abra **Credenciais de produção** e copie:
   - **Public Key** (`APP_USR-...`)
   - **Access Token** (`APP_USR-...`)
4. **Coloque o Access Token no servidor (seguro — nunca no código):**
   - No **Render** → abra o serviço da **Loja/API** (`cPRODUTOS-CONTROLE`) → **Environment** → adicione:
     - `MP_ACCESS_TOKEN` = seu **Access Token de Produção**
     - `MP_WEBHOOK_SECRET` = chave secreta do webhook (opcional, recomendada para validar notificações)
     - `DATA_ENCRYPTION_KEY` = uma frase longa e aleatória criada por você (usada para criptografar dados sensíveis em AES-256-GCM)
5. **Coloque a Public Key no front-end da loja:**
   - Abra `cPRODUTOS-CONTROLE/src/App.jsx`, vá até a **linha 2590** e substitua:
     ```js
     const MP_PUBLIC_KEY = 'SUA_PUBLIC_KEY_DE_PRODUCAO_AQUI';
     ```
6. Faça o commit/deploy no Render. A partir desse instante, **todos os pagamentos de planos (GESTE Gestão) e compras na loja (GESTE Loja)** caem automaticamente na conta Mercado Pago configurada, onde o dinheiro pode ser sacado via PIX para qualquer banco (Nubank, Itaú, Bradesco, Banco do Brasil, Inter, etc.).

---

### 4.2. Como funciona para MÚLTIPLAS LOJAS com bancos/contas Mercado Pago individuais

Quando várias empresas se hospedam na plataforma GESTE, cada loja quer receber o dinheiro das suas próprias vendas **diretamente na sua própria conta bancária / Mercado Pago**, enquanto o dono da plataforma recebe apenas as assinaturas/licenças (ou uma taxa por venda).

> **Estado atual do código entregue:** hoje todas as vendas passam pelo `MP_ACCESS_TOKEN` global configurado no servidor (`cPRODUTOS-CONTROLE/server.js`). Abaixo estão os **2 modelos profissionais** e **exatamente quais arquivos alterar** para ativar recebimento individual por loja.

#### Modelo A — Cada Loja Conecta sua Própria Credencial Mercado Pago (Mais rápido de implementar)

Cada lojista entra no seu painel **GESTE Gestão → Sistema → Recebimentos / Banco**, cola sua própria **Public Key** e **Access Token** do Mercado Pago, e o dinheiro das vendas daquela loja vai **100% direto para o banco daquela loja**.

- **Fluxo seguro de dados:**
  1. **Painel do Lojista (`frontend/src/App.jsx`):** criar um card exclusivo do *Administrador* em `Sistema` com campos `Public Key` e `Access Token` do Mercado Pago da loja. Ao salvar, envia para um novo endpoint no servidor (`POST /api/admin/save-store-payment-config`) autenticado com o ID Token do Administrador.
  2. **Servidor (`cPRODUTOS-CONTROLE/server.js`):**
     - O endpoint `POST /api/admin/save-store-payment-config` valida que o usuário é `Administrador` daquele CNPJ, **criptografa o `Access Token`** usando a função `encryptSensitive()` (AES-256-GCM já pronta nas linhas `89–95` de `server.js`!) e grava na coleção privada `company_payment_secrets/{cnpjDigits}` (inacessível pelo front-end), gravando apenas a `mpPublicKey` (pública) em `companies/{cnpjDigits}`.
     - No endpoint de criação de pagamento (`/mp-api/v1/payments`), o servidor lê `req.body.companyCnpj` (ou `metadata.companyCnpj`):
       - Se for pagamento de **Plano/Upgrade do GESTE**, usa o `MP_ACCESS_TOKEN` do **dono da plataforma**.
       - Se for **compra em uma loja específica**, busca `company_payment_secrets/{cnpjDigits}`, descriptografa com `decryptSensitive()` em memória e envia o pagamento para a API do Mercado Pago usando o token **daquela loja**!
  3. **Vitrine (`cPRODUTOS-CONTROLE/src/App.jsx`):**
     - Usa `activeCompany?.mpPublicKey || MP_PUBLIC_KEY` ao inicializar o SDK do Mercado Pago no cartão.
     - Envia `companyCnpj: activeCust.cnpj` no corpo da chamada para `/mp-api/v1/payments`.
  4. **Segurança (`firestore.rules`):** manter `company_payment_secrets/{cnpj}` bloqueado para leitura/escrita do cliente (`allow read, write: if false;`) — somente o `server.js` via Firebase Admin SDK acessa os tokens descriptografados!

#### Modelo B — Mercado Pago Marketplace / Split Automático (OAuth + Comissão por Venda)

Indicado se o comprador quiser **cobrar comissão automática** (ex.: 2% ou 5% sobre cada venda das lojas hospedadas):

1. No painel do Mercado Pago Developers, habilite o recurso **Marketplace** na aplicação principal da plataforma.
2. Cada loja clica em **"Conectar minha conta Mercado Pago"** (fluxo OAuth oficial do Mercado Pago) — a loja autoriza com 1 clique sem precisar copiar tokens manualmente!
3. O Mercado Pago devolve um `access_token` + `refresh_token` daquela loja para o seu `server.js` (salvos criptografados em `company_payment_secrets/{cnpjDigits}`).
4. Ao criar cada pagamento em `server.js`, envia-se o `access_token` da loja **junto com o campo `application_fee`** (valor da comissão da plataforma). O Mercado Pago faz o **split automático na hora**: a comissão cai na conta do dono do GESTE e o restante cai direto na conta bancária da loja!

---

## 5. Como Trocar o Firebase (Banco de Dados e Login) para a Conta do Comprador

1. Crie um novo projeto em **https://console.firebase.google.com**.
2. Ative **Authentication** → *Métodos de login*: ative **E-mail/senha** e **Google**.
3. Em **Authentication → Configurações → Domínios autorizados**, adicione:
   - Seu domínio principal da loja (ex.: `sualoja.com.br`)
   - Seu subdomínio do painel (ex.: `painel.sualoja.com.br`)
4. Ative **Firestore Database** em modo de produção, vá em **Regras**, cole o conteúdo completo de `firestore.rules` e clique em **Publicar**.
5. Em **Configurações do Projeto → Seus aplicativos → Web**, copie o objeto `firebaseConfig` e cole em:
   - `frontend/src/firebase.js` (linhas `5–13`)
   - `cPRODUTOS-CONTROLE/src/firebase.js` (linhas `5–13`)
6. Em **Configurações do Projeto → Contas de serviço → Gerar nova chave privada**, baixe o `.json` e cole o conteúdo na variável **`FIREBASE_SERVICE_ACCOUNT_JSON`** no Render (isso ativa os e-mails HTML personalizados de redefinição de senha + troca segura de e-mail pelo Administrador).
7. Atualize o ID do projeto Firebase (`controle-1bc41` → seu novo `projectId`) em:
   - `android-apps/geste-loja/src/com/geste/loja/NotificationJobService.java` (linha `17`)
   - `android-apps/geste-gestao/src/com/geste/gestao/NotificationJobService.java` (linha `17`)
   - `scripts/archiveToSheets.js` (linha `10`)

---

## 6. Como Trocar os E-mails Transacionais (EmailJS)

O projeto usa **EmailJS** para enviar códigos OTP de 6 dígitos, e-mails personalizados de redefinição de senha, recibos de compra e mensagens de suporte.

1. Crie uma conta em **https://www.emailjs.com**.
2. Conecte seu serviço de e-mail (Gmail, SMTP próprio ou Zoho) e anote o **Service ID**.
3. Crie um template HTML contendo:
   - **To Email:** `{{to_email}}`
   - **Subject:** `{{subject}}`
   - **Content (HTML):** `{{{html_message}}}` *(com 3 chaves para renderizar o HTML completo!)*
4. Anote o **Template ID** e sua **Public Key** (*Account → General*).
5. Faça um *Localizar e Substituir* em `frontend/src/App.jsx` e `cPRODUTOS-CONTROLE/src/App.jsx`:
   - `service_n2k30o9` → seu **Service ID**
   - `template_tht2nks` → seu **Template ID**
   - `mNLHg4WMPI_KmzA8c` → sua **Public Key**

---

## 7. Hospedagem, Domínio Próprio e Subdomínios Automáticos (`*.seudominio.com.br`)

### 7.1. Serviços no Render (2 deploys independentes)
1. **GESTE Gestão (Static Site no Render):**
   - Repositório: raiz do projeto (`Meucontrole`)
   - Root Directory: `frontend`
   - Build Command: `npm install && npm run build`
   - Publish Directory: `dist`
   - Custom Domain: `painel.seudominio.com.br`
2. **GESTE Loja + API (Web Service Node no Render):**
   - Repositório: pasta `cPRODUTOS-CONTROLE`
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Custom Domain: `seudominio.com.br` e `www.seudominio.com.br`

### 7.2. Variáveis de Ambiente obrigatórias no Web Service da Loja/API (Render)

| Variável | Obrigatória? | Para que serve |
| :--- | :---: | :--- |
| `MP_ACCESS_TOKEN` | Sim | Token de produção do Mercado Pago (gera PIX e processa Cartão). |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Sim | JSON da conta de serviço Firebase Admin (e-mail bonito de nova senha + troca segura de e-mail). |
| `DATA_ENCRYPTION_KEY` | Sim | Chave secreta forte (32+ caracteres) usada para criptografia AES-256-GCM (LGPD). |
| `MP_WEBHOOK_SECRET` | Recomendada | Valida assinatura criptográfica dos webhooks do Mercado Pago. |
| `NODE_ENV` | Recomendada | Defina como `production` para forçar HTTPS. |

### 7.3. Subdomínios automáticos por loja (`https://nomedaloja.seudominio.com.br`) via Cloudflare Gratuita

1. Adicione seu domínio na **Cloudflare (plano Free)** e aponte os 2 Nameservers no seu registrador (ex.: Registro.br).
2. Configure estes 4 registros em **DNS → Records**:
   - `seudominio.com.br` → `A` → `216.24.57.1` (**Apenas DNS / nuvem cinza**)
   - `www` → `CNAME` → `<seu-servico-loja>.onrender.com` (**Apenas DNS / nuvem cinza**)
   - `painel` → `CNAME` → `<seu-servico-painel>.onrender.com` (**Apenas DNS / nuvem cinza**)
   - `*` → `AAAA` → `100::` (**Proxiado / nuvem LARANJA**)
3. Em **Workers & Pages**, crie o Worker `geste-subdominios` apontando `*.seudominio.com.br/*` (exceto `www` e `painel`) para `<seu-servico-loja>.onrender.com`, mantendo o subdomínio da loja na barra do navegador.
4. No código (`cPRODUTOS-CONTROLE/server.js`, `frontend/src/App.jsx`, `cPRODUTOS-CONTROLE/src/App.jsx`), substitua `geste.app.br` e `painel.geste.app.br` pelo seu novo domínio.

---

## 8. Como Personalizar e Recompilar os Aplicativos Android (`.APK`)

Os dois aplicativos nativos ficam em `android-apps/` e não precisam de Android Studio aberto — o script `build-apks.ps1` compila, assina e já copia os APKs prontos para download no site!

### Pré-requisitos na máquina Windows
- **JDK 11+** (`javac` e `keytool` no PATH)
- **Android SDK 35** (`build-tools\35.0.0` e `platforms\android-35\android.jar` instalados em `%LOCALAPPDATA%\Android\Sdk`)
- **Python 3** com biblioteca `Pillow` (`pip install pillow`)

### O que alterar antes de compilar para sua marca
1. **Ícones e Splash Screen:** substitua `frontend/src/assets/logo.jpg` e `cPRODUTOS-CONTROLE/src/assets/logo.jpg` pela sua logo.
2. **GESTE Gestão (`android-apps/geste-gestao/`):**
   - `AndroidManifest.xml`: altere `android:label`, `versionCode`, `versionName` e os hosts em `<intent-filter>`.
   - `src/com/geste/gestao/MainActivity.java`: altere `APP_URL` para `https://painel.seudominio.com.br/`.
   - `src/com/geste/gestao/NotificationJobService.java`: atualize o `projectId` do Firestore na URL REST.
3. **GESTE Loja (`android-apps/geste-loja/`):**
   - `AndroidManifest.xml`: altere `android:label`, `versionCode`, `versionName` e os hosts (`seudominio.com.br` e `*.seudominio.com.br`).
   - `src/com/geste/loja/MainActivity.java`: altere `APP_URL` para `https://seudominio.com.br/`.
   - `src/com/geste/loja/NotificationJobService.java`: atualize o `projectId` do Firestore na URL REST.
4. **Assinatura própria:** em `android-apps/build-apks.ps1` (linhas `13–15`), personalize `$KeyAlias`, `$KeyPass` e o `-dname` da empresa. Se `geste-release.jks` ainda não existir, o próprio script gera um certificado novo na primeira execução! *(Guarde esse `.jks` em local seguro — ele é obrigatório para publicar atualizações futuras do app sem pedir desinstalação.)*
5. **Compilar tudo em 1 comando:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File "android-apps\build-apks.ps1"
   ```
   Os APKs assinados são copiados automaticamente para `frontend/public/GESTE-Gestao.apk` e `cPRODUTOS-CONTROLE/public/GESTE-Loja.apk`.

---

## 9. Checklist Final de Go-Live (Para o Comprador)

- [ ] Projeto Firebase próprio criado + Auth (E-mail e Google) ativado + `firestore.rules` publicado
- [ ] `firebaseConfig` atualizado em `frontend/src/firebase.js` e `cPRODUTOS-CONTROLE/src/firebase.js`
- [ ] Conta Mercado Pago de produção criada (`MP_ACCESS_TOKEN` no Render + `MP_PUBLIC_KEY` em `cPRODUTOS-CONTROLE/src/App.jsx`)
- [ ] Variáveis `FIREBASE_SERVICE_ACCOUNT_JSON` e `DATA_ENCRYPTION_KEY` salvas no Render
- [ ] Credenciais EmailJS atualizadas nos dois front-ends
- [ ] Domínio próprio e Cloudflare Worker configurados (`seudominio.com.br`, `painel.seudominio.com.br` e `*.seudominio.com.br`)
- [ ] Domínios adicionados em *Firebase Console → Authentication → Domínios autorizados*
- [ ] Logo, cores e valores dos planos (`GESTE_PLANS`) personalizados
- [ ] APKs recompilados com certificado `.jks` próprio via `android-apps\build-apks.ps1`
- [ ] Teste completo realizado: cadastro com OTP → criação de loja → acesso via subdomínio → compra PIX real → alerta no painel + notificação no celular!
