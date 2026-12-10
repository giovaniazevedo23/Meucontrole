/**
 * SCRIPT COMPLETO - GESTE API SEGURA -> GOOGLE SHEETS (LGPD & MULTI-CAMADA)
 *
 * COMO CONFIGURAR EM 30 SEGUNDOS (PARA PARAR ERROS DE PERMISSÃO 403):
 * 1. No painel do Render (serviço GESTE Loja / API), adicione em Environment:
 *      SHEETS_SYNC_TOKEN = uma_senha_forte_criada_por_voce (ex.: geste_sheets_2026_x9K2mP)
 * 2. No Google Sheets, abra Extensões > Apps Script, cole este código completo e salve.
 * 3. No Apps Script, vá em Configurações do Projeto (engrenagem à esquerda) >
 *    Propriedades de script > Adicionar propriedade de script:
 *      Propriedade: SHEETS_SYNC_TOKEN
 *      Valor:       (cole exatamente o mesmo valor colocado no Render)
 *    (Opcional) Propriedade: COMPANY_CNPJ  -> para filtrar uma única empresa específica
 * 4. Execute a função "arquivarDados" uma vez para autorizar e configure seu Acionador (Cron).
 *
 * SEGURANÇA LGPD:
 * - Os dados nunca são lidos anonimamente do Firestore (o banco permanece 100% blindado).
 * - O servidor GESTE entrega somente dados pré-mascarados (CPF mascarado, telefone mascarado,
 *   endereço resumido e ZERO senhas ou dicas de senha na planilha).
 */

const CONFIG = {
  apiUrl: "https://geste.app.br/api/sheets/sync-snapshot",

  // Abas mapeadas dinamicamente
  abaDeals: "Vendas Arquivadas",
  abaMovements: "Movimentacoes Antigas",
  abaClientes: "Clientes",
  abaCompras: "Compras finalizadas",
  abaEstoque: "Estoque atual",
  abaPedidos: "Pedidos vitrine",
  abaServicos: "Ordens de Servico",

  // Abas especiais (Matrizes ou layouts diferenciados)
  abaFinancas: "TABELAS DE FINANÇAS E CRESCIMENTO",
  abaVendas: "Vendas e controle",
  abaIndicadores: "Indicadores"
};

// Mapeador Inteligente de Títulos de Colunas (LGPD: sem coluna de senha aberta)
const DIRETORIO_DE_CAMPOS = {
  // Dados de Clientes / Usuários (já mascarados pelo servidor)
  "NOME": ["name", "client", "customerName"],
  "USUARIO": ["client", "name"],
  "CLIENTE": ["client", "customerName", "supplier"],
  "CPF": ["cpf", "customerCpf"],
  "N° TELEFONE": ["phone", "customerPhone"],
  "N° DE TELEFONE": ["phone", "customerPhone"],
  "N° DE TEEFONE": ["phone", "customerPhone"],
  "TELEFONE": ["phone", "customerPhone"],
  "EMAIL": ["email", "customerEmail"],
  "E-MAIL": ["email", "customerEmail"],
  "ULTIMO ACESSO": ["lastLoginAt", "updatedAt", "createdAt"],
  "ÚLTIMO ACESSO": ["lastLoginAt", "updatedAt", "createdAt"],
  "DATA DE NASCIMENTO": ["birthDate", "birthday"],
  "COMPRAS": ["totalPurchases", "purchases"],
  "ENDEREÇO": ["address", "fullAddress"],

  // Produtos / Vendas / Estoque / OS
  "PRODUTO": ["name", "productName"],
  "SERVIÇO": ["serviceName"],
  "SERVICO": ["serviceName"],
  "N° OS": ["osNumber"],
  "OS": ["osNumber"],
  "ORIGEM": ["origin", "source"],
  "AGENDAMENTO": ["agendamentoStr"],
  "SKU": ["sku"],
  "PREÇO UNIT.": ["price", "unitPrice"],
  "PREÇO": ["price", "value", "totalValue", "total"],
  "VALOR": ["totalValue", "value", "price"],
  "LOCALIZAÇÃO": ["location"],
  "QUANTIDADE": ["quantity", "qtdTotal"],
  "ITEM COMPRADO": ["itensStr", "productName"],
  "STATUS": ["stockStatus", "status"],

  // Pedidos e Metadados
  "DATA E HORA DO PEDIDO": ["date", "createdAt"],
  "DATA E HORA": ["date", "createdAt", "issueDate"],
  "DATA": ["dateStr"],
  "HORA": ["timeStr"],
  "VENDEDOR ESCOLHIDO": ["salesperson"],
  "VENDEDOR ESCLHIDO": ["salesperson"],
  "VENDEDOR": ["user", "salesperson", "technician"],
  "TÉCNICO": ["technician"],
  "PRAZO DE ENTREGA": ["deliveryDays"],
  "STATUS DE ENTREGA": ["shippingStatus", "status"],
  "STATUS PAGAMENTO": ["paymentStatus"],
  "METODO DE PAGAMENTO": ["paymentMethod", "checkoutMethod"],
  "LOCAL DA COMPRA": ["localComp"],
  "LOCAL DE VENDA": ["localComp"],
  "TIPO": ["type"],
  "MOTIVO": ["reason"],
  "SITUAÇÃO": ["status"],
  "N° DO PROTOCOLO": ["id", "osNumber"],
  "CODIGO DA NOTA FISCAL": ["document"]
};

