import { PrintTemplate, DEFAULT_PRINT_FONT_FAMILY } from '../types';

export const DEFAULT_QUOTE_TEMPLATE: PrintTemplate = {
  id: 'quote-default',
  name: 'Phiếu báo giá (Chuẩn phieubaogia.xlsx)',
  documentKind: 'quote',
  version: 9,
  fontFamily: DEFAULT_PRINT_FONT_FAMILY,
  page: {
    paperSize: 'A5',
    orientation: 'portrait',
    marginTopMm: 4,
    marginBottomMm: 4,
    marginLeftMm: 6,
    marginRightMm: 6
  },
  company: {
    name: 'EZISALE SHOWROOM THỦ ĐỨC',
    fontSizePt: 16,
    bold: true,
    align: 'left',
    details: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM',
    detailsFontSizePt: 10,
    visible: true
  },
  title: {
    text: 'PHIẾU BÁO GIÁ',
    fontSizePt: 19,
    bold: true,
    align: 'center',
    visible: true
  },
  date: {
    prefix: 'Ngày:',
    fontSizePt: 11,
    align: 'center',
    visible: true
  },
  customerInfo: {
    fontSizePt: 11.5,
    labels: {
      name: 'Khách hàng:',
      address: 'Địa chỉ:',
      phone: 'Số điện thoại:',
      note: 'Ghi chú:'
    },
    visible: true
  },
  table: {
    headerFontSizePt: 11.5,
    rowFontSizePt: 11,
    noteFontSizePt: 11,
    rowMinHeightPt: 22,
    totalLabelFontSizePt: 12,
    totalValueFontSizePt: 12,
    visible: true,
    columns: [
      { key: 'index', label: 'STT', excelWidth: 5.0, widthPercent: 5.0, align: 'center', headerAlign: 'center', visible: true },
      { key: 'productName', label: 'Tên Hàng', excelWidth: 15.5, widthPercent: 15.5, align: 'left', headerAlign: 'center', visible: true },
      { key: 'note', label: 'Ghi chú', excelWidth: 30.0, widthPercent: 30.0, align: 'left', headerAlign: 'center', visible: true },
      { key: 'unit', label: 'ĐVT', excelWidth: 7.5, widthPercent: 7.5, align: 'center', headerAlign: 'center', visible: true },
      { key: 'quantity', label: 'SL', excelWidth: 7.5, widthPercent: 7.5, align: 'center', headerAlign: 'center', visible: true },
      { key: 'unitPrice', label: 'Đơn giá', excelWidth: 14.0, widthPercent: 14.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'discount', label: 'CK', excelWidth: 6.0, widthPercent: 6.0, align: 'right', headerAlign: 'center', visible: true },
      { key: 'lineTotal', label: 'T.Tiền', excelWidth: 14.5, widthPercent: 14.5, align: 'right', headerAlign: 'center', visible: true }
    ]
  },
  summary: {
    amountInWordsPrefix: 'Viết bằng chữ:',
    fontSizePt: 11.5,
    bold: true,
    visible: true
  },
  notes: {
    text: 'Lưu ý: Báo giá có hiệu lực trong vòng 15 ngày kể từ ngày báo giá.',
    fontSizePt: 11,
    visible: true
  },
  signatures: {
    buyerTitle: 'Khách hàng',
    sellerTitle: 'Người lập báo giá',
    subtitle: '(Ký, ghi rõ họ tên)',
    fontSizePt: 11,
    visible: true
  },
  elements: [
    { id: 'el-company', type: 'text', name: 'Tên công ty', text: 'EZISALE SHOWROOM THỦ ĐỨC', fontSize: 16, bold: true, visible: true },
    { id: 'el-details', type: 'text', name: 'Thông tin công ty', text: 'HOTLINE BÁN HÀNG: 0902000201\n0902000202 (CSKH) - 0902000203 (KHO)\nĐC: 450 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', fontSize: 10, visible: true },
    { id: 'el-title', type: 'text', name: 'Tiêu đề phiếu', text: 'PHIẾU BÁO GIÁ', fontSize: 19, bold: true, textAlign: 'center', visible: true },
    { id: 'el-date', type: 'text', name: 'Ngày in', dataBinding: 'date', text: 'Ngày: {{date}}', fontSize: 11, textAlign: 'center', visible: true },
    { id: 'el-customer', type: 'container', name: 'Thông tin khách hàng', fontSize: 11.5, visible: true },
    { id: 'el-table', type: 'table', name: 'Bảng hàng hóa báo giá', tableType: 'quote', visible: true },
    { id: 'el-summary', type: 'container', name: 'Khối tổng cộng báo giá', fontSize: 11.5, visible: true },
    { id: 'el-amount-words', type: 'text', name: 'Viết bằng chữ', dataBinding: 'amountInWords', fontSize: 11.5, bold: true, visible: true },
    { id: 'el-notes', type: 'text', name: 'Ghi chú báo giá', text: 'Lưu ý: Báo giá có hiệu lực trong vòng 15 ngày kể từ ngày báo giá.', fontSize: 11, visible: true },
    { id: 'el-signatures', type: 'container', name: 'Chữ ký', fontSize: 11, visible: true }
  ]
};
