import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';

export const DEFAULT_DEBT_STATEMENT_TEMPLATE: PrintTemplate = {
  id: 'debt-statement-default',
  name: 'Bảng kê chi tiết công nợ khách hàng (Chuẩn bangkecongnonew.xlsx)',
  documentKind: 'debtStatement',
  version: 5,
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  page: {
    paperSize: 'A4',
    orientation: 'landscape',
    marginTopMm: 10,
    marginBottomMm: 10,
    marginLeftMm: 10,
    marginRightMm: 10
  },
  company: {
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    fontSizePt: 16,
    bold: true,
    align: 'left',
    details: 'Chi nhánh trung tâm\nĐịa chỉ: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM\nĐiện thoại: 0902000201 - 0902000202 (CSKH)',
    detailsFontSizePt: 10.5,
    visible: true
  },
  title: {
    text: 'CÔNG NỢ CHI TIẾT KHÁCH HÀNG',
    fontSizePt: 19,
    bold: true,
    align: 'center',
    visible: true
  },
  date: {
    prefix: 'Kỳ:',
    fontSizePt: 11,
    align: 'center',
    visible: true
  },
  customerInfo: {
    fontSizePt: 11.5,
    labels: {
      name: 'Khách hàng:',
      code: 'Mã KH:',
      phone: 'Điện thoại:'
    },
    visible: true
  },
  table: {
    headerFontSizePt: 11,
    rowFontSizePt: 10.5,
    rowMinHeightPt: 22,
    totalLabelFontSizePt: 11,
    totalValueFontSizePt: 11.5,
    visible: true,
    columns: [
      { key: 'date', label: 'Thời gian', widthPercent: 11.0, align: 'center', headerAlign: 'center', visible: true },
      { key: 'documentCode', label: 'Mã', widthPercent: 10.5, align: 'center', headerAlign: 'center', visible: true },
      { key: 'description', label: 'Diễn giải', widthPercent: 18.0, align: 'left', headerAlign: 'center', visible: true },
      { key: 'unit', label: 'ĐVT', widthPercent: 3.5, align: 'center', headerAlign: 'center', visible: true },
      { key: 'quantity', label: 'Số lượng', widthPercent: 5.5, align: 'right', headerAlign: 'center', visible: true },
      { key: 'unitPrice', label: 'Đơn giá', widthPercent: 8.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'discount', label: 'Giảm giá', widthPercent: 6.5, align: 'right', headerAlign: 'center', visible: true },
      { key: 'vat', label: 'VAT', widthPercent: 4.5, align: 'right', headerAlign: 'center', visible: true },
      { key: 'finalPrice', label: 'Giá bán/trả', widthPercent: 8.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'lineTotal', label: 'Thành tiền', widthPercent: 8.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'debtIncrease', label: 'Ghi nợ', widthPercent: 8.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'debtDecrease', label: 'Ghi có', widthPercent: 8.5, align: 'right', headerAlign: 'center', visible: true }
    ]
  },
  signatures: {
    buyerTitle: 'Khách hàng',
    sellerTitle: 'Người lập biểu',
    subtitle: '(Ký, họ tên)',
    fontSizePt: 11,
    visible: true
  },
  elements: [
    { id: 'el-company', type: 'text', name: 'Thông tin chi nhánh', text: 'EZISALE SHOWROOM THỦ ĐỨC', fontSize: 16, bold: true, visible: true },
    { id: 'el-title', type: 'text', name: 'Tiêu đề bảng kê', text: 'CÔNG NỢ CHI TIẾT KHÁCH HÀNG', fontSize: 19, bold: true, textAlign: 'center', visible: true },
    { id: 'el-customer-box', type: 'container', name: 'Khung thông tin khách hàng & tổng nợ', fontSize: 11.5, visible: true },
    { id: 'el-table', type: 'table', name: 'Bảng chi tiết giao dịch công nợ', tableType: 'ledger', visible: true },
    { id: 'el-signatures', type: 'container', name: 'Chữ ký 3 bên', fontSize: 11, visible: true }
  ]
};