// ============================================================
//  WEB APP - doGet: serve dados sanitizados para o painel
// ============================================================

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const nomeDaAba = params.aba || null;

  try {
    const props = PropertiesService.getScriptProperties();
    const webAppToken = (props.getProperty("SHEETS_WEBAPP_TOKEN") || "").trim();
    if (webAppToken && params.token !== webAppToken) {
      return ContentService
        .createTextOutput(JSON.stringify({ success: false, error: "Acesso não autorizado." }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const resultado = {};
    const todasAsAbas = [
      CONFIG.abaDeals, CONFIG.abaMovements, CONFIG.abaClientes,
      CONFIG.abaCompras, CONFIG.abaEstoque, CONFIG.abaPedidos,
      CONFIG.abaServicos, CONFIG.abaFinancas, CONFIG.abaVendas, CONFIG.abaIndicadores
    ];

    if (nomeDaAba) {
      resultado[nomeDaAba] = lerAba(ss, nomeDaAba);
    } else {
      todasAsAbas.forEach(function (aba) { resultado[aba] = lerAba(ss, aba); });
    }

    return ContentService
      .createTextOutput(JSON.stringify({ success: true, data: resultado }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ success: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function lerAba(ss, nomeAba) {
  const sheet = ss.getSheetByName(nomeAba);
  if (!sheet) return [];
  const dados = sheet.getDataRange().getValues();
  if (dados.length < 2) return [];
  const cabecalhos = dados[0];
  return dados.slice(1).map(function (linha) {
    const obj = {};
    cabecalhos.forEach(function (col, i) {
      const colUpper = String(col || "").trim().toUpperCase();
      // Nunca devolve colunas antigas de senha caso existam na planilha
      if (colUpper.indexOf("SENHA") !== -1) return;
      let valor = linha[i];
      if (valor instanceof Date) valor = valor.toISOString();
      obj[col] = valor;
    });
    return obj;
  });
}

// ============================================================
//  BUSCA ÚNICA AUTENTICADA NO SERVIDOR GESTE (SEM ERRO 403!)
// ============================================================

function buscarSnapshotSeguro() {
  const props = PropertiesService.getScriptProperties();
  const token = (props.getProperty("SHEETS_SYNC_TOKEN") || "").trim();
  const companyCnpj = (props.getProperty("COMPANY_CNPJ") || "").trim();

  if (!token) {
    throw new Error(
      "Propriedade SHEETS_SYNC_TOKEN não configurada! Vá em Configurações do Projeto > Propriedades de script no Apps Script e adicione SHEETS_SYNC_TOKEN com o mesmo valor do Render."
    );
  }

  const resp = UrlFetchApp.fetch(CONFIG.apiUrl, {
    method: "post",
    contentType: "application/json",
    headers: {
      "X-Sheets-Sync-Token": token
    },
    payload: JSON.stringify({ companyCnpj: companyCnpj }),
    muteHttpExceptions: true
  });

  const statusCode = resp.getResponseCode();
  const bodyText = resp.getContentText();
  let json = {};
  try { json = JSON.parse(bodyText); } catch (e) { json = {}; }

  if (statusCode !== 200 || !json.ok || !json.collections) {
    throw new Error("Falha ao sincronizar com GESTE (HTTP " + statusCode + "): " + (json.error || bodyText.slice(0, 200)));
  }

  return json.collections;
}

// ============================================================
//  FUNÇÃO PRINCIPAL — configure esta no Acionador (Cron)
// ============================================================

function arquivarDados() {
  Logger.log("=== Iniciando sincronização segura GESTE -> Google Sheets ===");

  const cols = buscarSnapshotSeguro();
  const deals = cols.deals || [];
  const movements = cols.movements || [];
  const customers = cols.customers || [];
  const orders = cols.orders || [];
  const items = cols.items || [];
  const expenses = cols.expenses || [];
  const pageViews = cols.pageViews || [];
  const serviceOrders = cols.service_orders || [];

  const customersMap = construirMapaClientes(customers);

  // Abas Dinâmicas Baseadas em Colunas (sem apagar dados do Firestore)
  processarAbaComDados("deals", CONFIG.abaPedidos, deals, function (doc) { return doc.source === "vitrine"; }, customersMap);
  processarAbaComDados("deals", CONFIG.abaDeals, deals, function (doc) { return doc.status === "Ganho"; }, customersMap);
  processarAbaComDados("movements", CONFIG.abaMovements, movements, function () { return true; }, customersMap);
  processarAbaComDados("customers", CONFIG.abaClientes, customers, function () { return true; }, customersMap);
  processarAbaComDados("orders", CONFIG.abaCompras, orders, function (doc) { return doc.status === "Recebido"; }, customersMap);
  processarAbaComDados("items", CONFIG.abaEstoque, items, function () { return true; }, customersMap);
  processarAbaComDados("service_orders", CONFIG.abaServicos, serviceOrders, function () { return true; }, customersMap);

  // Abas Especiais / Matrizes
  atualizarFinancasCrescimento(expenses, deals, orders, pageViews);
  atualizarVendasControle(deals, expenses, customers);
  atualizarIndicadores(items, deals);

  Logger.log("=== Sincronização concluída com sucesso ===");
}

function construirMapaClientes(customers) {
  const map = {};
  (customers || []).forEach(function (c) {
    if (c.cpf) map[c.cpf] = c;
    if (c.email) map[String(c.email).toLowerCase()] = c;
    if (c.name) map[String(c.name).toLowerCase()] = c;
  });
  return map;
}

function processarAbaComDados(collectionName, abaNome, docs, filterFn, customersMap) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(abaNome);
    if (!sheet) {
      Logger.log("Aba opcional não encontrada (ignorada): " + abaNome);
      return;
    }

    const lastCol = sheet.getLastColumn();
    if (lastCol < 1) return;
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    if (!headers || headers.length === 0) return;

    const linhas = [];
    (docs || []).forEach(function (rawDoc) {
      const fDoc = enriquecerDados(collectionName, Object.assign({}, rawDoc), customersMap);
      if (filterFn && !filterFn(fDoc)) return;
      const novaLinha = headers.map(function (headerStr) {
        return resolverCampo(fDoc, headerStr);
      });
      linhas.push(novaLinha);
    });

    // Reescrita em lote (10x mais rápida e evita timeout do Google Apps Script!)
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    }
    if (linhas.length > 0) {
      sheet.getRange(2, 1, linhas.length, lastCol).setValues(linhas);
    }

    Logger.log("Sincronizado [" + collectionName + "] -> Aba [" + abaNome + "] (" + linhas.length + " linhas)");
  } catch (e) {
    Logger.log("Erro ao atualizar aba " + abaNome + ": " + e.message);
  }
}

function enriquecerDados(col, doc, customersMap) {
  if (col === "deals" || col === "orders" || col === "movements") {
    const cMap = customersMap || {};
    let customer = null;
    if (doc.customerEmail && cMap[String(doc.customerEmail).toLowerCase()]) {
      customer = cMap[String(doc.customerEmail).toLowerCase()];
    } else if (doc.customerCpf && cMap[doc.customerCpf]) {
      customer = cMap[doc.customerCpf];
    } else if (doc.client && cMap[String(doc.client).toLowerCase()]) {
      customer = cMap[String(doc.client).toLowerCase()];
    }

    if (customer) {
      doc.email = doc.email || doc.customerEmail || customer.email || "";
      doc.cpf = doc.cpf || doc.customerCpf || customer.cpf || "";
      doc.phone = doc.phone || customer.phone || "";
      doc.lastLoginAt = doc.lastLoginAt || customer.lastLoginAt || "";
      doc.address = doc.address || customer.address || "";
      doc.birthDate = doc.birthDate || customer.birthDate || "";
    }

    let prods = [];
    try {
      prods = typeof doc.products === "string" ? JSON.parse(doc.products || "[]") : (doc.products || []);
    } catch (e) { prods = []; }
    doc.qtdTotal = prods.reduce(function (acc, p) { return acc + Number(p.quantity || 0); }, 0);
    doc.itensStr = prods.map(function (p) { return p.quantity + "x " + p.name + " (SKU: " + (p.sku || "-") + ")"; }).join(" | ");
    doc.deliveryDays = doc.deliveryDays || prods.reduce(function (acc, p) { return Math.max(acc, Number(p.deliveryDays || 3)); }, 3);
    doc.localComp = (doc.source === "vitrine") ? "Online" : (doc.location || "Físico");

    try {
      const d = new Date(doc.date || doc.createdAt);
      if (!isNaN(d.getTime())) {
        doc.dateStr = d.toLocaleDateString("pt-BR");
        doc.timeStr = d.toLocaleTimeString("pt-BR");
      }
    } catch (e) { }
  }

  if (col === "service_orders") {
    doc.agendamentoStr = doc.scheduledDate
      ? doc.scheduledDate.split("-").reverse().join("/") + (doc.scheduledTime ? " às " + doc.scheduledTime : "")
      : (doc.scheduledTime || "A combinar");
  }

  if (col === "items") {
    const qtd = Number(doc.quantity || 0);
    if (qtd <= 5) doc.stockStatus = "Estoque Crítico";
    else if (qtd <= 20) doc.stockStatus = "Estoque Baixo";
    else doc.stockStatus = "Em Estoque";
  }

  return doc;
}

function resolverCampo(fDoc, headerStr) {
  const headerUpper = String(headerStr || "").trim().toUpperCase();
  if (!headerUpper || headerUpper.indexOf("SENHA") !== -1) return "Protegido (LGPD)";

  const keysToTry = DIRETORIO_DE_CAMPOS[headerUpper] || [];
  for (let i = 0; i < keysToTry.length; i++) {
    const k = keysToTry[i];
    if (fDoc[k] !== undefined && fDoc[k] !== null && fDoc[k] !== "") {
      return fDoc[k];
    }
  }

  const plainHeader = String(headerStr || "").toLowerCase().trim();
  for (let key in fDoc) {
    if (key.toLowerCase() === plainHeader) {
      return fDoc[key];
    }
  }
  return "";
}

// ============================================================
//  MATRIZES ESPECIAIS (Finanças, Vendas e Indicadores)
// ============================================================

function atualizarFinancasCrescimento(expenses, deals, orders, pageViews) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.abaFinancas);
    if (!sheet) return;

    const mesesLabels = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
    const currentYear = new Date().getFullYear();

    const dadosMensais = mesesLabels.map(function (mes, index) {
      const obj = { lucro: 0, despesas: 0, vendas: 0, pedidos: 0, clientes: 0, acessos: 0 };
      const isInMonth = function (dateStr) {
        if (!dateStr) return false;
        const d = new Date(dateStr);
        return !isNaN(d.getTime()) && d.getMonth() === index && d.getFullYear() === currentYear;
      };

      const mesExpenses = (expenses || []).filter(function (e) { return isInMonth(e.dueDate) || isInMonth(e.date) || isInMonth(e.createdAt); });
      obj.despesas = mesExpenses.reduce(function (sum, e) { return sum + (Number(e.amount || e.value) || 0); }, 0);

      const mesDeals = (deals || []).filter(function (d) { return d.status === "Ganho" && (isInMonth(d.updatedAt) || isInMonth(d.date) || isInMonth(d.createdAt)); });
      const mesOrders = (orders || []).filter(function (o) { return isInMonth(o.date) || isInMonth(o.createdAt); });
      obj.pedidos = mesOrders.length > 0 ? mesOrders.length : mesDeals.length;

      obj.vendas = mesDeals.reduce(function (sum, d) { return sum + (Number(d.value) || 0); }, 0);
      if (obj.vendas === 0) {
        obj.vendas = mesOrders.reduce(function (sum, o) { return sum + (Number(o.total) || 0); }, 0);
      }
      obj.lucro = obj.vendas - obj.despesas;

      const uniqueClients = {};
      mesOrders.forEach(function (o) { const k = o.customerCpf || o.customerName; if (k) uniqueClients[k] = true; });
      mesDeals.forEach(function (d) { const k = d.customerCpf || d.client; if (k) uniqueClients[k] = true; });
      obj.clientes = Object.keys(uniqueClients).length;

      obj.acessos = (pageViews || []).filter(function (v) { return isInMonth(v.timestamp); }).length;
      return obj;
    });

    const lastCol = sheet.getLastColumn();
    if (lastCol < 2) return;
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const firstCol = sheet.getRange(1, 1, Math.max(10, sheet.getLastRow()), 1).getValues().map(function (r) {
      return String(r[0] || "").toUpperCase().trim();
    });

    const updateMatrixRow = function (rowLabel, metricKey) {
      const rowIndex = firstCol.findIndex(function (val) { return val.indexOf(rowLabel) !== -1; });
      if (rowIndex === -1) return;
      headers.forEach(function (h, colIndex) {
        if (colIndex === 0) return;
        const mesIndex = mesesLabels.indexOf(String(h || "").toUpperCase().trim());
        if (mesIndex !== -1) {
          sheet.getRange(rowIndex + 1, colIndex + 1).setValue(dadosMensais[mesIndex][metricKey]);
        }
      });
    };

    updateMatrixRow("LUCRO", "lucro");
    updateMatrixRow("DESPESA", "despesas");
    updateMatrixRow("VENDA", "vendas");
    updateMatrixRow("PEDIDO", "pedidos");
    updateMatrixRow("CLIENTE", "clientes");
    updateMatrixRow("ACESS", "acessos");

    Logger.log("Finanças e Crescimento (Matriz) atualizada.");
  } catch (e) {
    Logger.log("Erro financas matriz: " + e.message);
  }
}

