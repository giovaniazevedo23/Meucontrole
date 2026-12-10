/**
 * pdfExport.js
 * 
 * Utilitário para exportar dados como arquivo PDF usando jsPDF + AutoTable.
 * 
 * Dependências: npm install jspdf jspdf-autotable
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Exporta um array de objetos para um arquivo .pdf com tabela formatada.
 * 
 * @param {Array<Object>} data      - Dados a exportar
 * @param {string}        title     - Título do relatório
 * @param {string}        filename  - Nome do arquivo (sem extensão)
 * @param {Object}        options   - Opções extras (opcional)
 */
export function exportToPdf(data, title = 'Relatório', filename = 'relatorio', options = {}) {
  if (!data || data.length === 0) {
    alert('Não há dados para exportar.');
    return;
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // ── Cabeçalho visual ──────────────────────────────────────
  doc.setFillColor(26, 115, 232); // azul Google
  doc.rect(0, 0, 297, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 14, 14);

  // Data de geração no canto direito
  const now = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Gerado em: ${now}`, 297 - 14, 14, { align: 'right' });

  // ── Tabela ────────────────────────────────────────────────
  const headers = Object.keys(data[0]);
  const rows = data.map(row => headers.map(h => {
    const val = row[h];
    if (val == null) return '';
    // Formata datas ISO para DD/MM/YYYY
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) {
      return new Date(val).toLocaleDateString('pt-BR');
    }
    // Formata números como moeda se o header contiver certas palavras
    if (typeof val === 'number' && /valor|price|total|vlr/i.test(h)) {
      return val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    return String(val);
  }));

  autoTable(doc, {
    startY: 26,
    head: [headers],
    body: rows,
    theme: 'striped',
    headStyles: {
      fillColor: [26, 115, 232],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 7,
      textColor: [30, 30, 30],
    },
    alternateRowStyles: {
      fillColor: [240, 246, 255],
    },
    styles: {
      cellPadding: 2,
      overflow: 'linebreak',
    },
    margin: { top: 26, left: 14, right: 14 },
    ...options,
  });

  // ── Rodapé com número de página ────────────────────────────
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(150);
    doc.text(
      `Página ${i} de ${totalPages}`,
      297 / 2, 205,
      { align: 'center' }
    );
  }

  doc.save(`${filename}.pdf`);
}

/**
 * Gera um comprovante profissional em PDF (A4 Retrato) para uma Ordem de Serviço (OS).
 */
export function exportServiceOrderPdf(os, companyName = 'GESTE', companyCnpj = '') {
  if (!os) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const osCode = os.osNumber || `OS-${String(os.id || '').slice(-6).toUpperCase()}`;

  // Cabeçalho escuro com destaque laranja GESTE
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setFillColor(249, 115, 22);
  doc.rect(0, 29, 210, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`ORDEM DE SERVIÇO · ${osCode}`, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${companyName || 'GESTE'}${companyCnpj ? ` · CNPJ: ${companyCnpj}` : ''}`, 14, 21);
  doc.text(`Origem: ${os.origin || 'Presencial'}  |  Status: ${os.status || 'Agendada'}`, 196, 14, { align: 'right' });
  const createdStr = os.createdAt ? new Date(os.createdAt).toLocaleString('pt-BR') : new Date().toLocaleString('pt-BR');
  doc.text(`Emitida em: ${createdStr}`, 196, 21, { align: 'right' });

  // Bloco 1: Dados do Cliente
  let y = 40;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Dados do Cliente', 14, y);
  y += 4;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 42 } },
    body: [
      ['Nome do Cliente', os.customerName || 'Não informado'],
      ['Telefone / WhatsApp', os.customerPhone || 'Não informado'],
      ['E-mail', os.customerEmail || 'Não informado'],
      ['CPF / Documento', os.customerCpf || 'Não informado'],
      ['Endereço', os.customerAddress || 'Não informado'],
    ],
    margin: { left: 14, right: 14 },
  });

  // Bloco 2: Produto, Serviço & Agendamento
  y = (doc.lastAutoTable?.finalY || y + 40) + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Detalhamento do Serviço e Produto', 14, y);
  y += 4;
  const schedLabel = os.scheduledDate
    ? `${os.scheduledDate.split('-').reverse().join('/')}${os.scheduledTime ? ` às ${os.scheduledTime}` : ''}`
    : (os.scheduledTime || 'A combinar');
  const valorFmt = Number(os.totalValue || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 42 } },
    body: [
      ['Produto / Item', os.productName || 'Serviço Avulso'],
      ['Serviço Ofertado', os.serviceName || 'Serviço Técnico'],
      ['Detalhamento', os.serviceDetails || os.notes || 'Sem observações adicionais'],
      ['Agendamento', schedLabel],
      ['Técnico / Responsável', os.technician || os.salesperson || 'Equipe da Loja'],
      ['Forma de Pagamento', `${os.paymentMethod || 'Pagamento na Hora'} — ${os.paymentStatus || 'A Receber na Hora'}`],
      ['Valor Total', valorFmt],
    ],
    margin: { left: 14, right: 14 },
  });

  // Linhas de Assinatura
  const sigY = Math.min(265, (doc.lastAutoTable?.finalY || 180) + 32);
  doc.setDrawColor(148, 163, 184);
  doc.line(18, sigY, 94, sigY);
  doc.line(116, sigY, 192, sigY);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Assinatura do Cliente', 56, sigY + 5, { align: 'center' });
  doc.text(`Responsável (${companyName || 'Loja'})`, 154, sigY + 5, { align: 'center' });

  doc.save(`${osCode.replace(/[^A-Za-z0-9-_]/g, '_')}.pdf`);
}
