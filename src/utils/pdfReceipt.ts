/**
 * Formatted PDF Summary Receipt Generator for Source AO Commercial Orders & RFQs
 * Uses jsPDF client-side generation for instant download without iframe popups.
 */

import { jsPDF } from 'jspdf';

export interface PdfOrderRecord {
  id: string;
  reference: string;
  status: string;
  status_path?: string;
  created_at: string;
  items: Array<{ name?: string; description?: string; specification?: string; quantity: number | string; unit?: string }>;
  delivery: { location: string; urgency: string; target_date?: string; notes?: string };
  contact: { name: string; company?: string; email?: string; phone?: string };
  timeline?: Array<{ status: string; timestamp: string; title_pt: string; description_pt: string }>;
  proposals?: Array<{ supplier_name: string; total_kz: number; lead_time_days: number; issued_at?: string }>;
}

/**
 * Normalize Unicode punctuation outside standard WinAnsi Latin-1 so built-in PDF fonts render cleanly.
 */
function sanitizePdfText(value: unknown): string {
  if (value === null || value === undefined) return '-';
  return String(value)
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u00B7/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, ' ')
    .trim();
}

function formatDatePt(iso?: string): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('pt-PT', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return sanitizePdfText(iso);
  }
}

export function exportOrderReceiptPdf(
  order: PdfOrderRecord,
  options?: { formReference?: string; notice?: string }
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 24) {
      doc.addPage();
      y = 18;
    }
  };

  // Top Header Band
  doc.setFillColor(15, 23, 42); // #0F172A
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('HMATIAS - SOURCE AO ANGOLA', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Comprovativo Resumo de Pedido Comercial / RFQ', margin, 21);

  doc.setFontSize(8.5);
  doc.text(`Emitido em: ${formatDatePt(new Date().toISOString())}`, pageWidth - margin, 14, { align: 'right' });
  doc.text('comercialhmatiasps.com/source-ao', pageWidth - margin, 21, { align: 'right' });

  y = 42;

  // Reference Banner Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('REFERENCIA OFICIAL RFQ', margin + 5, y + 7);
  doc.text('ESTADO ATUAL', margin + 78, y + 7);
  doc.text('DATA DE REGISTO', margin + 132, y + 7);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(sanitizePdfText(order.reference), margin + 5, y + 15);

  doc.setTextColor(3, 105, 161);
  doc.setFontSize(10);
  doc.text(sanitizePdfText(order.status.replace(/_/g, ' ').toUpperCase()), margin + 78, y + 15);

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(formatDatePt(order.created_at), margin + 132, y + 15);

  if (options?.formReference) {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Registo Formulario: ${sanitizePdfText(options.formReference)}`, margin + 5, y + 21);
  }

  y += 32;

  // Client & Delivery Grid
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Dados do Solicitante e Entrega', margin, y);
  y += 3;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  const colMid = margin + contentWidth / 2 + 2;
  doc.setFontSize(9);

  const drawField = (label: string, val: string, x: number, curY: number, maxW: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, curY);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(sanitizePdfText(val), maxW);
    doc.text(wrapped, x, curY + 4.5);
    return curY + 4.5 + wrapped.length * 4.5;
  };

  const leftY1 = drawField('Nome / Contacto', order.contact?.name || '-', margin, y, contentWidth / 2 - 6);
  const rightY1 = drawField('Local da Obra / Entrega', order.delivery?.location || '-', colMid, y, contentWidth / 2 - 6);
  y = Math.max(leftY1, rightY1) + 2;

  const leftY2 = drawField('Empresa', order.contact?.company || '-', margin, y, contentWidth / 2 - 6);
  const rightY2 = drawField(
    'Prazo / Urgencia',
    order.delivery?.target_date
      ? `${order.delivery.urgency || 'normal'} (${order.delivery.target_date})`
      : order.delivery?.urgency || 'normal',
    colMid,
    y,
    contentWidth / 2 - 6
  );
  y = Math.max(leftY2, rightY2) + 2;

  const leftY3 = drawField(
    'Telefone / Email',
    `${order.contact?.phone || '-'} | ${order.contact?.email || '-'}`,
    margin,
    y,
    contentWidth
  );
  y = leftY3 + 5;

  // Items / Order Specification
  checkPageBreak(30);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Descricao e Itens Solicitados', margin, y);
  y += 3;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  const itemsList = Array.isArray(order.items) && order.items.length > 0
    ? order.items
    : [{ name: 'Pedido Comercial', quantity: 1, unit: 'unid.' }];

  itemsList.forEach((item, idx) => {
    const title = sanitizePdfText(item.name || item.description || `Item ${idx + 1}`);
    const qty = `${sanitizePdfText(item.quantity ?? 1)} ${sanitizePdfText(item.unit || 'unid.')}`;
    const spec = item.specification ? sanitizePdfText(item.specification) : '';

    const titleLines = doc.splitTextToSize(`${idx + 1}. ${title}`, contentWidth - 40);
    const specLines = spec ? doc.splitTextToSize(`Especificacao: ${spec}`, contentWidth - 10) : [];
    const blockH = 5 + titleLines.length * 4.5 + specLines.length * 4.2 + 4;

    checkPageBreak(blockH);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, blockH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(titleLines, margin + 4, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(3, 105, 161);
    doc.text(`Qtd: ${qty}`, pageWidth - margin - 4, y + 5.5, { align: 'right' });

    if (specLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(specLines, margin + 4, y + 6 + titleLines.length * 4.5);
    }

    y += blockH + 3;
  });

  if (order.delivery?.notes) {
    const notesLines = doc.splitTextToSize(sanitizePdfText(order.delivery.notes), contentWidth - 8);
    const notesH = 8 + notesLines.length * 4.2;
    checkPageBreak(notesH);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(margin, y, contentWidth, notesH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text('NOTAS ADICIONAIS', margin + 4, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(notesLines, margin + 4, y + 9.5);
    y += notesH + 5;
  }

  // Commercial Proposals if issued
  if (Array.isArray(order.proposals) && order.proposals.length > 0) {
    checkPageBreak(28);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('3. Propostas Comerciais Emitidas', margin, y);
    y += 3;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;

    order.proposals.forEach((p) => {
      checkPageBreak(15);
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.roundedRect(margin, y, contentWidth, 12, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(6, 78, 59);
      doc.text(sanitizePdfText(p.supplier_name), margin + 4, y + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`Prazo de entrega estimado: ${sanitizePdfText(p.lead_time_days)} dias uteis`, margin + 4, y + 9.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`${Number(p.total_kz || 0).toLocaleString('pt-PT')} Kz`, pageWidth - margin - 4, y + 7.5, {
        align: 'right',
      });
      y += 15;
    });
  }

  // Validation Timeline
  if (Array.isArray(order.timeline) && order.timeline.length > 0) {
    checkPageBreak(28);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Historico de Acompanhamento', margin, y);
    y += 3;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;

    order.timeline.forEach((step) => {
      const descLines = doc.splitTextToSize(sanitizePdfText(step.description_pt), contentWidth - 42);
      const stepH = 6 + descLines.length * 4;
      checkPageBreak(stepH + 2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizePdfText(step.title_pt), margin, y);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(formatDatePt(step.timestamp), pageWidth - margin, y, { align: 'right' });

      doc.setTextColor(71, 85, 105);
      doc.text(descLines, margin, y + 4.2);
      y += stepH + 2;
    });
  }

  // Tracking path & Legal Disclaimer Footer
  checkPageBreak(28);
  y = Math.max(y + 4, pageHeight - 32);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  if (order.status_path) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Rastreio privado: ${sanitizePdfText(order.status_path)}`, margin, y);
    y += 4;
  }

  const legalNotice = sanitizePdfText(
    options?.notice ||
      'A referencia so e apresentada apos confirmacao do registo. O registo nao constitui cotacao, confirmacao de disponibilidade ou aceitacao de encomenda.'
  );
  const legalLines = doc.splitTextToSize(legalNotice, contentWidth);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(legalLines, margin, y);

  const safeRef = sanitizePdfText(order.reference || order.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Recibo_${safeRef}.pdf`);
}

export function exportAllOrdersSummaryPdf(orders: PdfOrderRecord[]): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const drawPageHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('HMATIAS - SOURCE AO | Relatorio Resumo de Pedidos Comerciais e RFQs', margin, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `Total de registos: ${orders.length} | Gerado em: ${formatDatePt(new Date().toISOString())}`,
      margin,
      18
    );
    y = 32;

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, contentWidth, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Referencia', margin + 2, y + 5.5);
    doc.text('Solicitante / Empresa', margin + 40, y + 5.5);
    doc.text('Produto / Servico Solicitado', margin + 104, y + 5.5);
    doc.text('Local', margin + 186, y + 5.5);
    doc.text('Estado', margin + 220, y + 5.5);
    doc.text('Data', margin + 250, y + 5.5);
    y += 10;
  };

  drawPageHeader();

  orders.forEach((order, index) => {
    const itemDesc = sanitizePdfText(
      order.items?.[0]?.name || order.items?.[0]?.description || 'Pedido Comercial'
    );
    const contactText = sanitizePdfText(
      order.contact?.company ? `${order.contact.name} (${order.contact.company})` : order.contact?.name || '-'
    );
    const contactLines = doc.splitTextToSize(contactText, 60).slice(0, 2);
    const itemLines = doc.splitTextToSize(itemDesc, 78).slice(0, 2);
    const rowH = Math.max(contactLines.length, itemLines.length, 1) * 4.5 + 4;

    if (y + rowH > pageHeight - 18) {
      doc.addPage();
      drawPageHeader();
    }

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 2, contentWidth, rowH, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(order.reference), margin + 2, y + 2.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(contactLines, margin + 40, y + 2.5);
    doc.text(itemLines, margin + 104, y + 2.5);
    doc.text(sanitizePdfText(order.delivery?.location || '-').slice(0, 22), margin + 186, y + 2.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(3, 105, 161);
    doc.text(sanitizePdfText(order.status.replace(/_/g, ' ')).slice(0, 18), margin + 220, y + 2.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(formatDatePt(order.created_at).slice(0, 16), margin + 250, y + 2.5);

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH - 2, pageWidth - margin, y + rowH - 2);
    y += rowH;
  });

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Source AO by HMATIAS - Pagina ${p} de ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`Resumo_Pedidos_Source_AO_${stamp}.pdf`);
}

export interface PdfThreeWayMatch {
  po_amount_kz?: number;
  delivery_note_ref?: string;
  delivery_note_date?: string;
  delivery_qty_ok?: boolean;
  invoice_ref?: string;
  invoice_date?: string;
  invoice_amount_kz?: number;
  variance_kz?: number;
  alerts?: string[];
  audit_note?: string;
  verified_at?: string;
}

export interface PdfPurchaseOrderRecord {
  id: string;
  po_code: string;
  rfq_reference?: string;
  supplier_name: string;
  location: string;
  tracking_status: string;
  three_way_match_status: string;
  three_way_match?: PdfThreeWayMatch;
  estimated_delivery: string;
  total_kz?: number;
  items?: Array<{ name: string; quantity: number | string; unit?: string }>;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PdfPartnerRecord {
  id: string;
  reference: string;
  companyName: string;
  registrationNumber: string;
  partnerType: string;
  countryCode: string;
  locality?: string;
  website?: string;
  contactName?: string;
  contactRole?: string;
  email?: string;
  whatsapp?: string;
  note?: string;
  capabilities: string[];
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export function exportPurchaseOrderPdf(
  po: PdfPurchaseOrderRecord,
  lang: 'pt' | 'en' = 'pt'
): void {
  const en = lang === 'en';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('HMATIAS - SOURCE AO ANGOLA', margin, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(en ? 'Purchase Order Tracking Summary' : 'Resumo de Ordem de Compra (PO)', margin, 21);
  doc.setFontSize(8.5);
  doc.text(`${en ? 'Issued' : 'Emitido em'}: ${formatDatePt(new Date().toISOString())}`, pageWidth - margin, 14, { align: 'right' });
  doc.text('comercialhmatiasps.com/source-ao', pageWidth - margin, 21, { align: 'right' });

  y = 42;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(en ? 'PURCHASE ORDER' : 'ORDEM DE COMPRA', margin + 5, y + 7);
  doc.text(en ? 'TRACKING STATUS' : 'ESTADO LOGISTICO', margin + 70, y + 7);
  doc.text('3-WAY MATCHING', margin + 132, y + 7);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(sanitizePdfText(po.po_code), margin + 5, y + 15);
  doc.setTextColor(3, 105, 161);
  doc.setFontSize(9.5);
  doc.text(sanitizePdfText(po.tracking_status.replace(/_/g, ' ')), margin + 70, y + 15);
  doc.setTextColor(po.three_way_match_status === 'APROVADO' ? 6 : 146, po.three_way_match_status === 'APROVADO' ? 95 : 64, po.three_way_match_status === 'APROVADO' ? 70 : 14);
  doc.text(sanitizePdfText(po.three_way_match_status), margin + 132, y + 15);

  if (po.rfq_reference) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${en ? 'Linked RFQ' : 'RFQ Associada'}: ${sanitizePdfText(po.rfq_reference)}`, margin + 5, y + 21);
  }

  y += 34;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(en ? '1. Supplier & Delivery Details' : '1. Fornecedor e Entrega', margin, y);
  y += 3;
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  const colMid = margin + contentWidth / 2 + 2;
  const drawKv = (label: string, val: string, x: number, curY: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, curY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(val), x, curY + 5);
  };

  drawKv(en ? 'Supplier' : 'Fornecedor', po.supplier_name, margin, y);
  drawKv(en ? 'Delivery Location' : 'Local de Entrega', po.location, colMid, y);
  y += 14;
  drawKv(en ? 'Estimated Delivery' : 'Previsao de Entrega', po.estimated_delivery || '-', margin, y);
  drawKv(
    en ? 'Order Total' : 'Valor Total',
    po.total_kz ? `${Number(po.total_kz).toLocaleString('pt-PT')} Kz` : '-',
    colMid,
    y
  );
  y += 16;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(en ? '2. Approved Items' : '2. Itens Aprovados', margin, y);
  y += 3;
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  const items = Array.isArray(po.items) && po.items.length > 0 ? po.items : [{ name: '-', quantity: 1, unit: 'unid.' }];
  items.forEach((it, idx) => {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${idx + 1}. ${sanitizePdfText(it.name)}`, margin + 4, y + 6.8);
    doc.setTextColor(3, 105, 161);
    doc.text(
      `${sanitizePdfText(it.quantity)} ${sanitizePdfText(it.unit || 'unid.')}`,
      pageWidth - margin - 4,
      y + 6.8,
      { align: 'right' }
    );
    y += 14;
  });

  if (po.three_way_match) {
    const tw = po.three_way_match;
    y += 2;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(en ? '3. 3-Way Matching Verification' : '3. Conferencia 3-Way Matching', margin, y);
    y += 3;
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, 24, 1.5, 1.5, 'FD');

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(en ? 'PO VALUE' : 'VALOR PO', margin + 4, y + 6);
    doc.text(en ? 'DELIVERY NOTE (GR)' : 'GUIA ENTREGA (GR)', margin + 52, y + 6);
    doc.text(en ? 'INVOICE' : 'FATURA', margin + 108, y + 6);
    doc.text(en ? 'VARIANCE' : 'DIVERGENCIA', margin + 150, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(
      tw.po_amount_kz !== undefined ? `${Number(tw.po_amount_kz).toLocaleString('pt-PT')} Kz` : '-',
      margin + 4,
      y + 12
    );
    doc.text(
      sanitizePdfText(tw.delivery_note_ref || '-'),
      margin + 52,
      y + 12
    );
    doc.text(
      sanitizePdfText(tw.invoice_ref || '-'),
      margin + 108,
      y + 12
    );
    doc.text(
      tw.variance_kz !== undefined ? `${tw.variance_kz > 0 ? '+' : ''}${Number(tw.variance_kz).toLocaleString('pt-PT')} Kz` : '-',
      margin + 150,
      y + 12
    );

    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const qtyLabel =
      tw.delivery_qty_ok === true
        ? en ? 'Qty verified OK' : 'Qtd conferida OK'
        : tw.delivery_qty_ok === false
        ? en ? 'Qty discrepancy' : 'Divergencia na Qtd'
        : en ? 'Qty pending' : 'Qtd pendente';
    doc.text(qtyLabel, margin + 52, y + 18);
    if (tw.invoice_amount_kz !== undefined) {
      doc.text(`${Number(tw.invoice_amount_kz).toLocaleString('pt-PT')} Kz`, margin + 108, y + 18);
    }
    y += 28;

    if (Array.isArray(tw.alerts) && tw.alerts.length > 0) {
      const alertLines = doc.splitTextToSize(sanitizePdfText(tw.alerts.join(' | ')), contentWidth - 8);
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.roundedRect(margin, y, contentWidth, 6 + alertLines.length * 4, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(153, 27, 27);
      doc.text(alertLines, margin + 4, y + 5);
      y += 9 + alertLines.length * 4;
    }
  }

  if (po.notes) {
    const noteLines = doc.splitTextToSize(sanitizePdfText(po.notes), contentWidth - 8);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(margin, y + 2, contentWidth, 8 + noteLines.length * 4.2, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text(en ? 'NOTES' : 'OBSERVACOES', margin + 4, y + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(noteLines, margin + 4, y + 11.5);
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageHeight - 22, pageWidth - margin, pageHeight - 22);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    en
      ? 'HMATIAS - Source AO Angola. Official purchase order summary generated from live tracking data.'
      : 'HMATIAS - Source AO Angola. Resumo oficial de Ordem de Compra gerado a partir dos dados de rastreio.',
    margin,
    pageHeight - 15
  );

  const safeCode = sanitizePdfText(po.po_code).replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`PO_${safeCode}.pdf`);
}

export function exportPartnerApplicationPdf(
  app: PdfPartnerRecord,
  lang: 'pt' | 'en' = 'pt'
): void {
  const en = lang === 'en';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('HMATIAS - SOURCE AO ANGOLA', margin, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(en ? 'Partner / Supplier Application Receipt' : 'Comprovativo de Candidatura de Parceiro / Fornecedor', margin, 21);
  doc.setFontSize(8.5);
  doc.text(`${en ? 'Issued' : 'Emitido em'}: ${formatDatePt(new Date().toISOString())}`, pageWidth - margin, 14, { align: 'right' });

  y = 42;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 22, 2, 2, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(en ? 'REFERENCE' : 'REFERENCIA', margin + 5, y + 7);
  doc.text(en ? 'NIF / REG.' : 'NIF / REGISTO', margin + 72, y + 7);
  doc.text(en ? 'STATUS' : 'ESTADO', margin + 132, y + 7);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text(sanitizePdfText(app.reference), margin + 5, y + 15);
  doc.setFontSize(10);
  doc.text(sanitizePdfText(app.registrationNumber), margin + 72, y + 15);
  doc.setTextColor(3, 105, 161);
  doc.text(sanitizePdfText(app.status.replace(/_/g, ' ').toUpperCase()), margin + 132, y + 15);

  y += 32;
  const colMid = margin + contentWidth / 2 + 2;
  const drawRow = (label: string, val: string, x: number, curY: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, curY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(val || '-'), x, curY + 5);
  };

  drawRow(en ? 'Company Name' : 'Empresa', app.companyName, margin, y);
  drawRow(en ? 'Partner Type' : 'Tipo de Parceiro', app.partnerType, colMid, y);
  y += 14;
  drawRow(en ? 'Country / Locality' : 'Pais / Localidade', `${app.countryCode} - ${app.locality || '-'}`, margin, y);
  drawRow(en ? 'Website' : 'Website', app.website || '-', colMid, y);
  y += 14;
  drawRow(en ? 'Contact Name' : 'Contacto', app.contactName || '-', margin, y);
  drawRow(en ? 'Email / WhatsApp' : 'Email / WhatsApp', `${app.email || '-'} | ${app.whatsapp || '-'}`, colMid, y);
  y += 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(en ? 'Declared Capabilities' : 'Capacidades Comerciais Declaradas', margin, y);
  y += 3;
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const capLines = doc.splitTextToSize(sanitizePdfText((app.capabilities || []).join(', ') || '-'), contentWidth);
  doc.text(capLines, margin, y);
  y += capLines.length * 5 + 6;

  if (app.note) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(en ? 'Notes' : 'Observacoes', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(sanitizePdfText(app.note), contentWidth);
    doc.text(noteLines, margin, y);
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageHeight - 22, pageWidth - margin, pageHeight - 22);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    en
      ? 'Registration does not represent partnership approval. Evaluation depends on review by the HMATIAS commercial team.'
      : 'O registo nao representa aprovacao da parceria. A avaliacao depende de analise pela equipa comercial da HMATIAS.',
    margin,
    pageHeight - 15
  );

  const safeRef = sanitizePdfText(app.reference).replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Parceiro_${safeRef}.pdf`);
}