function atualizarVendasControle(deals, expenses, customers) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.abaVendas);
    if (!sheet) return;

    const ganhos = (deals || []).filter(function (d) { return d.status === "Ganho"; });
    const contasPagar = (expenses || []).filter(function (e) { return e.status === "Pendente"; }).reduce(function (s, e) { return s + Number(e.amount || 0); }, 0);
    const salesGoal = 30500;

    const rows = ganhos.map(function (d) {
      let totalPecasPedido = 0;
      let produtosPedidoStr = "";
      try {
        const prods = typeof d.products === "string" ? JSON.parse(d.products) : (d.products || []);
        totalPecasPedido = prods.reduce(function (acc, p) { return acc + Number(p.quantity || 0); }, 0);
        produtosPedidoStr = prods.map(function (p) { return p.quantity + "x " + p.name; }).join(", ");
      } catch (e) { }

      const valorPedido = Number(d.value || 0);
      const percentualPedido = salesGoal > 0 ? ((valorPedido / salesGoal) * 100).toFixed(3) + "%" : "0%";

      let aniversariante = "";
      const clientName = d.client ? String(d.client).toLowerCase() : "";
      const clientCpf = d.customerCpf || d.cpf || "";
      const customerRow = (customers || []).find(function (c) {
        return (c.cpf && c.cpf === clientCpf) || (c.name && String(c.name).toLowerCase() === clientName);
      });
      if (customerRow && customerRow.birthDate) {
        try {
          const dt = new Date(customerRow.birthDate + "T12:00:00");
          if (!isNaN(dt.getTime())) aniversariante = dt.toLocaleDateString("pt-BR");
        } catch (e) { }
      }

      return [1, contasPagar, d.client || "", aniversariante, salesGoal, percentualPedido, totalPecasPedido, produtosPedidoStr];
    });

    const lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, Math.max(8, sheet.getLastColumn())).clearContent();
    if (rows.length > 0) sheet.getRange(2, 1, rows.length, 8).setValues(rows);
  } catch (e) {
    Logger.log("Erro vendas controle: " + e.message);
  }
}

function atualizarIndicadores(items, deals) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.abaIndicadores);
    if (!sheet) return;

    const ganhos = (deals || []).filter(function (d) { return d.status === "Ganho"; });
    const vendidoPorSku = {};
    ganhos.forEach(function (d) {
      try {
        const prods = typeof d.products === "string" ? JSON.parse(d.products) : (d.products || []);
        prods.forEach(function (p) {
          if (!p.sku) return;
          if (!vendidoPorSku[p.sku]) vendidoPorSku[p.sku] = { qtd: 0, valor: 0, nome: p.name };
          vendidoPorSku[p.sku].qtd += Number(p.quantity || 0);
          vendidoPorSku[p.sku].valor += Number(p.quantity || 0) * Number(p.price || 0);
        });
      } catch (e) { }
    });

    const rows = [];
    const skusSorted = Object.keys(vendidoPorSku).sort(function (a, b) { return vendidoPorSku[b].qtd - vendidoPorSku[a].qtd; });
    skusSorted.forEach(function (sku) {
      const v = vendidoPorSku[sku];
      const itemData = (items || []).find(function (i) { return i.sku === sku; });
      const estoqueAtual = itemData ? Number(itemData.quantity || 0) : 0;
      let acao = "Estoque Adequado";
      if (estoqueAtual <= 5) acao = "REPOSICAO IMEDIATA";
      else if (estoqueAtual <= 20) acao = "Monitorar Estoque";
      rows.push([v.nome, sku, v.qtd, v.valor, acao]);
    });

    (items || []).forEach(function (item) {
      if (vendidoPorSku[item.sku]) return;
      rows.push([item.name || "", item.sku || "", 0, 0, "Sem vendas"]);
    });

    const lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, Math.max(5, sheet.getLastColumn())).clearContent();
    if (rows.length > 0) sheet.getRange(2, 1, rows.length, 5).setValues(rows);
  } catch (e) {
    Logger.log("Erro indicadores: " + e.message);
  }
}
